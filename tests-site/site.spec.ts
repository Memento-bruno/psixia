// Confere o site montado (pnpm build:provas) com os cabeçalhos de segurança do Cloudflare.
import { expect, test } from '@playwright/test';

test('as quatro provas do site funcionam no site publicado, com CSP e isolamento', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('link')).toHaveCount(6);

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
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Ana');

  // Recibo em PDF: o compilador Typst (.wasm.gz) roda sob a CSP sem 'unsafe-eval'.
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Profissional Inventada');
  await page.getByLabel('CRP').fill('06/000000');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Mais', level: 1 })).toBeVisible();
  await nav.getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: /Carlos Eduardo Nunes/ }).click();
  await page.getByRole('list', { name: 'Sessões' }).getByRole('link').last().click();
  await page.getByRole('button', { name: 'Recibo' }).click();
  await expect(page.getByText(/Documento nº \d{4}-0001 pronto/)).toBeVisible({ timeout: 60_000 });
  expect(erros).toEqual([]);
  expect(fora).toEqual([]);
});
