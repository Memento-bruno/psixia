// Várias contas Google falsas no mesmo teste (uma nuvem falsa por token): a "escolhida" na tela do
// Google é `atual`. E falhas de rede ou da nuvem no meio do caminho, por `falhar`.
import { type Browser, type BrowserContext, devices, expect, type Page } from '@playwright/test';
import { nav } from './apoio';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';

/** `corpo`: o pedido em texto (no envio, traz o nome do arquivo). */
export type Falha = (metodo: string, url: URL, corpo: string) => number | 'rede' | null;

export class Contas {
  readonly porToken = new Map<string, NuvemFalsa>([
    ['conta-a', new NuvemFalsa()],
    ['conta-b', new NuvemFalsa()],
  ]);
  /** O token que o próximo login devolve (a conta escolhida na tela do Google). */
  atual = 'conta-a';
  falhar: Falha | null = null;

  nuvem(token = 'conta-a'): NuvemFalsa {
    return this.porToken.get(token) as NuvemFalsa;
  }

  nomes(token = 'conta-a'): string[] {
    return [...this.nuvem(token).drive.values()].map((f) => f.nome);
  }

  async simular(contexto: BrowserContext) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': '*',
    };
    await contexto.route('https://accounts.google.com/**', (route) => {
      const u = new URL(route.request().url());
      if (!u.searchParams.get('scope')?.includes(DRIVE)) return route.fallback();
      const volta = `${u.searchParams.get('redirect_uri')}#access_token=${this.atual}&token_type=Bearer&expires_in=3599&scope=${encodeURIComponent(DRIVE)}&state=${u.searchParams.get('state')}`;
      return route.fulfill({ status: 302, headers: { Location: volta } });
    });
    await contexto.route('https://www.googleapis.com/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname.startsWith('/calendar/')) return route.fallback();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const corpo = new Uint8Array(req.postDataBuffer() ?? []);
      const f = this.falhar?.(req.method(), url, Buffer.from(corpo).toString('latin1'));
      if (f === 'rede') return route.abort('internetdisconnected');
      if (typeof f === 'number') {
        return route.fulfill({
          status: f,
          headers: { ...cors, 'Content-Type': 'application/json' },
          body: '{"error":{"code":500,"message":"Backend Error","status":"INTERNAL"}}',
        });
      }
      const cab = await req.allHeaders();
      const nuvem = this.porToken.get((cab.authorization ?? '').replace('Bearer ', ''));
      if (!nuvem) return route.fulfill({ status: 401, headers: cors, body: '{"error":"token"}' });
      const r = nuvem.atender({
        metodo: req.method(),
        url: req.url(),
        cabecalhos: { ...cab, authorization: `Bearer ${TOKEN_VALIDO}` },
        corpo,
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
  }
}

/** Um navegador à parte (PC ou celular), com as contas falsas. */
export async function aparelho(
  browser: Browser,
  contas: Contas,
  baseURL: string,
  tipo: 'Desktop Chrome' | 'Pixel 7' = 'Desktop Chrome',
) {
  const contexto = await browser.newContext({
    ...devices[tipo],
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await contas.simular(contexto);
  const page = await contexto.newPage();
  page.on('dialog', (d) => void d.accept());
  return { contexto, page };
}

export async function abrirSincronizacao(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
}

export async function sincronizarAgora(page: Page) {
  await abrirSincronizacao(page);
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Sincronizado/ })).toBeVisible({
    timeout: 30_000,
  });
}

export async function cadastrar(page: Page, nome: string, cpf: string) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill(nome);
  // E-mail e celular são obrigatórios no cadastro novo.
  await page.getByLabel('E-mail').fill('paciente@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('CPF').fill(cpf);
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: nome })).toBeVisible();
}

/** Pede direto ao banco (atalho dos testes, em main.tsx). */
export function pedirAoBanco<T = unknown>(page: Page, tipo: string, dados: unknown = {}) {
  return page.evaluate(
    ([t, d]) =>
      (
        window as unknown as { pedirAoBanco: (t: string, d: unknown) => Promise<unknown> }
      ).pedirAoBanco(t as string, d),
    [tipo, dados] as const,
  ) as Promise<T>;
}
