// PC e celular sincronizando pela nuvem. O login do Google e a API do Drive são simulados (a mesma
// nuvem falsa da prova 2); o resto é o app de verdade, em dois navegadores separados.
import {
  type Browser,
  type BrowserContext,
  devices,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const SENHA = 'uma senha de teste';

async function aparelho(
  browser: Browser,
  nuvem: NuvemFalsa,
  baseURL: string,
  tipo: 'Desktop Chrome' | 'Pixel 7',
) {
  const contexto = await browser.newContext({
    ...devices[tipo],
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await simular(contexto, nuvem);
  const page = await contexto.newPage();
  page.on('dialog', (d) => void d.accept());
  return { contexto, page };
}

async function simular(contexto: BrowserContext, nuvem: NuvemFalsa) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  await contexto.route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    const volta = `${u.searchParams.get('redirect_uri')}#access_token=${TOKEN_VALIDO}&token_type=Bearer&expires_in=3599&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await contexto.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const r = nuvem.atender({
      metodo: req.method(),
      url: req.url(),
      cabecalhos: await req.allHeaders(),
      corpo: new Uint8Array(req.postDataBuffer() ?? []),
    });
    return route.fulfill({
      status: r.status,
      headers: { ...cors, ...(r.tipo ? { 'Content-Type': r.tipo } : {}) },
      ...(r.corpo === undefined ? {} : { body: Buffer.from(r.corpo) }),
    });
  });
}

/** Clica num botão que abre o login numa janela e espera a janela se fechar. */
async function entrarNoGoogle(page: Page) {
  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Google Drive' }).click();
  await (await janela).waitForEvent('close');
}

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

async function sincronizarAgora(page: Page) {
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Sincronizado/ })).toBeVisible({
    timeout: 20_000,
  });
}

async function editarEvolucao(page: Page, data: string, texto: string) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page
    .getByRole('list', { name: 'Sessões' })
    .getByRole('link')
    .filter({ hasText: data })
    .click();
  await page.getByLabel('Evolução').fill(texto);
  await page.getByRole('button', { name: 'Salvar sessão' }).click();
  await expect(page.getByRole('list', { name: 'Sessões' })).toBeVisible();
}

test('PC liga a sincronização, o celular entra, os dois trocam edições e resolvem um conflito', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'O teste já usa um PC e um celular.');
  test.setTimeout(180_000);
  const nuvem = new NuvemFalsa();
  const baseURL = info.project.use.baseURL as string;

  // PC: dados de exemplo e liga a sincronização.
  const pc = await aparelho(browser, nuvem, baseURL, 'Desktop Chrome');
  await pc.page.goto('/');
  await pc.page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await pc.page.getByLabel('Repita a senha').fill(SENHA);
  await pc.page.getByRole('button', { name: 'Criar e entrar' }).click();
  await pc.page.getByRole('button', { name: /pacientes de exemplo/ }).click({ timeout: 20_000 });
  await nav(pc.page).getByRole('link', { name: 'Mais' }).click();
  await pc.page.getByRole('link', { name: /Sincronização/ }).click();
  await entrarNoGoogle(pc.page);
  await expect(pc.page.getByText('2. Confirme a senha deste aparelho')).toBeVisible();
  await pc.page.getByLabel('Senha do PsiEasy').fill(SENHA);
  await pc.page.getByLabel('Nome deste aparelho').fill('PC do consultório');
  await pc.page.getByRole('button', { name: 'Ligar a sincronização' }).click();
  await expect(pc.page.getByText('PC do consultório (este aparelho)')).toBeVisible({
    timeout: 30_000,
  });
  // Na nuvem só há bytes cifrados.
  const tudo = [...nuvem.drive.values()]
    .map((f) => Buffer.from(f.dados).toString('latin1'))
    .join('');
  expect(tudo).not.toContain('Juliana');

  // Celular: entra pelo consultório da nuvem.
  const cel = await aparelho(browser, nuvem, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await cel.page.getByText('Já uso o PsiEasy em outro aparelho').click();
  await entrarNoGoogle(cel.page);
  await cel.page.getByLabel('Senha do PsiEasy').fill('senha errada!!');
  await cel.page.getByRole('button', { name: 'Entrar no consultório' }).click();
  await expect(cel.page.getByText(/Senha errada/)).toBeVisible({ timeout: 20_000 });
  await cel.page.getByLabel('Senha do PsiEasy').fill(SENHA);
  await cel.page.getByLabel('Nome deste aparelho').fill('Celular');
  await cel.page.getByRole('button', { name: 'Entrar no consultório' }).click();
  await expect(cel.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
    { timeout: 30_000 },
  );

  // Celular registra uma sessão; o PC recebe.
  await cel.page.getByRole('link', { name: /Juliana Castro/ }).click();
  await cel.page.getByRole('link', { name: 'Nova sessão' }).click();
  await cel.page.getByLabel('Data').fill('2026-01-06');
  await cel.page.getByLabel('Evolução').fill('Escrita no celular.');
  await cel.page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(cel.page.getByRole('list', { name: 'Sessões' })).toContainText('06/01/2026');
  await sincronizarAgora(cel.page);
  await sincronizarAgora(pc.page);
  await expect(pc.page.getByText('Celular', { exact: true })).toBeVisible();
  await nav(pc.page).getByRole('link', { name: 'Pacientes' }).click();
  await pc.page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await expect(pc.page.getByRole('list', { name: 'Sessões' })).toContainText('06/01/2026');

  // Os dois escrevem a mesma evolução sem sincronizar: as duas versões ficam.
  await editarEvolucao(pc.page, '06/01/2026', 'Versão escrita no PC.');
  await editarEvolucao(cel.page, '06/01/2026', 'Versão escrita no celular.');
  await sincronizarAgora(pc.page);
  await sincronizarAgora(cel.page);
  await sincronizarAgora(pc.page);
  const aviso = pc.page.getByRole('link', { name: /1 texto foi escrito em dois aparelhos/ });
  await expect(aviso).toBeVisible();
  await aviso.click();
  await expect(pc.page.getByText('Versão escrita no PC.', { exact: true })).toBeVisible();
  await expect(pc.page.getByText('Versão escrita no celular.', { exact: true })).toBeVisible();
  await pc.page.getByLabel('Ou escreva a versão final').fill('Versão final juntando as duas.');
  await pc.page.getByRole('button', { name: 'Salvar a versão final' }).click();
  await expect(pc.page.getByText('Nenhum conflito.')).toBeVisible();

  await sincronizarAgora(pc.page);
  await sincronizarAgora(cel.page);
  await expect(cel.page.getByRole('link', { name: /em dois aparelhos/ })).toHaveCount(0);
  await editarEvolucaoConferir(cel.page);
});

async function editarEvolucaoConferir(page: Page) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page
    .getByRole('list', { name: 'Sessões' })
    .getByRole('link')
    .filter({ hasText: '06/01/2026' })
    .click();
  await expect(page.getByLabel('Evolução')).toHaveValue('Versão final juntando as duas.');
}
