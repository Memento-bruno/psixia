// Ponte do Google (pedido do Bruno, 26/10): o acesso do Google feito só pelo navegador dura 1
// hora. Para durar semanas, o Google exige trocar o código por um "acesso de renovação" usando a
// chave secreta do app, que não pode ir para o navegador. Este Worker faz só essa troca: recebe o
// código (ou a renovação) do próprio Psixia, junta a chave guardada como segredo no Cloudflare
// (GOOGLE_CLIENT_SECRET, nunca no código) e devolve a resposta do Google. Nenhum dado de paciente
// passa por aqui, e nada é guardado. Todo o resto continua sendo arquivo estático (site/).
//
// Ponte da Microsoft (26/11, Bruno: "esse entre novamente não pode acontecer"): o login da
// Microsoft feito só pelo navegador (SPA) recebe uma renovação que morre em 24 horas, sem jeito de
// esticar; o Outlook e o OneDrive pediam o login todo dia. Com a ponte ligada (MICROSOFT_PONTE "1",
// depois de cadastrar <app>/entrar/microsoft/ no Entra como "celular e computador"), o app manda o
// código e a renovação para cá, e a troca sai do Worker, sem o cabeçalho Origin do navegador: aí a
// Microsoft dá a renovação de app comum, de 90 dias que recomeçam a cada uso. Cliente público, sem
// chave secreta; se um dia o cadastro for "Web" com chave, ela vai no segredo
// MICROSOFT_CLIENT_SECRET (nunca no código). Como na do Google, nada é guardado aqui e os logs
// levam só o resultado, nunca os tokens.
//
// Recado do login (28/10): no iPhone, o Psixia instalado na tela inicial e o Safari não enxergam o
// armazenamento um do outro. Quando o login volta no Safari, a página de volta não acha o pedido e
// deixa aqui o código do login, guardado pelo "state" do pedido (256 bits de acaso), por até 10
// minutos e para uma leitura só.
// Desde 06/11 (revisão de segurança, ADR 0018): o "state" não basta para ler o recado. Quem começa
// o login escolhe o "state", então um golpista podia começar um login, mandar o link para a
// psicóloga e ler aqui o código que o navegador dela deixava. Agora a página de volta, depois de a
// psicóloga confirmar, sorteia um código de 6 números, mostra na tela e manda junto só o resumo
// SHA-256 de "state:código". O recado só sai para quem digitar o código no Psixia; 5 erros apagam o
// recado. O código nasce no aparelho da psicóloga: quem está longe não tem como saber.

import { type EnvLicenca, rotasLicenca } from './rotasLicenca';

export { Licencas } from './rotasLicenca';

type Armazem = {
  get<T>(chave: string): Promise<T | undefined>;
  put(chave: string, valor: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(quando: number): Promise<void>;
};
type EstadoDO = { storage: Armazem };
type Recados = {
  idFromName(nome: string): unknown;
  get(id: unknown): { fetch: (r: Request) => Promise<Response> };
};

/** Limite de pedidos do Cloudflare (Workers Rate Limiting, grátis): conta por chave e minuto. */
type Limite = { limit(o: { key: string }): Promise<{ success: boolean }> };

type Env = EnvLicenca & {
  ASSETS: { fetch: (r: Request) => Promise<Response> };
  GOOGLE_CLIENT_SECRET?: string;
  /** "1": a ponte da Microsoft está ligada (o endereço de volta dela já está cadastrado no Entra). */
  MICROSOFT_PONTE?: string;
  /** Só se o cadastro no Entra for "Web" (cliente com chave). Público, não precisa. */
  MICROSOFT_CLIENT_SECRET?: string;
  RECADOS?: Recados;
  /** Troca e renovação do acesso do Google: poucos por minuto por endereço. */
  LIMITE_TOKEN?: Limite;
  /** O resto de /api/ (recado do login, estado da ponte). */
  LIMITE_API?: Limite;
};

const VALIDADE_RECADO_MS = 10 * 60_000;
/** Erros de código aceitos antes de o recado ser apagado. */
const TENTATIVAS_RECADO = 5;
type ConteudoRecado = {
  codigo?: string | undefined;
  erro?: string | undefined;
  descricao?: string | undefined;
};
/** Como fica guardado: com o resumo de "state:código" (nunca o código de 6 números em si). */
type RecadoGuardado = ConteudoRecado & { prova: string };

/** Um recado por login (Durable Object com o nome do "state"). */
export class Recado {
  constructor(private readonly estado: EstadoDO) {}

  async fetch(req: Request): Promise<Response> {
    const s = this.estado.storage;
    if (req.method === 'PUT') {
      if (await s.get('recado')) return json({ error: 'repetido' }, 409);
      await s.put('recado', await req.json());
      await s.setAlarm(Date.now() + VALIDADE_RECADO_MS);
      return json({ ok: true });
    }
    const r = await s.get<RecadoGuardado>('recado');
    if (new URL(req.url).pathname === '/abrir') {
      if (!r) return json({ error: 'sem_recado' }, 404);
      const { prova } = (await req.json()) as { prova?: string };
      if (prova === r.prova) {
        await s.deleteAll();
        return json({ codigo: r.codigo, erro: r.erro, descricao: r.descricao });
      }
      const erradas = ((await s.get<number>('erradas')) ?? 0) + 1;
      if (erradas >= TENTATIVAS_RECADO) {
        await s.deleteAll();
        return json({ error: 'numero', restam: 0 }, 403);
      }
      await s.put('erradas', erradas);
      return json({ error: 'numero', restam: TENTATIVAS_RECADO - erradas }, 403);
    }
    // Só diz se chegou: o conteúdo sai só com o código (o app pergunta a cada 2 s; um 404 sujaria o
    // console a cada vez, por isso 200 vazio quando não há nada).
    return json(r ? { chegou: true } : {});
  }

  async alarm(): Promise<void> {
    await this.estado.storage.deleteAll();
  }
}

/** SHA-256 de "state:código", em hexadecimal: o mesmo cálculo de apps/web/src/nuvem/conta.ts. */
export async function provaDoCodigo(estado: string, codigo: string): Promise<string> {
  const resumo = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${estado}:${codigo}`),
  );
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Público (aparece no endereço de login); o mesmo de apps/web/src/nuvem/conta.ts.
const CLIENTE_GOOGLE = '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com';

// Público também; o mesmo de apps/web/src/nuvem/conta.ts.
const CLIENTE_MICROSOFT = '977b9d38-27c7-4a94-95bf-40ed054935f4';
/** As permissões que o Psixia pede à Microsoft (nuvem/conta.ts): a ponte não troca outras. */
const ESCOPOS_MICROSOFT = new Set([
  'https://graph.microsoft.com/Files.ReadWrite.AppFolder',
  'https://graph.microsoft.com/Calendars.ReadWrite',
  'https://graph.microsoft.com/Mail.Send',
  'offline_access',
]);
const MICROSOFT_TOKEN = 'https://login.microsoftonline.com/common/oauth2/v2.0/token';
export const ponteMicrosoftLigada = (env: { MICROSOFT_PONTE?: string }) =>
  env.MICROSOFT_PONTE === '1';

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

/**
 * Só o próprio site pode pedir (outro site não usa a chave do Psixia). O site usa
 * "Referrer-Policy: no-referrer", e com ela o navegador manda "Origin: null" num POST do próprio
 * site; por isso vale também o Sec-Fetch-Site, que o navegador preenche e uma página não forja.
 */
function doSite(req: Request, url: URL): boolean {
  const origem = req.headers.get('Origin');
  const site = req.headers.get('Sec-Fetch-Site');
  return (
    origem === url.origin ||
    (site === 'same-origin' && (origem === null || origem === 'null')) ||
    // Um GET do próprio site não manda Origin.
    (req.method === 'GET' && site === 'same-origin')
  );
}

const ESTADO_VALIDO = /^[A-Za-z0-9_-]{43}$/;

/** A pergunta do app "esta ponte guarda recados?": responde sem acordar um Durable Object. */
const ESTADO_DE_TESTE = '0'.repeat(43);

const PROVA_VALIDA = /^[0-9a-f]{64}$/;
const CODIGO_VALIDO = /^\d{6}$/;

async function recado(req: Request, env: Env, url: URL): Promise<Response> {
  if (!doSite(req, url)) return json({ error: 'origem' }, 403);
  if (!env.RECADOS) return json({ error: 'sem_recados' }, 503);
  const estado = url.searchParams.get('estado') ?? '';
  if (!ESTADO_VALIDO.test(estado)) return json({ error: 'pedido' }, 400);
  const abrir = url.pathname === '/api/recado/abrir';
  if (estado === ESTADO_DE_TESTE)
    return req.method === 'GET' && !abrir ? json({}) : json({ error: 'pedido' }, 400);
  const caixa = env.RECADOS.get(env.RECADOS.idFromName(estado));
  if (req.method === 'GET') return caixa.fetch(new Request('https://recado/', { method: 'GET' }));
  let p: ConteudoRecado & { prova?: unknown; numero?: unknown };
  try {
    p = await req.json();
  } catch {
    return json({ error: 'pedido' }, 400);
  }
  if (typeof p !== 'object' || p === null) return json({ error: 'pedido' }, 400);
  if (abrir) {
    // O código vai no corpo, não no endereço: os logs do Worker guardam o endereço.
    if (typeof p.numero !== 'string' || !CODIGO_VALIDO.test(p.numero))
      return json({ error: 'pedido' }, 400);
    return caixa.fetch(
      new Request('https://recado/abrir', {
        method: 'POST',
        body: JSON.stringify({ prova: await provaDoCodigo(estado, p.numero) }),
      }),
    );
  }
  const curto = (v: unknown) => (typeof v === 'string' && v.length <= 4096 ? v : undefined);
  const conteudo: RecadoGuardado = {
    codigo: curto(p.codigo),
    erro: curto(p.erro),
    descricao: curto(p.descricao),
    prova: typeof p.prova === 'string' && PROVA_VALIDA.test(p.prova) ? p.prova : '',
  };
  if ((!conteudo.codigo && !conteudo.erro) || !conteudo.prova)
    return json({ error: 'pedido' }, 400);
  return caixa.fetch(
    new Request('https://recado/', { method: 'PUT', body: JSON.stringify(conteudo) }),
  );
}

async function token(req: Request, env: Env, url: URL): Promise<Response> {
  if (!doSite(req, url)) return json({ error: 'origem' }, 403);
  if (!env.GOOGLE_CLIENT_SECRET) return json({ error: 'sem_chave' }, 503);
  let p: {
    tipo?: string;
    codigo?: string;
    verificador?: string;
    volta?: string;
    renovacao?: string;
  };
  try {
    p = await req.json();
  } catch {
    return json({ error: 'pedido' }, 400);
  }
  if (typeof p !== 'object' || p === null) return json({ error: 'pedido' }, 400);
  const form = new URLSearchParams({
    client_id: CLIENTE_GOOGLE,
    client_secret: env.GOOGLE_CLIENT_SECRET,
  });
  if (p.tipo === 'codigo' && p.codigo && p.verificador && p.volta?.startsWith(`${url.origin}/`)) {
    form.set('grant_type', 'authorization_code');
    form.set('code', p.codigo);
    form.set('code_verifier', p.verificador);
    form.set('redirect_uri', p.volta);
  } else if (p.tipo === 'renovar' && p.renovacao) {
    form.set('grant_type', 'refresh_token');
    form.set('refresh_token', p.renovacao);
  } else return json({ error: 'pedido' }, 400);
  // Google fora do ar ou devolvendo uma página de erro (não JSON): resposta clara ao app, em vez de
  // um erro 500 sem corpo.
  let r: Response;
  let j: Record<string, unknown>;
  try {
    r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    j = (await r.json()) as Record<string, unknown>;
  } catch {
    console.log(JSON.stringify({ tipo: p.tipo, status: 'sem_resposta_do_google' }));
    return json({ error: 'temporarily_unavailable' }, 502);
  }
  const { access_token, expires_in, refresh_token, scope, error, error_description } = j;
  // Só o resultado, para achar problemas nos logs do Worker (nunca os tokens).
  console.log(
    JSON.stringify({
      tipo: p.tipo,
      status: r.status,
      error,
      renovacao: Boolean(refresh_token),
      scope,
    }),
  );
  return json(
    { access_token, expires_in, refresh_token, scope, error, error_description },
    r.status,
  );
}

function escoposValidos(escopo: unknown): escopo is string {
  if (typeof escopo !== 'string' || escopo.length > 400) return false;
  const lista = escopo.split(' ');
  return lista.length > 0 && lista.every((e) => ESCOPOS_MICROSOFT.has(e));
}

async function tokenMicrosoft(req: Request, env: Env, url: URL): Promise<Response> {
  if (!doSite(req, url)) return json({ error: 'origem' }, 403);
  if (!ponteMicrosoftLigada(env)) return json({ error: 'sem_ponte' }, 503);
  let p: {
    tipo?: string;
    codigo?: string;
    verificador?: string;
    volta?: string;
    renovacao?: string;
    escopo?: string;
  };
  try {
    p = await req.json();
  } catch {
    return json({ error: 'pedido' }, 400);
  }
  if (typeof p !== 'object' || p === null || !escoposValidos(p.escopo))
    return json({ error: 'pedido' }, 400);
  const form = new URLSearchParams({ client_id: CLIENTE_MICROSOFT, scope: p.escopo });
  if (env.MICROSOFT_CLIENT_SECRET) form.set('client_secret', env.MICROSOFT_CLIENT_SECRET);
  if (
    p.tipo === 'codigo' &&
    typeof p.codigo === 'string' &&
    p.codigo &&
    typeof p.verificador === 'string' &&
    p.verificador &&
    typeof p.volta === 'string' &&
    p.volta.startsWith(`${url.origin}/`) &&
    p.volta.endsWith('/entrar/microsoft/')
  ) {
    form.set('grant_type', 'authorization_code');
    form.set('code', p.codigo);
    form.set('code_verifier', p.verificador);
    form.set('redirect_uri', p.volta);
  } else if (p.tipo === 'renovar' && typeof p.renovacao === 'string' && p.renovacao) {
    form.set('grant_type', 'refresh_token');
    form.set('refresh_token', p.renovacao);
  } else return json({ error: 'pedido' }, 400);
  let r: Response;
  let j: Record<string, unknown>;
  try {
    // Sem Origin (pedido do servidor): a Microsoft trata como app comum, renovação de 90 dias.
    r = await fetch(MICROSOFT_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    j = (await r.json()) as Record<string, unknown>;
  } catch {
    console.log(JSON.stringify({ ponte: 'microsoft', tipo: p.tipo, status: 'sem_resposta' }));
    return json({ error: 'temporarily_unavailable' }, 502);
  }
  const { access_token, expires_in, refresh_token, scope, error, error_description } = j;
  const codigos = Array.isArray(j.error_codes) ? j.error_codes : undefined;
  // Só o resultado (com o número AADSTS do erro), nunca os tokens.
  console.log(
    JSON.stringify({
      ponte: 'microsoft',
      tipo: p.tipo,
      status: r.status,
      error,
      codigos,
      renovacao: Boolean(refresh_token),
      scope,
    }),
  );
  return json(
    { access_token, expires_in, refresh_token, scope, error, error_description },
    r.status,
  );
}

/**
 * Limite de pedidos por endereço (pedido do Bruno, 01/11: ficar no gratuito e barrar abuso). O app
 * em uso normal fica muito abaixo: o acesso do Google é renovado uma vez por hora, e o recado do
 * login é lido a cada 2 a 5 segundos só durante um login. Sem o limite ligado, deixa passar.
 */
async function dentroDoLimite(limite: Limite | undefined, req: Request, rota: string) {
  if (!limite) return true;
  const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip';
  try {
    return (await limite.limit({ key: `${rota}:${ip}` })).success;
  } catch {
    return true; // O limite fora do ar não derruba o login.
  }
}

const devagar = () =>
  new Response(
    JSON.stringify({
      error: 'muitos_pedidos',
      error_description: 'Muitos pedidos seguidos. Espere um minuto e tente de novo.',
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Retry-After': '60',
        'X-Content-Type-Options': 'nosniff',
      },
    },
  );

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) {
      const token = url.pathname === '/api/google/token' || url.pathname === '/api/microsoft/token';
      const ok = await dentroDoLimite(
        token ? env.LIMITE_TOKEN : env.LIMITE_API,
        req,
        token ? 'token' : 'api',
      );
      if (!ok) return devagar();
    }
    if (url.pathname === '/api/google/estado')
      return json({ pronto: Boolean(env.GOOGLE_CLIENT_SECRET) });
    if (url.pathname === '/api/google/token' && req.method === 'POST') return token(req, env, url);
    if (url.pathname === '/api/microsoft/estado')
      return json({ pronto: ponteMicrosoftLigada(env) });
    if (url.pathname === '/api/microsoft/token' && req.method === 'POST')
      return tokenMicrosoft(req, env, url);
    if (url.pathname === '/api/recado' && (req.method === 'GET' || req.method === 'POST'))
      return recado(req, env, url);
    if (url.pathname === '/api/recado/abrir' && req.method === 'POST') return recado(req, env, url);
    // Licença, Mercado Pago, código do autenticador e administração (13/11).
    if (url.pathname.startsWith('/api/')) {
      const r = await rotasLicenca(req, env, url, doSite(req, url));
      if (r) return r;
    }
    return env.ASSETS.fetch(req);
  },
};
