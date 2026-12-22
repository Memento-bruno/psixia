// Confere o site montado (pnpm build:provas) com os cabeçalhos de segurança do Cloudflare.

import { readdirSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import {
  cifrado,
  pularDigital,
  simularGoogle,
  tocarEntrarComGoogle,
} from '../apps/web/tests/apoio';

test('a página inicial abre com as telas, as funções ao rolar e os botões de entrar, sem erro de CSP', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('resto');
  await expect(page.getByRole('link', { name: 'Entrar com Google' }).first()).toHaveAttribute(
    'href',
    './app/?conta=google',
  );
  await expect(page.getByRole('link', { name: 'Entrar com Outlook' }).first()).toHaveAttribute(
    'href',
    './app/?conta=microsoft',
  );
  // Página "Cinema" (22/12): cada capítulo do passeio traz a própria tela. Descendo até o
  // Financeiro, a tela dele aparece ao lado do texto, já carregada.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page
    .getByRole('heading', { name: 'Financeiro completo do consultório' })
    .evaluate((h) => h.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const telaFinanceiro = page.getByRole('img', { name: 'Tela Financeiro', exact: true });
  await expect(telaFinanceiro).toBeVisible();
  await expect
    .poll(() => telaFinanceiro.evaluate((i) => (i as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  // O cofre abre sozinho quando a pessoa rola até ele.
  const cofre = page.locator('.cofre');
  await cofre.evaluate((c) => c.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect(cofre).toHaveClass(/aberto/, { timeout: 10_000 });
  await page.setViewportSize({ width: 412, height: 839 });
  // Cada imagem da página carrega (nada bloqueado pelo isolamento do site). As de baixo são
  // preguiçosas (loading="lazy"): cada uma é trazida para a vista antes de conferir.
  for (const img of await page.locator('img:not(.atmosfera img)').filter({ visible: true }).all()) {
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).complete)).toBe(true);
  }
  const quebradas = await page.$$eval('img', (imgs) =>
    imgs
      .filter((i) => (i as HTMLElement).offsetParent && !(i as HTMLImageElement).naturalWidth)
      .map((i) => (i as HTMLImageElement).src),
  );
  expect(quebradas).toEqual([]);
  // A página não rola para o lado no celular.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect(erros).toEqual([]);
});

test('o manifesto abre pela página inicial, sem erro e sem rolar para o lado no celular', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.setViewportSize({ width: 412, height: 839 });
  await page.goto('/');
  await page.locator('a.convite-manifesto').click();
  await expect(page).toHaveURL(/manifesto\.html$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cuidar de quem cuida');
  await expect(page.getByText('Feito ouvindo quem atende').first()).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2 }).filter({ hasText: 'gratuito para todos' }),
  ).toBeVisible();
  expect(await page.content()).not.toMatch(/psieasy/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
  expect(erros).toEqual([]);
});

// Toda página sai com uma CSP só e com frame-ancestors (06/11): antes, /manifesto saía sem nenhuma.
// O worker do Whisper só fala com o próprio site e o Hugging Face; a página do app, com o Hugging
// Face não.
test('cada caminho do site tem uma CSP, com frame-ancestors, e o worker do Whisper a dele', async ({
  request,
}) => {
  const politica = async (caminho: string) => {
    const r = await request.get(caminho);
    expect(r.status(), caminho).toBe(200);
    const csp = r.headers()['content-security-policy'] ?? '';
    // Duas políticas viriam juntas, separadas por vírgula (o navegador aplicaria as duas).
    expect(csp, caminho).not.toContain(',');
    expect(csp, caminho).toContain("frame-ancestors 'none'");
    return Object.fromEntries(
      csp.split(';').map((d) => {
        const [nome = '', ...valores] = d.trim().split(/\s+/);
        return [nome, valores.join(' ')];
      }),
    );
  };
  for (const caminho of [
    '/',
    '/manifesto.html',
    '/sobre/',
    '/sobre/privacidade.html',
    '/provas/',
    '/prova-1/',
    '/verificador/',
    '/app/',
    '/app/entrar/',
  ])
    expect((await politica(caminho))['script-src'], caminho).toBe("'self' 'wasm-unsafe-eval'");

  const app = await politica('/app/');
  expect(app['connect-src']).toContain('https://www.googleapis.com');
  expect(app['connect-src']).not.toMatch(/huggingface|hf\.co/);

  const pasta = 'site/app/assets/transcricao';
  const worker = readdirSync(pasta).find((f) => /^whisper\.worker.*\.js$/.test(f));
  expect(worker).toBeTruthy();
  const doWorker = await politica(`/app/assets/transcricao/${worker}`);
  expect(doWorker['connect-src']).toBe(
    "'self' https://huggingface.co https://*.huggingface.co https://*.hf.co",
  );
  expect(doWorker['script-src']).toBe("'self' 'wasm-unsafe-eval' 'unsafe-eval'");
});

test('as quatro provas do site funcionam no site publicado, com CSP e isolamento', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));

  await page.goto('/provas/');
  await expect(page.getByRole('link')).toHaveCount(7);

  await page.goto('/prova-1/');
  await page.waitForFunction(() => 'prova1' in window);
  const p1 = await page.evaluate(() =>
    (
      window as unknown as { prova1: { etapa1(): Promise<{ abrir: { total: number } }> } }
    ).prova1.etapa1(),
  );
  expect(p1.abrir.total).toBe(1000);

  await page.goto('/prova-2/');
  await page.waitForFunction(() => 'prova2' in window);

  await page.goto('/prova-3/');
  await page.waitForFunction(() => 'prova3' in window);
  const tamanho = await page.evaluate(async () => {
    const p = (
      window as unknown as {
        prova3: {
          gerarPdf(d: unknown): Promise<{ pdf: Uint8Array }>;
          exemplos: { recibo(): unknown };
        };
      }
    ).prova3;
    return (await p.gerarPdf(p.exemplos.recibo())).pdf.length;
  });
  expect(tamanho).toBeGreaterThan(10_000);

  await page.goto('/prova-4/');
  await page.waitForFunction(() => 'prova4' in window);
  expect(erros).toEqual([]);
});

test('o verificador do banco funciona no site publicado, sem mandar nada para fora', async ({
  page,
  baseURL,
}) => {
  const fora: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL ?? '') && !r.url().startsWith('blob:')) fora.push(r.url());
  });
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/verificador/');
  // Banco INVENTADO, gerado por apps/verificador/scripts/gerar-bancos-teste.ts.
  await page.setInputFiles('#arquivo', 'apps/verificador/bancos-teste/minhaclinica.db');
  await expect(page.locator('#veredito')).toContainText('Tudo confere', { timeout: 60_000 });
  expect(fora).toEqual([]);
  expect(erros).toEqual([]);
});

test('o app abre no site publicado, sem erros e sem mandar nada para fora', async ({
  page,
  context,
  baseURL,
}) => {
  // Como no Cloudflare: o login do Google troca o código pela ponte.
  await simularGoogle(context, undefined, undefined, { ponte: true });
  const fora: string[] = [];
  page.on('request', (r) => {
    // Só o Drive (cifrado) sai do site: entrar no Psixia é entrar na conta.
    if (!r.url().startsWith(baseURL ?? '') && !cifrado(r.url())) fora.push(r.url());
  });
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/app/');
  // Com os cabeçalhos do Cloudflare (CSP também no worker): entra pela conta, abre o banco cifrado.
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  // No site de verdade o tutorial da primeira vez aparece; "Pular" fecha e ele não volta.
  const tutorial = page.getByRole('dialog', { name: 'Conheça o Psixia' });
  await tutorial.getByRole('button', { name: 'Pular' }).click();
  await expect(tutorial).toBeHidden();
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Ana');

  // Recibo em PDF: o compilador Typst (.wasm.gz) roda sob a CSP sem 'unsafe-eval'.
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Profissional Inventada');
  await page.getByLabel('CRP').fill('06/000000');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
  await nav.getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: /Carlos Eduardo Nunes/ }).click();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page.getByRole('list', { name: 'Sessões' }).getByRole('button').last().click();
  await page.getByRole('button', { name: 'Recibo' }).click();
  await expect(page.getByText(/Documento nº \d{4}-0001 pronto/)).toBeVisible({ timeout: 60_000 });
  expect(erros).toEqual([]);
  expect(fora).toEqual([]);
});

test('o app instala o service worker no site publicado e abre sem internet', async ({
  page,
  context,
  request,
}) => {
  // Um arquivo da lista do service worker que não existe no site (as entradas das páginas de
  // entrar/, 25/11) fazia a instalação falhar: o app parava de abrir sem internet.
  const sw = await (await request.get('/app/sw.js')).text();
  const lista = JSON.parse(sw.match(/const ARQUIVOS = (\[.*\]);/)?.[1] ?? '[]') as string[];
  expect(lista.length).toBeGreaterThan(5);
  const faltam: string[] = [];
  for (const f of lista) if (!(await request.get(`/app/${f}`)).ok()) faltam.push(f);
  expect(faltam).toEqual([]);

  await page.goto('/app/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 })
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 20_000,
  });
});

test('sincronização no site publicado: login numa janela, Drive sob a CSP e o isolamento', async ({
  page,
  context,
}) => {
  const nuvem = await simularGoogle(context, undefined, undefined, { ponte: true });
  // O tutorial da primeira vez já foi visto (ele é conferido no teste de abrir o app).
  await context.addInitScript(() => localStorage.setItem('psixia.tutorial', 'visto'));
  const voltas: string[] = [];
  context.on('request', (r) => {
    if (r.url().startsWith('https://accounts.google.com/'))
      voltas.push(new URL(r.url()).searchParams.get('redirect_uri') ?? '');
  });
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/app/');
  await tocarEntrarComGoogle(page);
  expect(voltas[0]).toMatch(/\/app\/entrar\/$/);
  await pularDigital(page, 'Pacientes');
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click({ timeout: 30_000 });
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
  await expect(page.getByText(/\(este aparelho\)/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Sincronizado/ })).toBeVisible({
    timeout: 30_000,
  });
  expect([...nuvem.drive.values()].some((f) => f.nome.startsWith('v1/retratos/'))).toBe(true);
  expect(erros).toEqual([]);
});

test('sem a ponte, o login do Google fica fora do ar (sem o acesso no endereço, que iria para o histórico)', async ({
  page,
  context,
}) => {
  // O servidor local responde "{}" em /api/: a ponte sem a chave do Google.
  await simularGoogle(context);
  const logins: string[] = [];
  context.on('request', (r) => {
    if (r.url().startsWith('https://accounts.google.com/')) logins.push(r.url());
  });
  await page.goto('/app/');
  // Desde 06/11 os botões de entrar só ligam depois do aceite dos termos.
  await page.getByRole('checkbox', { name: /Li e aceito os termos de uso/ }).check();
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'O login está fora do ar agora. Tente de novo em alguns minutos.',
  );
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeEnabled();
  expect(logins).toEqual([]);
});

test('site do Psixia: início, privacidade e termos, sem erro de CSP, com sumário', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  // /sobre/ leva para a página inicial; a privacidade e os termos continuam em /sobre/.
  await page.goto('/sobre/');
  await expect(page).toHaveURL(/:\d+\/$/);
  await page.getByRole('link', { name: 'Política de privacidade' }).click();
  await expect(page.getByRole('heading', { name: 'Política de privacidade' })).toBeVisible();
  await expect(page.getByText('drive.appdata')).toBeVisible();
  await expect(page.locator('nav.sumario li').first()).toBeAttached();
  await page.getByRole('link', { name: 'Termos de uso' }).first().click();
  await expect(page.getByRole('heading', { name: 'Termos de uso' })).toBeVisible();
  expect(erros).toEqual([]);
});

test('suporte sem internet: a mensagem fica em português e o texto não se perde', async ({
  page,
}) => {
  await page.route('**/api/suporte', (r) => r.abort('internetdisconnected'));
  await page.goto('/suporte.html');
  await page.locator('#mensagem').fill('Um relato inventado para o teste.');
  await page.locator('#enviar').click();
  await expect(page.locator('#status')).toHaveText(
    'Sem conexão com a internet. Confira e tente de novo.',
  );
  await expect(page.locator('#mensagem')).toHaveValue('Um relato inventado para o teste.');
  await expect(page.locator('#enviar')).toBeEnabled();
});
