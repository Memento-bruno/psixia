// O login que volta num navegador diferente do Psixia que pediu (o Safari, no iPhone com o Psixia
// na tela inicial). Desde 06/11 (ADR 0018), a página de volta só deixa o recado na ponte depois de
// a psicóloga confirmar, e o Psixia só o recebe com o código que o Safari mostrou. Fora do iPhone e
// do iPad, a página recusa: é o golpe do link de um login começado por outra pessoa.
import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import { aceitarTermos, CODIGO_DO_GOOGLE, pularDigital, simularGoogle } from './apoio';
import { PonteFalsa } from './ponte-falsa';

const { defaultBrowserType: _, ...IPHONE } = devices['iPhone 13'];

/** Toca em "Entrar com Google" e devolve o endereço de volta e o "state" que o login levou. */
async function comecarLogin(page: Page, ponte: PonteFalsa) {
  await simularGoogle(page.context(), undefined, undefined, { ponte: true });
  await ponte.rotear(page.context());
  let login: URL | undefined;
  // A tela do Google fica aberta: a volta acontece em outro navegador.
  await page.context().route('https://accounts.google.com/**', (route) => {
    login = new URL(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<p>Google falso</p>' });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible();
  await aceitarTermos(page);
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await expect.poll(() => login?.searchParams.get('state')).toBeTruthy();
  expect(login?.searchParams.get('response_type')).toBe('code');
  return {
    volta: login?.searchParams.get('redirect_uri') ?? '',
    estado: login?.searchParams.get('state') ?? '',
  };
}

/** Outro navegador (o Safari), com o armazenamento separado do Psixia. */
async function outroNavegador(browser: Browser, ponte: PonteFalsa, opcoes = {}) {
  const contexto = await browser.newContext(opcoes);
  await ponte.rotear(contexto);
  const gravacoes: string[] = [];
  contexto.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/recado')) gravacoes.push(r.url());
  });
  return { safari: await contexto.newPage(), gravacoes, contexto };
}

test('iPhone: o Safari confirma e mostra o código; o Psixia só continua com o código certo', async ({
  page,
  browser,
}) => {
  const ponte = new PonteFalsa();
  const { volta, estado } = await comecarLogin(page, ponte);
  const { safari, gravacoes, contexto } = await outroNavegador(browser, ponte, IPHONE);

  await safari.goto(`${volta}?code=${CODIGO_DO_GOOGLE}&state=${estado}`);
  await expect(
    safari.getByText(
      'Só continue se você acabou de tocar em Entrar no Psixia instalado neste iPhone.',
    ),
  ).toBeVisible();
  // Nada foi para a ponte antes do toque, e o Psixia ainda não pede código.
  expect(gravacoes).toEqual([]);
  await safari.waitForTimeout(2_500);
  await expect(page.getByRole('dialog', { name: 'Continuar o login' })).toBeHidden();

  await safari.getByRole('button', { name: 'Fui eu, continuar' }).click();
  await expect(safari.getByText('Volte ao Psixia e digite este código:')).toBeVisible();
  const mostrado = (await safari.locator('#codigo').textContent()) ?? '';
  expect(mostrado).toMatch(/^\d{3} \d{3}$/);
  const codigo = mostrado.replace(' ', '');
  expect(gravacoes).toHaveLength(1);
  // A ponte guardou só o resumo do código de 6 números, nunca o próprio.
  expect(JSON.stringify([...(ponte.caixas.get(estado)?.armazem.dados ?? [])])).not.toContain(
    codigo,
  );

  // De volta ao Psixia: o pedido do código aparece sozinho.
  const dialogo = page.getByRole('dialog', { name: 'Continuar o login' });
  await expect(dialogo).toBeVisible({ timeout: 10_000 });
  const campo = dialogo.getByLabel('Código do Safari');
  await expect(campo).toHaveAttribute('inputmode', 'numeric');
  const errado = `${(Number(codigo[0]) + 1) % 10}${codigo.slice(1)}`;
  await campo.fill(errado);
  await dialogo.getByRole('button', { name: 'Continuar' }).click();
  await expect(dialogo.getByText(/Código errado.*restam 4 tentativas/)).toBeVisible();
  // Colado como aparece no Safari (com o espaço).
  await campo.fill(mostrado);
  await expect(campo).toHaveValue(codigo);
  await dialogo.getByRole('button', { name: 'Continuar' }).click();
  await pularDigital(page, 'Pacientes');
  await expect(dialogo).toBeHidden();
  // O recado foi gasto.
  expect(ponte.caixas.get(estado)?.armazem.dados.size).toBe(0);
  await contexto.close();
});

test('iPhone: Cancelar no pedido do código solta o login', async ({ page, browser }) => {
  const ponte = new PonteFalsa();
  const { volta, estado } = await comecarLogin(page, ponte);
  const { safari, contexto } = await outroNavegador(browser, ponte, IPHONE);
  await safari.goto(`${volta}?code=${CODIGO_DO_GOOGLE}&state=${estado}`);
  await safari.getByRole('button', { name: 'Fui eu, continuar' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Continuar o login' });
  await expect(dialogo).toBeVisible({ timeout: 10_000 });
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole('alert')).toHaveText('O login foi cancelado.');
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeEnabled();
  await contexto.close();
});

test('fora do iPhone, a volta de um login que não começou aqui recusa e não manda nada', async ({
  page,
  browser,
}) => {
  const ponte = new PonteFalsa();
  const { volta, estado } = await comecarLogin(page, ponte);
  // Um computador qualquer (o da vítima de um link mandado por outra pessoa).
  const { safari, gravacoes, contexto } = await outroNavegador(browser, ponte);
  await safari.goto(`${volta}?code=${CODIGO_DO_GOOGLE}&state=${estado}`);
  await expect(
    safari.getByText(
      'Este login não foi começado neste navegador. Feche esta página. Se alguém lhe mandou este link, não continue.',
    ),
  ).toBeVisible();
  await expect(safari.getByRole('button')).toHaveCount(0);
  await safari.waitForTimeout(500);
  expect(gravacoes).toEqual([]);
  expect(ponte.caixas.get(estado)?.armazem.dados.size ?? 0).toBe(0);
  await contexto.close();
});
