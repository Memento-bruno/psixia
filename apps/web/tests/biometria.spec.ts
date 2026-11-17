// Digital/rosto: um autenticador virtual do Chromium faz o papel do aparelho.
import { expect, test } from '@playwright/test';
import { entrarNoApp, ligarAutenticador, nav, reabrir, tocarEntrarComGoogle } from './apoio';

test('logo depois de entrar, oferece a digital; ligada, abre sem a conta; desligada, pede a conta', async ({
  page,
}) => {
  await ligarAutenticador(page);
  await entrarNoApp(page);
  // "Agora não" na primeira vez; liga depois, em Configurações › Segurança.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await expect(page.getByText(/entra pela sua conta Google/)).toBeVisible();
  await page.getByRole('button', { name: 'Ligar neste aparelho' }).click();
  await expect(page.getByText(/Ligado neste aparelho desde/)).toBeVisible({ timeout: 20_000 });

  await reabrir(page);
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await page.getByRole('button', { name: 'Desligar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ligar neste aparelho' })).toBeVisible();
  await reabrir(page);
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Entrar com digital/ })).toHaveCount(0);
  await tocarEntrarComGoogle(page);
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
});

test('aparelho sem PRF: explica e fica a conta', async ({ page }) => {
  await ligarAutenticador(page, false);
  await entrarNoApp(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await page.getByRole('button', { name: 'Ligar neste aparelho' }).click();
  await expect(page.getByRole('alert')).toContainText('Continue entrando pela conta');
  await expect(page.getByRole('button', { name: 'Ligar neste aparelho' })).toBeVisible();
});
