// Passos comuns dos testes de tela. Desde 28/10 o Psixia entra pela conta Google ou Microsoft: o
// login do Google e a API do Drive são simulados (a nuvem falsa da prova 2), o resto é o app de
// verdade.
import { type BrowserContext, expect, type Locator, type Page } from '@playwright/test';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
/** O código que o Google falso devolve no login com código (com a ponte). */
export const CODIGO_DO_GOOGLE = 'codigo-do-google-de-teste';
/** A renovação que a ponte falsa devolve com o código e aceita depois (o F5 e o bloqueio). */
export const RENOVACAO_DO_GOOGLE = 'renovacao-do-google-de-teste';

/**
 * Simula o Google neste navegador: o login volta na hora com o acesso (só a permissão do Drive, para
 * a agenda não ligar sozinha nos testes que não são dela) e o Drive guarda tudo em `nuvem`.
 */
export async function simularGoogle(
  contexto: BrowserContext,
  nuvem = new NuvemFalsa(),
  escopos = DRIVE,
  { ponte = false }: { ponte?: boolean } = {},
): Promise<NuvemFalsa> {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  // Com `ponte`, como no site publicado: a ponte do Worker (servidor/ponte.ts) troca o código do
  // login pelo acesso. Sem ela, o Google devolve o acesso no endereço (só nos testes de tela).
  if (ponte) {
    await contexto.route('**/api/google/estado', (route) =>
      route.fulfill({ contentType: 'application/json', body: '{"pronto":true}' }),
    );
    await contexto.route('**/api/google/token', (route) => {
      const corpo = route.request().postDataJSON() as {
        tipo?: string;
        codigo?: string;
        renovacao?: string;
      };
      const certo =
        (corpo.tipo === 'codigo' && corpo.codigo === CODIGO_DO_GOOGLE) ||
        (corpo.tipo === 'renovar' && corpo.renovacao === RENOVACAO_DO_GOOGLE);
      return route.fulfill({
        status: certo ? 200 : 400,
        contentType: 'application/json',
        body: JSON.stringify(
          certo
            ? {
                access_token: TOKEN_VALIDO,
                expires_in: 3599,
                scope: escopos,
                ...(corpo.tipo === 'codigo' ? { refresh_token: RENOVACAO_DO_GOOGLE } : {}),
              }
            : { error: 'invalid_grant' },
        ),
      });
    });
  }
  await contexto.route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    // Só o login de entrar no Psixia (o da agenda sozinha fica com o teste dela).
    if (!u.searchParams.get('scope')?.includes(DRIVE)) return route.fallback();
    const estado = u.searchParams.get('state');
    const volta =
      u.searchParams.get('response_type') === 'code'
        ? `${u.searchParams.get('redirect_uri')}?code=${CODIGO_DO_GOOGLE}&state=${estado}`
        : `${u.searchParams.get('redirect_uri')}#access_token=${TOKEN_VALIDO}&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(escopos)}&state=${estado}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await contexto.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    // A agenda fica com o teste dela.
    if (new URL(req.url()).pathname.startsWith('/calendar/')) return route.fallback();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const r = nuvem.atender({
      metodo: req.method(),
      url: req.url(),
      cabecalhos: await req.allHeaders(),
      corpo: new Uint8Array(req.postDataBuffer() ?? []),
    });
    return route.fulfill({
      status: r.status,
      headers: {
        ...cors,
        'Access-Control-Expose-Headers': 'Location',
        ...(r.tipo ? { 'Content-Type': r.tipo } : {}),
        ...r.cabecalhos,
      },
      ...(r.corpo === undefined ? {} : { body: Buffer.from(r.corpo) }),
    });
  });
  return nuvem;
}

/** Marca "Li e aceito os termos" na tela de entrar, se ainda não estiver marcada. */
export async function aceitarTermos(onde: Page | Locator) {
  const caixa = onde.getByRole('checkbox', { name: /Li e aceito os termos de uso/ });
  // A caixa aparece junto com os botões de entrar: espera a tela abrir antes de procurá-la.
  await expect(onde.getByRole('button', { name: /^Entrar com / }).first()).toBeVisible({
    timeout: 20_000,
  });
  if ((await caixa.count()) > 0 && !(await caixa.isChecked())) await caixa.check();
}

/**
 * Toca em "Entrar com Google" (dentro de `onde`, quando a tela tem mais de um) e espera a janela do
 * login se fechar.
 */
export async function tocarEntrarComGoogle(page: Page, onde: Page | Locator = page) {
  await aceitarTermos(onde);
  const janela = page.context().waitForEvent('page');
  await onde.getByRole('button', { name: 'Entrar com Google' }).click();
  await (await janela).waitForEvent('close');
}

/**
 * Depois de entrar: a oferta da digital aparece se o aparelho tem; "Agora não". Espera a tela
 * `titulo` (sem ele, o menu do app aberto).
 */
export async function pularDigital(page: Page, titulo?: string) {
  const agoraNao = page.getByRole('button', { name: 'Agora não' });
  const tela = titulo ? page.getByRole('heading', { name: titulo, level: 1 }) : nav(page);
  await expect(agoraNao.or(tela)).toBeVisible({ timeout: 30_000 });
  if (await agoraNao.isVisible()) await agoraNao.click();
  await expect(tela).toBeVisible({ timeout: 20_000 });
}

/**
 * Aparelho novo: entra pelo Google (simulado) e cai na lista vazia. Devolve a nuvem, para outro
 * navegador entrar no mesmo consultório.
 */
export async function entrarNoApp(page: Page, nuvem?: NuvemFalsa): Promise<NuvemFalsa> {
  const n = await simularGoogle(page.context(), nuvem);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible();
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  return n;
}

export async function usarExemplo(page: Page) {
  await entrarNoApp(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
}

export const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

/** Abre o app bloqueado entrando pela conta e espera a tela `titulo` (a mesma de antes). */
export async function desbloquear(page: Page, titulo = 'Pacientes') {
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await tocarEntrarComGoogle(page);
  await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible({
    timeout: 20_000,
  });
}

/** Digital/rosto: um autenticador virtual do Chromium faz o papel do aparelho. */
export async function ligarAutenticador(page: Page, prf = true) {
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

/**
 * O envio cifrado para o Drive (a sincronização, ligada desde que se entra pela conta): o único
 * pedido para fora do site que os testes de "sem sair do site" aceitam. Os PDFs não saem.
 */
export const cifrado = (url: string) =>
  url.startsWith('https://www.googleapis.com/') && /\/drive\/v3\//.test(url);

/**
 * Fecha a aba e abre de novo (o F5 sozinho mantém o app aberto naquela aba, veja app/sessao.tsx).
 */
export async function reabrir(page: Page) {
  // A chave do F5 fica na memória do service worker (app/sessao.tsx): fechar a aba = esquecê-la.
  await page.evaluate(async () => {
    const sw = (await navigator.serviceWorker?.ready)?.active;
    if (!sw) return;
    await new Promise<void>((ok) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = () => ok();
      sw.postMessage({ tipo: 'psixia-esquecer' }, [canal.port2]);
      setTimeout(ok, 1_500);
    });
  });
  await page.reload();
}
