// Digital/rosto: um autenticador virtual do Chromium faz o papel do aparelho.
import { expect, type Page, test } from '@playwright/test';
import { fazerKit } from './kit-apoio';

const SENHA = 'uma senha de teste';

async function autenticador(page: Page, prf: boolean) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      hasPrf: prf,
      automaticPresenceSimulation: true,
    },
  });
}

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

async function criarEIrParaSeguranca(page: Page) {
  await page.goto('/');
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: /Segurança/ }).click();
}

test('liga a digital, bloqueia e abre sem a senha; desligada, volta a pedir a senha', async ({
  page,
}) => {
  await autenticador(page, true);
  await criarEIrParaSeguranca(page);
  await page.getByRole('button', { name: 'Ligar neste aparelho' }).click();
  await expect(page.getByText(/Ligado neste aparelho desde/)).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });

  // A senha continua valendo, e a digital continua depois de trocar a senha.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await page.getByLabel('Senha atual').fill(SENHA);
  await page.getByLabel('Senha nova', { exact: true }).fill('outra senha de teste');
  await page.getByLabel('Repita a senha nova').fill('outra senha de teste');
  await page.getByRole('button', { name: 'Trocar a senha' }).click();
  await expect(page.getByText(/Senha trocada/)).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await page.getByRole('button', { name: 'Desligar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ligar neste aparelho' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Entrar com digital/ })).toHaveCount(0);
});

test('aparelho sem PRF: explica e fica só a senha', async ({ page }) => {
  await autenticador(page, false);
  await criarEIrParaSeguranca(page);
  await page.getByRole('button', { name: 'Ligar neste aparelho' }).click();
  await expect(page.getByRole('alert')).toContainText('Continue usando a senha');
  await expect(page.getByRole('button', { name: 'Ligar neste aparelho' })).toBeVisible();
});
