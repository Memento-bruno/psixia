import { expect, test } from '@playwright/test';
import type { ResultadoCriar } from '../src/main';

declare global {
  interface Window {
    prova4: { criar(): Promise<ResultadoCriar>; destravar(): Promise<{ destravou: boolean }> };
  }
}

// Um autenticador virtual do Chromium faz o papel da digital/rosto.
test('passkey com PRF cria e destrava o cofre', async ({ page }) => {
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
      hasPrf: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto('/');
  await page.waitForFunction(() => 'prova4' in window);
  const criado = await page.evaluate(() => window.prova4.criar());
  expect(criado).toEqual({ prfHabilitado: true, cofreCriado: true });
  await page.reload();
  await page.waitForFunction(() => 'prova4' in window);
  expect(await page.evaluate(() => window.prova4.destravar())).toEqual({ destravou: true });
});

test('sem PRF, a página avisa que fica só a senha', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto('/');
  await page.waitForFunction(() => 'prova4' in window);
  const criado = await page.evaluate(() => window.prova4.criar());
  expect(criado.cofreCriado).toBe(false);
});
