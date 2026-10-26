// Confere o site montado (pnpm build:provas) com os cabeçalhos de segurança do Cloudflare.

import { expect, test } from '@playwright/test';
import { fazerKit } from '../apps/web/tests/kit-apoio';
import { NuvemFalsa, TOKEN_VALIDO } from '../apps/web/tests/nuvem-falsa';

test('as quatro provas do site funcionam no site publicado, com CSP e isolamento', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));

  await page.goto('/');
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

test('o app da Fase 2 abre no site publicado, sem erros e sem mandar nada para fora', async ({
  page,
  baseURL,
}) => {
  const fora: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(baseURL ?? '')) fora.push(r.url());
  });
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/app/');
  // Com os cabeçalhos do Cloudflare (CSP também no worker): cria a senha, abre o banco cifrado.
  await page.getByLabel('Senha', { exact: true }).fill('senha do teste do site');
  await page.getByLabel('Repita a senha').fill('senha do teste do site');
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible({
    timeout: 30_000,
  });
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

test('sincronização no site publicado: login numa janela, Drive sob a CSP e o isolamento', async ({
  page,
  context,
}) => {
  const nuvem = new NuvemFalsa();
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  await context.route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get('redirect_uri')).toMatch(/\/app\/entrar\/$/);
    const volta = `${u.searchParams.get('redirect_uri')}#access_token=${TOKEN_VALIDO}&expires_in=3599&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await context.route('https://www.googleapis.com/**', async (route) => {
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
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));
  await page.goto('/app/');
  await page.getByLabel('Senha', { exact: true }).fill('senha do teste do site');
  await page.getByLabel('Repita a senha').fill('senha do teste do site');
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click({ timeout: 30_000 });
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
  const janela = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Google Drive' }).click();
  await (await janela).waitForEvent('close');
  await page.getByLabel('Senha do Psixia').fill('senha do teste do site');
  await page.getByRole('button', { name: 'Ligar a sincronização' }).click();
  await expect(page.getByText(/\(este aparelho\)/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Sincronizado/ })).toBeVisible({
    timeout: 30_000,
  });
  expect([...nuvem.drive.values()].some((f) => f.nome.startsWith('v1/retratos/'))).toBe(true);
  expect(erros).toEqual([]);
});

test('site do Psixia: início, privacidade e termos, sem erro de CSP', async ({ page }) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await page.goto('/sobre/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('dados só seus');
  await page.getByRole('link', { name: 'Privacidade' }).first().click();
  await expect(page.getByRole('heading', { name: 'Política de privacidade' })).toBeVisible();
  await expect(page.getByText('drive.appdata')).toBeVisible();
  await page.getByRole('link', { name: 'Termos de uso' }).first().click();
  await expect(page.getByRole('heading', { name: 'Termos de uso' })).toBeVisible();
  expect(erros).toEqual([]);
});
