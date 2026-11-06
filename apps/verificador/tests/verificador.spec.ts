import { expect, test } from '@playwright/test';

// Bancos INVENTADOS, gerados por scripts/gerar-bancos-teste.ts antes dos testes.
const BANCOS = 'bancos-teste';

test('confere um banco 1.0.6.0 inventado sem mandar nada para fora', async ({ page, baseURL }) => {
  const foraDaPagina: string[] = [];
  page.on('request', (r) => {
    if (
      !r.url().startsWith(baseURL ?? '') &&
      !r.url().startsWith('blob:') &&
      !r.url().startsWith('data:')
    ) {
      foraDaPagina.push(r.url());
    }
  });
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') erros.push(m.text());
  });

  await page.goto('/');
  await page.setInputFiles('#arquivo', `${BANCOS}/minhaclinica.db`);
  await expect(page.locator('#veredito')).toContainText('Tudo confere', { timeout: 60_000 });
  await expect(page.locator('#verificacoes tr.falha')).toHaveCount(0);
  // 56 + sessões no paciente certo + objetivo, evolução e observações das sessões (05/11).
  await expect(page.locator('#verificacoes tbody tr')).toHaveCount(60);
  await expect(page.locator('tr[data-id="quantidade.sessoes"] td').nth(2)).not.toHaveText('0');
  await expect(page.locator('#resumo')).toContainText('1.0.6.0');
  // Motor oficial do zip conferido (packages/sqlite3mc), não outro.
  await expect(page.locator('#resumo')).toContainText('SQLite 3.54.0, SQLite3MC 2.6.1');
  await expect(page.locator('#avisos')).toContainText('Nascimento 01/01/2000');

  // Nada de nome ou texto clínico na tela.
  await expect(page.locator('body')).not.toContainText('(inventado)');
  await expect(page.locator('body')).not.toContainText('Evolução inventada');

  expect(foraDaPagina).toEqual([]);
  expect(erros).toEqual([]);
});

test('banco de versão antiga: diz que é diferente e confere assim mesmo', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#arquivo', `${BANCOS}/antigo.db`);
  await expect(page.locator('#veredito')).toContainText('Tudo confere', { timeout: 60_000 });
  await expect(page.locator('#resumo')).toContainText('diferente da 1.0.6.0');
});

test('arquivo que não é banco: recusa explicando', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('#arquivo', `${BANCOS}/nao-e-banco.db`);
  await expect(page.locator('#situacao')).toContainText('não é o banco da versão antiga');
  await expect(page.locator('#resultado')).toBeHidden();
});

test('a página bloqueia envio para fora (Content-Security-Policy)', async ({ page }) => {
  await page.goto('/');
  const bloqueado = await page.evaluate(async () => {
    try {
      await fetch('https://example.com/', { mode: 'no-cors' });
      return false;
    } catch {
      return true;
    }
  });
  expect(bloqueado).toBe(true);
});
