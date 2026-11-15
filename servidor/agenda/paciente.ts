// Área do paciente (ADR 0029), lado do servidor da agenda.
//
// - Login próprio, separado do login da agenda (/_/entrar continua só identidade): /_/paciente/entrar
//   e /_/paciente/volta pedem também a pasta do Psixia no Drive/OneDrive do PRÓPRIO paciente
//   (Google `drive.file` + `drive.appdata`, não sensíveis; Microsoft `Files.ReadWrite.AppFolder`).
//   O Worker troca o código, confere o id_token e devolve o acesso do Drive ao navegador dentro da
//   própria página (nunca no endereço, nunca guardado aqui). Os documentos ficam no Drive dele.
// - Sessão em outro cookie (`psixia_paciente`), com a identidade (provedor, iss, sub) e não um
//   código: com ela, /api/paciente/caixa calcula na hora o código da conta em cada agenda da lista
//   que o navegador manda (a lista mora no Drive do paciente; o servidor nunca a guarda).
// - A caixa de passagem mora no Durable Object de cada agenda (agendas.ts): envelopes selados, que
//   o servidor não abre, apagados ao buscar ou em 30 dias.
import {
  assinarCookie,
  type ConfigLogin,
  codigoDaConta,
  conferirIdToken,
  ErroLogin,
  lerCookieAssinado,
  lerCookies,
  montarCookie,
  PROVEDORES,
  type Provedor,
  SESSAO_MS,
} from './login';

/** Escopos da área do paciente: identidade + só a pasta do Psixia no Drive/OneDrive dele. */
export const ESCOPOS_PACIENTE: Record<Provedor, string> = {
  google:
    'openid email profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata',
  microsoft: 'openid email profile Files.ReadWrite.AppFolder',
};

export const COOKIE_IDA_PACIENTE = 'psixia_login_paciente';
export const COOKIE_PACIENTE = 'psixia_paciente';
const LOGIN_MS = 10 * 60_000;
/** Teto de agendas por chamada à caixa (ADR 0029: cada uma acorda um Durable Object). */
export const MAX_AGENDAS_POR_CHAMADA = 10;

const b64url = (b: Uint8Array | ArrayBuffer) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const aleatorio = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const iguais = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

/** Apelido que o paciente pediu para somar à lista (veio da agenda ou do convite). */
const APELIDO_SIMPLES = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

type IdaPaciente = { s: string; n: string; v: string; p: Provedor; d: string; x: number };

export async function inicioDoLoginPaciente(
  cfg: ConfigLogin,
  provedor: Provedor,
  origem: string,
  adicionar = '',
  agora = Date.now(),
): Promise<{ url: string; cookie: string }> {
  const app = cfg[provedor];
  if (!app) throw new Error('Login não configurado.');
  const ida: IdaPaciente = {
    s: aleatorio(16),
    n: aleatorio(16),
    v: aleatorio(32),
    p: provedor,
    d: APELIDO_SIMPLES.test(adicionar) ? adicionar : '',
    x: agora + LOGIN_MS,
  };
  const desafio = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ida.v)));
  const u = new URL(PROVEDORES[provedor].autorizar);
  u.search = new URLSearchParams({
    client_id: app.id,
    redirect_uri: `${origem}/_/paciente/volta`,
    response_type: 'code',
    scope: ESCOPOS_PACIENTE[provedor],
    state: ida.s,
    nonce: ida.n,
    code_challenge: desafio,
    code_challenge_method: 'S256',
    prompt: 'select_account',
    ...(provedor === 'google' ? { include_granted_scopes: 'true' } : {}),
  }).toString();
  return {
    url: u.toString(),
    cookie: montarCookie(
      COOKIE_IDA_PACIENTE,
      await assinarCookie(cfg.segredo, ida),
      '/_/paciente/',
      LOGIN_MS / 1000,
    ),
  };
}

export type VoltaPaciente = {
  provedor: Provedor;
  iss: string;
  sub: string;
  nome: string;
  email: string;
  /** Acesso à pasta do Psixia no Drive/OneDrive dele: só vai para a página, nunca é guardado. */
  acesso: string;
  /** Segundos até o acesso vencer. */
  expiraEm: number;
  /** Google: a pessoa desmarcou a permissão do Drive na tela de consentimento. */
  semDrive: boolean;
  /** Agenda para somar à lista do paciente. */
  adicionar: string;
};

export async function voltaDoLoginPaciente(
  cfg: ConfigLogin,
  params: URLSearchParams,
  cookieIda: string | undefined,
  origem: string,
  agora = Date.now(),
  buscar: typeof fetch = fetch,
): Promise<VoltaPaciente> {
  const ida = await lerCookieAssinado<IdaPaciente>(cfg.segredo, cookieIda, agora);
  if (!ida) throw new ErroLogin('O login demorou demais. Tente de novo.');
  if (!iguais(params.get('state') ?? '', ida.s)) throw new ErroLogin('Login inválido.');
  const code = params.get('code');
  if (!code || code.length > 4096) throw new ErroLogin('Login cancelado.');
  const app = cfg[ida.p];
  if (!app) throw new ErroLogin('Login não configurado.');
  const r = await buscar(PROVEDORES[ida.p].token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${origem}/_/paciente/volta`,
      client_id: app.id,
      client_secret: app.segredo,
      code_verifier: ida.v,
    }).toString(),
  });
  if (!r.ok) throw new ErroLogin('Não deu para confirmar o login. Tente de novo.');
  const t = (await r.json()) as {
    id_token?: string;
    access_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!t.id_token || !t.access_token || t.access_token.length > 8192)
    throw new ErroLogin('Login inválido.');
  const id = await conferirIdToken(ida.p, t.id_token, app.id, ida.n, agora, buscar);
  const escopos = (t.scope ?? '').split(' ');
  const semDrive =
    ida.p === 'google' &&
    !(
      escopos.includes('https://www.googleapis.com/auth/drive.file') &&
      escopos.includes('https://www.googleapis.com/auth/drive.appdata')
    );
  return {
    provedor: ida.p,
    iss: id.iss,
    sub: id.sub,
    nome: id.nome,
    email: id.email,
    acesso: t.access_token,
    expiraEm: Math.max(60, Math.min(3600, Math.floor(Number(t.expires_in) || 3600))),
    semDrive,
    adicionar: ida.d,
  };
}

type SessaoPaciente = { p: Provedor; i: string; s: string; x: number };

export const novaSessaoPaciente = async (
  segredo: string,
  v: Pick<VoltaPaciente, 'provedor' | 'iss' | 'sub'>,
  agora: number,
) =>
  montarCookie(
    COOKIE_PACIENTE,
    await assinarCookie(segredo, { p: v.provedor, i: v.iss, s: v.sub, x: agora + SESSAO_MS }),
    '/',
    SESSAO_MS / 1000,
  );

export const apagarSessaoPaciente = () => montarCookie(COOKIE_PACIENTE, '', '/', 0);

/** O código desta conta em cada agenda pedida (só com sessão válida da área do paciente). */
export async function codigosDaSessao(
  segredo: string | undefined,
  cookies: string | null,
  apelidos: readonly string[],
  agora = Date.now(),
): Promise<Map<string, string> | null> {
  if (!segredo) return null;
  const s = await lerCookieAssinado<SessaoPaciente>(
    segredo,
    lerCookies(cookies)[COOKIE_PACIENTE],
    agora,
  );
  if (!s || (s.p !== 'google' && s.p !== 'microsoft') || !s.i || !s.s) return null;
  const mapa = new Map<string, string>();
  for (const a of apelidos) mapa.set(a, await codigoDaConta(segredo, a, s.p, s.i, s.s));
  return mapa;
}

// ─── A página (a interface vem em /_/paciente.js) ────────────────────────────────────────────

const escapar = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

/** JSON seguro dentro de <script type="application/json"> (sem "</script>" nem "<!--"). */
const jsonNaPagina = (o: unknown) =>
  JSON.stringify(o)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');

export type DadosPaginaPaciente = {
  provedores: Provedor[];
  /** Só na volta do login: quem entrou e o acesso do Drive (na memória da página). */
  entrou?: {
    provedor: Provedor;
    nome: string;
    email: string;
    acesso: string;
    expiraEm: number;
    semDrive: boolean;
    adicionar: string;
  };
};

export const CSP_PACIENTE = [
  "default-src 'none'",
  // `wasm-unsafe-eval`: a libsodium (sela e abre os envelopes no navegador dele).
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  // A fonte vai dentro do CSS.
  'font-src data:',
  // O navegador fala direto com o Drive/OneDrive do paciente; com este Worker, só a mesma origem.
  "connect-src 'self' https://www.googleapis.com https://graph.microsoft.com",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export function paginaPaciente(d: DadosPaginaPaciente): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapar('Área do paciente · Psixia')}</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/_/paciente.css">
</head>
<body>
<main id="paciente"><p>Carregando…</p></main>
<script type="application/json" id="dados-paciente">${jsonNaPagina(d)}</script>
<script type="module" src="/_/paciente.js"></script>
</body>
</html>`;
}
