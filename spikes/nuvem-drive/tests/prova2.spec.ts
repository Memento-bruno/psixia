import { expect, type Page, test } from '@playwright/test';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

// O login e as APIs do Google e da Microsoft são simulados: o teste passa pelas mesmas idas e
// voltas de endereço que o navegador faz de verdade, sem precisar das contas.
async function simularNuvens(page: Page) {
  const nuvem = new NuvemFalsa();
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  const pedidosDeToken: URLSearchParams[] = [];

  await page.route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.appdata');
    const volta = `${u.searchParams.get('redirect_uri')}#access_token=${TOKEN_VALIDO}&token_type=Bearer&expires_in=3599&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await page.route('https://login.microsoftonline.com/**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const u = new URL(req.url());
    if (u.pathname.endsWith('/authorize')) {
      expect(u.searchParams.get('code_challenge_method')).toBe('S256');
      expect(u.searchParams.get('prompt')).toBe('select_account');
      const volta = `${u.searchParams.get('redirect_uri')}?code=codigo-de-teste&state=${u.searchParams.get('state')}`;
      return route.fulfill({ status: 302, headers: { Location: volta } });
    }
    pedidosDeToken.push(new URLSearchParams(req.postData() ?? ''));
    return route.fulfill({
      status: 200,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify({ access_token: TOKEN_VALIDO, token_type: 'Bearer' }),
    });
  });
  const api = async (route: Parameters<Parameters<Page['route']>[1]>[0]) => {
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
  };
  await page.route('https://www.googleapis.com/**', api);
  await page.route('https://graph.microsoft.com/**', api);
  await page.route('https://download.falso/**', api);
  return { nuvem, pedidosDeToken };
}

test('Google Drive: entra, grava, lê de volta e apaga', async ({ page }) => {
  const { nuvem } = await simularNuvens(page);
  await page.goto('/');
  await page.locator('summary').click();
  await page.getByLabel('ID do cliente do Google').fill('cliente-falso.apps.googleusercontent.com');
  await page.getByLabel('ID do cliente do Google').dispatchEvent('change');
  await page.getByRole('button', { name: 'Entrar e testar o Google Drive' }).click();
  await expect(page.locator('.ok').first()).toContainText(
    'gravou 10 pacotes cifrados e leu os 10 de volta',
  );
  await expect(page.locator('.falha')).toHaveCount(0);
  await expect(page.locator('.aviso')).toContainText('Ainda não há pacotes de outro aparelho');
  expect(page.url()).not.toContain('access_token');
  expect(nuvem.drive.size).toBe(10);

  await page.locator('summary').click();
  await page.getByRole('button', { name: 'Apagar do Google Drive' }).click();
  await expect(page.locator('#resumo')).toContainText('apagou 10 pacotes');
  expect(nuvem.drive.size).toBe(0);
});

test('OneDrive: entra com PKCE, grava e lê de volta', async ({ page }) => {
  const { nuvem, pedidosDeToken } = await simularNuvens(page);
  await page.goto('/');
  await page.locator('summary').click();
  await page
    .getByLabel('ID do aplicativo (cliente) da Microsoft')
    .fill('00000000-0000-0000-0000-000000000001');
  await page.getByLabel('ID do aplicativo (cliente) da Microsoft').dispatchEvent('change');
  await page.getByRole('button', { name: 'Entrar e testar o OneDrive' }).click();
  await expect(page.locator('.ok').first()).toContainText(
    'OneDrive: gravou 10 pacotes cifrados e leu os 10 de volta',
  );
  await expect(page.locator('.falha')).toHaveCount(0);
  expect(pedidosDeToken[0]?.get('code_verifier')?.length).toBeGreaterThan(40);
  expect(pedidosDeToken[0]?.get('grant_type')).toBe('authorization_code');
  expect(nuvem.onedrive.size).toBe(10);
});

test('sem o ID do cliente, a página explica o que falta', async ({ page }) => {
  await page.goto('/');
  await page.locator('summary').click();
  await page.getByLabel('ID do cliente do Google').fill('');
  await page.getByRole('button', { name: 'Entrar e testar o Google Drive' }).click();
  await expect(page.locator('.falha')).toContainText(
    'Cole primeiro o ID do cliente do Google Drive',
  );
});
