// Conexões que duram (Bruno, 26/11: "esse entre novamente para atualizar outlook e google drive
// não pode acontecer"). O Google só manda a renovação quando o login pede "consent", e o app só
// pedia no primeiro login: reabrir ou religar voltava sem ela, e em 1 hora pedia o login de novo.
// A renovação da agenda só ia para o banco depois de 1 hora (o bloqueio de 10 minutos a perdia).
// E a Microsoft dá ao login feito só pelo navegador uma renovação de 24 horas: com a ponte, o login
// volta em entrar/microsoft/ e a ponte troca e renova (90 dias que recomeçam a cada uso).
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { desbloquear, nav, pularDigital, simularGoogle, tocarEntrarComGoogle } from './apoio';
import { TOKEN_VALIDO } from './nuvem-falsa';

const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';
const json = (corpo: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(corpo),
});
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': '*',
};

/**
 * O Google como ele é: a renovação só vem no login com "consent". A ponte (servidor/ponte.ts) troca
 * o código e renova. `curto`: o acesso do Drive "vence" logo, e toda rodada precisa renovar.
 */
class GoogleComPonte {
  /** O "prompt" de cada login, na ordem. */
  prompts: { escopo: string; prompt: string }[] = [];
  /** As renovações pedidas à ponte. */
  renovacoes: string[] = [];
  /** O Google dá a renovação mesmo com "consent"? (false: o estado em que ela se perdeu) */
  daRenovacao = true;

  async simular(contexto: BrowserContext) {
    await simularGoogle(contexto);
    await contexto.route('https://accounts.google.com/**', (route) => {
      const u = new URL(route.request().url());
      const escopo = u.searchParams.get('scope') ?? '';
      const prompt = u.searchParams.get('prompt') ?? '';
      this.prompts.push({ escopo, prompt });
      expect(u.searchParams.get('response_type')).toBe('code');
      expect(u.searchParams.get('access_type')).toBe('offline');
      const qual = escopo.includes(DRIVE) ? 'drive' : 'agenda';
      const consent = prompt.includes('consent') && this.daRenovacao;
      const codigo = `${qual}-${consent ? 'com' : 'sem'}-renovacao`;
      return route.fulfill({
        status: 302,
        headers: {
          Location: `${u.searchParams.get('redirect_uri')}?code=${codigo}&state=${u.searchParams.get('state')}`,
        },
      });
    });
    await contexto.route('**/api/google/estado', (route) => route.fulfill(json({ pronto: true })));
    await contexto.route('**/api/google/token', (route) => {
      const p = route.request().postDataJSON() as {
        tipo: string;
        codigo?: string;
        renovacao?: string;
      };
      if (p.tipo === 'renovar') {
        this.renovacoes.push(p.renovacao ?? '');
        const qual =
          p.renovacao === 'RT-DRIVE' ? 'drive' : p.renovacao === 'RT-AGENDA' ? 'agenda' : '';
        if (!qual) return route.fulfill(json({ error: 'invalid_grant' }, 400));
        return route.fulfill(json(this.acesso(qual)));
      }
      const [qual, com] = (p.codigo ?? '').split('-') as ['drive' | 'agenda', string];
      return route.fulfill(
        json({
          ...this.acesso(qual),
          ...(com === 'com' ? { refresh_token: qual === 'drive' ? 'RT-DRIVE' : 'RT-AGENDA' } : {}),
        }),
      );
    });
  }

  private acesso(qual: 'drive' | 'agenda') {
    return qual === 'drive'
      ? // Vence em 100 s: o app considera vencido (margem de 2 min) e renova a cada rodada.
        { access_token: TOKEN_VALIDO, expires_in: 100, scope: DRIVE }
      : {
          access_token: 'token-agenda',
          expires_in: 3599,
          scope:
            'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
        };
  }
}

/** Uma agenda de fora vazia (Google Calendar ou Microsoft Graph), só para a rodada dar certo. */
async function agendaVazia(contexto: BrowserContext, tokens: string[]) {
  const atender = async (route: import('@playwright/test').Route, lista: 'items' | 'value') => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    expect(tokens).toContain(req.headers().authorization?.replace('Bearer ', ''));
    const u = new URL(req.url());
    const corpo =
      req.method() === 'POST'
        ? { id: `novo-${Math.random().toString(36).slice(2)}`, summary: 'Psixia', name: 'Psixia' }
        : u.pathname.match(/\/calendars\/[^/]+$/)
          ? { id: 'psixia', summary: 'Psixia', name: 'Psixia' }
          : { [lista]: [] };
    return route.fulfill({
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  };
  await contexto.route('https://www.googleapis.com/calendar/**', (r) => atender(r, 'items'));
  await contexto.route('https://graph.microsoft.com/**', (r) => atender(r, 'value'));
}

async function abrirAgendasDeFora(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
}

/**
 * Fecha o app e abre de novo: "Sair" (bloqueia e esquece os acessos da memória da aba) e recarrega
 * a página, como quem fecha a aba e abre o Psixia outra vez.
 */
async function sairEAbrir(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await page.reload();
  await desbloquear(page, 'Configurações');
}

const situacaoDe = (page: Page, nome: string) =>
  page.getByRole('region', { name: nome }).getByRole('status').first();

test('Google Drive: reabrir sem a renovação no aparelho pede "consent", e depois renova sozinho', async ({
  page,
}) => {
  const google = new GoogleComPonte();
  await google.simular(page.context());
  // O estado em que muitos aparelhos ficaram: entrou, mas sem renovação guardada.
  google.daRenovacao = false;
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  expect(google.prompts[0]?.prompt).toContain('consent');
  google.daRenovacao = true;

  // Fechou e abriu: entra pela conta. Este aparelho não tem renovação, então o login pede
  // "consent" (antes, reabrir nunca pedia, e o acesso vencia em 1 hora).
  await sairEAbrir(page);
  expect(google.prompts[1]?.prompt).toContain('consent');

  // O acesso "venceu": a sincronização renova pela ponte, sem pedir login.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
  await page.getByRole('button', { name: /Sincronizar agora/ }).click();
  await expect
    .poll(() => google.renovacoes.filter((r) => r === 'RT-DRIVE').length)
    .toBeGreaterThan(0);
  await expect(page.getByText(/acesso à conta venceu/)).toHaveCount(0);

  // Com a renovação já neste aparelho, reabrir entra direto (sem a tela de permissões de novo).
  await sairEAbrir(page);
  expect(google.prompts[2]?.prompt ?? '').not.toContain('consent');
  expect(google.prompts).toHaveLength(3);
});

test('Google Agenda: a renovação vai para o banco no login e sobrevive ao bloqueio', async ({
  page,
}) => {
  const google = new GoogleComPonte();
  await google.simular(page.context());
  await agendaVazia(page.context(), ['token-agenda']);
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');

  await abrirAgendasDeFora(page);
  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Ligar Google Agenda' }).click();
  await (await janela).waitForEvent('close');
  await expect(situacaoDe(page, 'Google Agenda')).toHaveText(/Atualizada às/, { timeout: 20_000 });
  expect(google.renovacoes).not.toContain('RT-AGENDA');

  // Fechou o app antes de 1 hora: o acesso da memória some. A agenda continua, pela renovação.
  await sairEAbrir(page);
  await abrirAgendasDeFora(page);
  await page.getByRole('button', { name: /Atualizar agora/ }).click();
  await expect(situacaoDe(page, 'Google Agenda')).toHaveText(/Atualizada às/, { timeout: 20_000 });
  expect(google.renovacoes).toContain('RT-AGENDA');
  await expect(page.getByRole('button', { name: 'Entrar no Google Agenda' })).toHaveCount(0);
  // Só os logins do Drive (2) e o da agenda (1): nenhum login a mais.
  expect(google.prompts).toHaveLength(3);
});

test('Outlook pela ponte da Microsoft: volta em entrar/microsoft/ e renova sem login', async ({
  page,
}) => {
  const google = new GoogleComPonte();
  await google.simular(page.context());
  await agendaVazia(page.context(), ['token-ms-1', 'token-ms-2']);
  const microsoft = { voltas: [] as string[], renovacoes: [] as string[] };
  await page.context().route('**/api/microsoft/estado', (r) => r.fulfill(json({ pronto: true })));
  await page.context().route('https://login.microsoftonline.com/**', (route) => {
    const u = new URL(route.request().url());
    // Nada de troca direta do navegador com a Microsoft: tudo pela ponte.
    expect(u.pathname).toMatch(/\/authorize$/);
    const volta = u.searchParams.get('redirect_uri') ?? '';
    microsoft.voltas.push(volta);
    return route.fulfill({
      status: 302,
      headers: { Location: `${volta}?code=codigo-ms&state=${u.searchParams.get('state')}` },
    });
  });
  await page.context().route('**/api/microsoft/token', (route) => {
    const p = route.request().postDataJSON() as {
      tipo: string;
      codigo?: string;
      volta?: string;
      renovacao?: string;
      escopo?: string;
    };
    expect(p.escopo).toContain('Calendars.ReadWrite');
    if (p.tipo === 'codigo') {
      expect(p.codigo).toBe('codigo-ms');
      expect(p.volta).toMatch(/\/entrar\/microsoft\/$/);
      return route.fulfill(
        json({ access_token: 'token-ms-1', refresh_token: 'RT-MS-1', expires_in: 3599 }),
      );
    }
    microsoft.renovacoes.push(p.renovacao ?? '');
    return route.fulfill(
      json({ access_token: 'token-ms-2', refresh_token: 'RT-MS-2', expires_in: 3599 }),
    );
  });

  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  await abrirAgendasDeFora(page);
  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Ligar Outlook' }).click();
  await (await janela).waitForEvent('close');
  await expect(situacaoDe(page, 'Outlook')).toHaveText(/Atualizada às/, { timeout: 20_000 });
  expect(microsoft.voltas).toHaveLength(1);
  expect(microsoft.voltas[0]).toMatch(/\/entrar\/microsoft\/$/);

  // Fechou e abriu: o Outlook renova pela ponte com a renovação guardada no banco (sem a marca).
  await sairEAbrir(page);
  await abrirAgendasDeFora(page);
  await page.getByRole('button', { name: /Atualizar agora/ }).click();
  await expect(situacaoDe(page, 'Outlook')).toHaveText(/Atualizada às/, { timeout: 20_000 });
  expect(microsoft.renovacoes).toEqual(['RT-MS-1']);
  expect(microsoft.voltas).toHaveLength(1);

  // A renovação nova (a Microsoft troca a cada uso) também fica guardada: a próxima usa ela.
  await sairEAbrir(page);
  await abrirAgendasDeFora(page);
  await page.getByRole('button', { name: /Atualizar agora/ }).click();
  await expect(situacaoDe(page, 'Outlook')).toHaveText(/Atualizada às/, { timeout: 20_000 });
  expect(microsoft.renovacoes).toEqual(['RT-MS-1', 'RT-MS-2']);
});
