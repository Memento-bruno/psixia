// Sem internet: o app abre do cache do service worker, inclusive recarregando a página.
import { expect, test } from '@playwright/test';
import { fazerKit } from './kit-apoio';

const SENHA = 'uma senha de teste';

test('sem internet, o app recarrega, abre com a senha e salva', async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');
  // O service worker terminou de guardar os arquivos.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await nav.getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Cadastrado Sem Internet');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Cadastrado Sem Internet' })).toBeVisible();
  for (const tela of ['Agenda', 'Início', 'Financeiro', 'Configurações']) {
    await nav.getByRole('link', { name: tela }).click();
    await expect(page.getByRole('heading', { name: tela, level: 1 })).toBeVisible();
  }
});
