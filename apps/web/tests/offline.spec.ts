// Sem internet: o app abre do cache do service worker, inclusive recarregando a página. Sem internet
// não dá para entrar na conta: abre pela digital, ligada logo depois do primeiro login.
import { expect, test } from '@playwright/test';
import { ligarAutenticador, nav, reabrir, simularGoogle, tocarEntrarComGoogle } from './apoio';

test('sem internet, o app recarrega, abre com a digital e salva', async ({ page, context }) => {
  test.setTimeout(90_000);
  await ligarAutenticador(page);
  await simularGoogle(context);
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await page.getByRole('button', { name: 'Abrir com a digital ou o rosto' }).click();
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');
  // O service worker terminou de guardar os arquivos.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await reabrir(page);
  await page.getByRole('button', { name: /Entrar com digital/ }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Cadastrado Sem Internet');
  await page.getByLabel('E-mail').fill('sem.internet@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Cadastrado Sem Internet' })).toBeVisible();
  for (const tela of ['Agenda', 'Início', 'Financeiro', 'Configurações']) {
    await nav(page).getByRole('link', { name: tela }).click();
    await expect(page.getByRole('heading', { name: tela, level: 1 })).toBeVisible();
  }
});
