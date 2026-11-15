// Login do paciente na agenda pública (ADR 0028, decisão 6): só para saber quem é, nunca para
// mexer em nada da conta dele. Google e Microsoft com `openid email profile`, `state`, `nonce` e
// PKCE; o Worker troca o código, confere o `id_token` (assinatura pelas chaves públicas do
// provedor, `iss`, `aud`, `exp`, `nonce`) e guarda numa sessão curta (cookie HttpOnly assinado)
// só a agenda, o código embaralhado e a validade.
//
// O código embaralhado: HMAC-SHA256(chave do servidor, agenda ‖ provedor ‖ iss ‖ sub). Usa o `sub`
// (fixo), não o e-mail. A agenda entra no cálculo: a mesma pessoa tem um código diferente em cada
// agenda, e nenhuma agenda consegue saber que ela também é paciente de outra (pedido do Bruno,
// 15/11: uma conta nunca fica presa a uma psicóloga só).
//
// Nome e e-mail da conta não ficam no servidor: voltam ao navegador da pessoa no fragmento do
// endereço (`#entrou=`, que não é mandado a servidor nenhum) só para preencher a ficha.

export type Provedor = 'google' | 'microsoft';

export const PROVEDORES: Record<
  Provedor,
  { nome: string; autorizar: string; token: string; chaves: string }
> = {
  google: {
    nome: 'Google',
    autorizar: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    chaves: 'https://www.googleapis.com/oauth2/v3/certs',
  },
  microsoft: {
    nome: 'Microsoft',
    autorizar: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    chaves: 'https://login.microsoftonline.com/common/discovery/v2.0/keys',
  },
};

/** Só identidade. Nada de agenda, Drive, e-mail para ler ou contatos. */
export const ESCOPOS = 'openid email profile';

export type ConfigLogin = {
  /** Segredo do servidor (SERVIDOR_SEGREDO): assina os cookies e embaralha o código. */
  segredo: string;
  google?: { id: string; segredo: string } | undefined;
  microsoft?: { id: string; segredo: string } | undefined;
};

/** Quais provedores estão prontos (o botão só aparece para eles). */
export const provedoresLigados = (c: Partial<ConfigLogin>): Provedor[] =>
  c.segredo ? (['google', 'microsoft'] as const).filter((p) => c[p]?.id && c[p]?.segredo) : [];

export const SESSAO_MS = 30 * 60_000;
const LOGIN_MS = 10 * 60_000;
export const COOKIE_LOGIN = 'psixia_login';
export const cookieSessao = (apelido: string) => `psixia_conta_${apelido}`;

// ─── Utilidades ──────────────────────────────────────────────────────────────────────────────

const b64url = (b: Uint8Array | ArrayBuffer) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const deB64url = (s: string) => {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
};
const texto = new TextEncoder();
const aleatorio = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function hmac(segredo: string, rotulo: string, dados: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    texto.encode(`${rotulo}\n${segredo}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return b64url(await crypto.subtle.sign('HMAC', chave, texto.encode(dados)));
}

/** Comparação em tempo constante (o tamanho já é fixo nos usos daqui). */
function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** `dados.assinatura`, com validade `x` (ms) dentro. */
export async function assinarCookie(segredo: string, dados: Record<string, unknown>) {
  const corpo = b64url(texto.encode(JSON.stringify(dados)));
  return `${corpo}.${await hmac(segredo, 'cookie', corpo)}`;
}

export async function lerCookieAssinado<T extends { x: number }>(
  segredo: string,
  valor: string | undefined,
  agora: number,
): Promise<T | null> {
  if (!valor || valor.length > 2048) return null;
  const [corpo, ass] = valor.split('.');
  if (!corpo || !ass || !iguais(ass, await hmac(segredo, 'cookie', corpo))) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(deB64url(corpo))) as T;
    return typeof d.x === 'number' && d.x > agora ? d : null;
  } catch {
    return null;
  }
}

export function lerCookies(cabecalho: string | null): Record<string, string> {
  const r: Record<string, string> = {};
  for (const parte of (cabecalho ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (i > 0) r[parte.slice(0, i).trim()] = parte.slice(i + 1).trim();
  }
  return r;
}

export const montarCookie = (nome: string, valor: string, caminho: string, segundos: number) =>
  `${nome}=${valor}; Path=${caminho}; Max-Age=${segundos}; HttpOnly; Secure; SameSite=Lax`;

/** O código embaralhado desta conta nesta agenda. */
export const codigoDaConta = (
  segredo: string,
  apelido: string,
  provedor: Provedor,
  iss: string,
  sub: string,
) => hmac(segredo, 'codigo', `${apelido}\n${provedor}\n${iss}\n${sub}`);

// ─── Ida ao Google ou à Microsoft ────────────────────────────────────────────────────────────

type Ida = { s: string; n: string; v: string; a: string; l: string; p: Provedor; x: number };

export async function inicioDoLogin(
  cfg: ConfigLogin,
  provedor: Provedor,
  apelido: string,
  link: string,
  origem: string,
  agora = Date.now(),
): Promise<{ url: string; cookie: string }> {
  const app = cfg[provedor];
  if (!app) throw new Error('Login não configurado.');
  const ida: Ida = {
    s: aleatorio(16),
    n: aleatorio(16),
    v: aleatorio(32),
    a: apelido,
    l: link,
    p: provedor,
    x: agora + LOGIN_MS,
  };
  const desafio = b64url(await crypto.subtle.digest('SHA-256', texto.encode(ida.v)));
  const u = new URL(PROVEDORES[provedor].autorizar);
  u.search = new URLSearchParams({
    client_id: app.id,
    redirect_uri: `${origem}/_/volta`,
    response_type: 'code',
    scope: ESCOPOS,
    state: ida.s,
    nonce: ida.n,
    code_challenge: desafio,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return {
    url: u.toString(),
    cookie: montarCookie(
      COOKIE_LOGIN,
      await assinarCookie(cfg.segredo, ida),
      '/_/',
      LOGIN_MS / 1000,
    ),
  };
}

// ─── Volta: troca o código e confere o id_token ──────────────────────────────────────────────

export class ErroLogin extends Error {}

type Jwk = JsonWebKey & { kid?: string };
const cacheChaves = new Map<string, { chaves: Jwk[]; ate: number }>();
export const esquecerChaves = () => cacheChaves.clear();

async function chavesDo(provedor: Provedor, buscar: typeof fetch, agora: number): Promise<Jwk[]> {
  const g = cacheChaves.get(provedor);
  if (g && g.ate > agora) return g.chaves;
  const r = await buscar(PROVEDORES[provedor].chaves);
  if (!r.ok) throw new ErroLogin('Não deu para conferir o login agora.');
  const chaves = ((await r.json()) as { keys?: Jwk[] }).keys ?? [];
  cacheChaves.set(provedor, { chaves, ate: agora + 3_600_000 });
  return chaves;
}

export type Identidade = { iss: string; sub: string; nome: string; email: string };

/** Confere o id_token (RS256) e devolve a identidade. Qualquer falha: ErroLogin. */
export async function conferirIdToken(
  provedor: Provedor,
  idToken: string,
  clienteId: string,
  nonce: string,
  agora: number,
  buscar: typeof fetch = fetch,
): Promise<Identidade> {
  const partes = idToken.split('.');
  if (partes.length !== 3) throw new ErroLogin('Login inválido.');
  const [c64, p64, a64] = partes as [string, string, string];
  let cab: { alg?: string; kid?: string };
  let d: Record<string, unknown>;
  try {
    cab = JSON.parse(new TextDecoder().decode(deB64url(c64)));
    d = JSON.parse(new TextDecoder().decode(deB64url(p64)));
  } catch {
    throw new ErroLogin('Login inválido.');
  }
  if (cab.alg !== 'RS256' || !cab.kid) throw new ErroLogin('Login inválido.');
  const jwk = (await chavesDo(provedor, buscar, agora)).find((k) => k.kid === cab.kid);
  if (!jwk) throw new ErroLogin('Login inválido.');
  const chave = await crypto.subtle.importKey(
    'jwk',
    { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true } as JsonWebKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const ok = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    chave,
    deB64url(a64),
    texto.encode(`${c64}.${p64}`),
  );
  if (!ok) throw new ErroLogin('Login inválido.');
  const seg = Math.floor(agora / 1000);
  if (d.aud !== clienteId) throw new ErroLogin('Login de outro app.');
  if (typeof d.exp !== 'number' || d.exp < seg - 60) throw new ErroLogin('Login vencido.');
  if (typeof d.iat === 'number' && d.iat > seg + 300) throw new ErroLogin('Login inválido.');
  if (typeof d.nonce !== 'string' || !iguais(d.nonce, nonce))
    throw new ErroLogin('Login repetido.');
  const iss = String(d.iss ?? '');
  const issOk =
    provedor === 'google'
      ? iss === 'https://accounts.google.com' || iss === 'accounts.google.com'
      : typeof d.tid === 'string' &&
        /^[0-9a-f-]{36}$/.test(d.tid) &&
        iss === `https://login.microsoftonline.com/${d.tid}/v2.0`;
  if (!issOk) throw new ErroLogin('Login de outro emissor.');
  if (typeof d.sub !== 'string' || !d.sub || d.sub.length > 255)
    throw new ErroLogin('Login inválido.');
  const email = String(d.email ?? d.preferred_username ?? '').slice(0, 254);
  return { iss, sub: d.sub, nome: String(d.name ?? '').slice(0, 120), email };
}

export type Volta = {
  apelido: string;
  link: string;
  codigo: string;
  nome: string;
  email: string;
};

export async function voltaDoLogin(
  cfg: ConfigLogin,
  params: URLSearchParams,
  cookieIda: string | undefined,
  origem: string,
  agora = Date.now(),
  buscar: typeof fetch = fetch,
): Promise<Volta> {
  const ida = await lerCookieAssinado<Ida>(cfg.segredo, cookieIda, agora);
  if (!ida) throw new ErroLogin('O login demorou demais. Tente de novo.');
  const state = params.get('state') ?? '';
  if (!iguais(state, ida.s)) throw new ErroLogin('Login inválido.');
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
      redirect_uri: `${origem}/_/volta`,
      client_id: app.id,
      client_secret: app.segredo,
      code_verifier: ida.v,
    }).toString(),
  });
  if (!r.ok) throw new ErroLogin('Não deu para confirmar o login. Tente de novo.');
  const { id_token } = (await r.json()) as { id_token?: string };
  if (!id_token) throw new ErroLogin('Login inválido.');
  const id = await conferirIdToken(ida.p, id_token, app.id, ida.n, agora, buscar);
  return {
    apelido: ida.a,
    link: ida.l,
    codigo: await codigoDaConta(cfg.segredo, ida.a, ida.p, id.iss, id.sub),
    nome: id.nome,
    email: id.email,
  };
}

/** O código da sessão desta agenda, se o cookie for válido. */
export async function sessaoDaAgenda(
  segredo: string | undefined,
  cookies: string | null,
  apelido: string,
  agora = Date.now(),
): Promise<string | null> {
  if (!segredo) return null;
  const s = await lerCookieAssinado<{ a: string; c: string; x: number }>(
    segredo,
    lerCookies(cookies)[cookieSessao(apelido)],
    agora,
  );
  return s && s.a === apelido ? s.c : null;
}

export const novaSessao = async (segredo: string, apelido: string, codigo: string, agora: number) =>
  montarCookie(
    cookieSessao(apelido),
    await assinarCookie(segredo, { a: apelido, c: codigo, x: agora + SESSAO_MS }),
    '/',
    SESSAO_MS / 1000,
  );
