// Worker da agenda pública (ADR 0028), separado do app: outra origem, então uma falha nesta página
// não alcança o banco cifrado do app (OPFS), o service worker nem o localStorage da psicóloga.
//
// Rotas (a ficha e a reserva vêm nas fases seguintes):
// - GET    /<apelido> e /<apelido>/<link>  a página pública (fase 4), já com a grade
// - /_/agenda.css, /_/agenda.js, /robots.txt  arquivos estáticos (publico/), servidos sem o Worker
// - GET    /api/agendas/<apelido>/existe   o apelido está livre? (o app pergunta antes de criar)
// - POST   /api/agendas/<apelido>          cria a agenda com as chaves públicas (assinado)
// - PUT    /api/agendas/<apelido>          publica perfil, links, regras e a máscara (assinado)
// - DELETE /api/agendas/<apelido>          apaga a agenda do servidor (assinado)
// - GET    /api/agendas/<apelido>/ver?link= o que o visitante vê (sem WhatsApp, sem modelo)
// - POST   /api/agendas/<apelido>/pedido    a ficha selada (fase 5)
// - POST   /api/agendas/<apelido>/buscar    o app busca fichas e reservas (assinado)
// - GET    /_/entrar?agenda=&provedor=&link=  login do paciente (fase 7): vai ao Google/Microsoft
// - GET    /_/volta                          volta do login: sessão de 30 min em cookie HttpOnly
// - GET    /api/agendas/<apelido>/eu        a conta logada: liberada? reservas dela
// - POST   /api/agendas/<apelido>/reservar  trava o horário (só conta liberada; reserva selada)
// - POST   /api/agendas/<apelido>/cancelar  cancela dentro do prazo (pedido selado)
// - POST   /api/agendas/<apelido>/sair      apaga a sessão
// Área do paciente (ADR 0029):
// - GET    /paciente                         a página (a interface vem em /_/paciente.js)
// - GET    /_/paciente/entrar?provedor=&adicionar=  login com a pasta do Psixia no Drive/OneDrive
// - GET    /_/paciente/volta                 volta do login: a página já com o acesso do Drive
// - POST   /api/paciente/caixa               o que espera o paciente nas agendas da lista dele
// - POST   /api/paciente/enviar              respostas e a chave dele para a caixa de uma agenda
// - POST   /api/paciente/sair                apaga a sessão da área
//
// Nunca registra corpo de pedido, cabeçalho de assinatura nem nada da ficha nos logs.

import {
  apelidoValido,
  type Banco,
  ErroAgenda,
  executar,
  LIMITE_CORPO,
  LIMITE_ENVELOPE,
  LIMITE_PACOTE,
  linkLigado,
  type PaginaCompleta,
  type PedidoAssinado,
  preparar,
  soFuturo,
} from './agendas';
import {
  COOKIE_LOGIN,
  type ConfigLogin,
  cookieSessao,
  ErroLogin,
  inicioDoLogin,
  lerCookies,
  novaSessao,
  type Provedor,
  provedoresLigados,
  sessaoDaAgenda,
  voltaDoLogin,
} from './login';
import {
  apagarSessaoPaciente,
  COOKIE_IDA_PACIENTE,
  CSP_PACIENTE,
  codigosDaSessao,
  inicioDoLoginPaciente,
  MAX_AGENDAS_POR_CHAMADA,
  novaSessaoPaciente,
  paginaPaciente,
  voltaDoLoginPaciente,
} from './paciente';
import {
  cspDaPagina,
  estiloDaCor,
  paginaDaAgenda,
  paginaFechada,
  paginaMuitaProcura,
  resumoCsp,
} from './pagina';

type SqlDO = {
  exec(sql: string, ...p: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
};
type EstadoDO = { storage: { sql: SqlDO } };
type Limite = { limit(o: { key: string }): Promise<{ success: boolean }> };
type Namespace = {
  idFromName(nome: string): unknown;
  get(id: unknown): { fetch: (r: Request) => Promise<Response> };
};

export type EnvAgenda = {
  AGENDAS: Namespace;
  /** Origens do app que podem publicar (separadas por vírgula). */
  APP_ORIGENS?: string;
  /** Criar, publicar e apagar: poucos por minuto por endereço. */
  LIMITE_APP?: Limite;
  /** Visitas e consultas públicas por endereço. */
  LIMITE_VISITA?: Limite;
  /** Fichas de pedido por endereço (ADR 0028: 5 por minuto). */
  LIMITE_FICHA?: Limite;
  /** Turnstile (grátis): a chave do site vai na página; o segredo só aqui. Sem eles, não confere. */
  TURNSTILE_CHAVE?: string;
  TURNSTILE_SEGREDO?: string;
  /** Login do paciente (fase 7). Sem o segredo e os apps, o botão de entrar não aparece. */
  SERVIDOR_SEGREDO?: string;
  LOGIN_GOOGLE_ID?: string;
  LOGIN_GOOGLE_SEGREDO?: string;
  LOGIN_MS_ID?: string;
  LOGIN_MS_SEGREDO?: string;
  /** Só nos testes: o fetch que fala com o Google e a Microsoft. */
  BUSCAR_LOGIN?: typeof fetch;
};

function configLogin(env: EnvAgenda): ConfigLogin {
  const app = (id?: string, segredo?: string) => (id && segredo ? { id, segredo } : undefined);
  return {
    segredo: env.SERVIDOR_SEGREDO ?? '',
    google: app(env.LOGIN_GOOGLE_ID, env.LOGIN_GOOGLE_SEGREDO),
    microsoft: app(env.LOGIN_MS_ID, env.LOGIN_MS_SEGREDO),
  };
}

const json = (dados: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(dados), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });

/** Um Durable Object por agenda, com o nome do apelido. */
export class AgendaDO {
  private readonly banco: Banco;
  private pronto = false;
  constructor(estado: EstadoDO) {
    this.banco = { exec: (q, ...p) => estado.storage.sql.exec(q, ...p).toArray() };
  }

  async fetch(req: Request): Promise<Response> {
    if (!this.pronto) {
      preparar(this.banco);
      this.pronto = true;
    }
    const { acao, ...d } = (await req.json()) as { acao: string } & Record<string, unknown>;
    try {
      return json(await executar(this.banco, acao, d));
    } catch (e) {
      if (e instanceof ErroAgenda) return json({ erro: e.codigo, mensagem: e.message }, e.status);
      console.log(JSON.stringify({ agenda: acao, falha: e instanceof Error ? e.name : 'erro' }));
      return json({ erro: 'falha', mensagem: 'Falha no servidor da agenda.' }, 500);
    }
  }
}

function cors(req: Request, env: EnvAgenda): Record<string, string> | null {
  const origem = req.headers.get('Origin');
  if (!origem) return {};
  // A própria página da agenda (o pedido de horário sai dela) não precisa de CORS.
  if (origem === new URL(req.url).origin) return {};
  const permitidas = (env.APP_ORIGENS ?? '').split(',').map((x) => x.trim());
  if (!permitidas.includes(origem)) return null;
  return {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
    'Access-Control-Allow-Headers': 'Content-Type, X-Psixia-Ts, X-Psixia-Assinatura',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const ip = (req: Request) => req.headers.get('CF-Connecting-IP') ?? 'sem-ip';

async function chamar(env: EnvAgenda, apelido: string, corpo: Record<string, unknown>) {
  const ob = env.AGENDAS.get(env.AGENDAS.idFromName(apelido));
  return ob.fetch(new Request('https://agenda/', { method: 'POST', body: JSON.stringify(corpo) }));
}

export async function rotear(req: Request, env: EnvAgenda): Promise<Response> {
  const url = new URL(req.url);
  const m =
    /^\/api\/agendas\/([^/]+)(\/existe|\/ver|\/pedido|\/buscar|\/eu|\/reservar|\/cancelar|\/sair)?$/.exec(
      url.pathname,
    );
  if (!m) return json({ erro: 'nao_encontrado' }, 404);
  const apelido = decodeURIComponent(m[1] as string);
  const sub = m[2] ?? '';
  const cabecalhos = cors(req, env);
  if (cabecalhos === null) return json({ erro: 'origem' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhos });
  const responder = async (r: Response) => {
    const h = new Headers(r.headers);
    for (const [k, v] of Object.entries(cabecalhos)) h.set(k, v);
    return new Response(r.body, { status: r.status, headers: h });
  };

  if (sub === '/eu' || sub === '/reservar' || sub === '/cancelar' || sub === '/sair')
    return responder(await daConta(req, env, apelido, sub));

  if (req.method === 'GET') {
    if (env.LIMITE_VISITA && !(await env.LIMITE_VISITA.limit({ key: ip(req) })).success)
      return responder(
        json({ erro: 'limite', mensagem: 'Muitos pedidos. Espere um minuto.' }, 429),
      );
    if (sub === '/existe') {
      if (!apelidoValido(apelido)) return responder(json({ existe: true, reservado: true }));
      return responder(await chamar(env, apelido, { acao: 'existe' }));
    }
    if (sub === '/ver') {
      if (!apelidoValido(apelido)) return responder(json({ desligado: true }));
      return responder(
        await chamar(env, apelido, { acao: 'ver', link: url.searchParams.get('link') ?? '' }),
      );
    }
    return responder(json({ erro: 'nao_encontrado' }, 404));
  }

  if (sub === '/pedido') {
    if (req.method !== 'POST' || !apelidoValido(apelido))
      return responder(json({ erro: 'metodo' }, 405));
    return responder(await receberFicha(req, env, apelido));
  }

  const acao = (
    sub === '/buscar' ? { POST: 'buscar' } : { POST: 'criar', PUT: 'publicar', DELETE: 'excluir' }
  )[req.method as 'POST'] as PedidoAssinado['acao'] | undefined;
  if (!acao || (sub && sub !== '/buscar')) return responder(json({ erro: 'metodo' }, 405));
  if (!apelidoValido(apelido))
    return responder(json({ erro: 'apelido', mensagem: 'Endereço inválido ou reservado.' }, 400));
  if (env.LIMITE_APP && !(await env.LIMITE_APP.limit({ key: ip(req) })).success)
    return responder(json({ erro: 'limite', mensagem: 'Muitos pedidos. Espere um minuto.' }, 429));
  const corpo = await req.text();
  if (corpo.length > LIMITE_CORPO)
    return responder(json({ erro: 'grande', mensagem: 'Publicação grande demais.' }, 413));
  const pedido: PedidoAssinado = {
    acao,
    apelido,
    ts: Number(req.headers.get('X-Psixia-Ts')),
    corpo,
    assinatura: req.headers.get('X-Psixia-Assinatura') ?? '',
  };
  return responder(await chamar(env, apelido, { ...pedido }));
}

// ─── Pedido de horário (fase 5) ─────────────────────────────────────────────────────────────

/** Confere o Turnstile (só quando a chave está configurada; nos testes fica sem). */
async function turnstileConfere(env: EnvAgenda, token: unknown, req: Request): Promise<boolean> {
  if (!env.TURNSTILE_SEGREDO) return true;
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const corpo = new FormData();
  corpo.append('secret', env.TURNSTILE_SEGREDO);
  corpo.append('response', token);
  corpo.append('remoteip', ip(req));
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: corpo,
  });
  return r.ok && ((await r.json()) as { success?: boolean }).success === true;
}

async function receberFicha(req: Request, env: EnvAgenda, apelido: string): Promise<Response> {
  if (env.LIMITE_FICHA && !(await env.LIMITE_FICHA.limit({ key: ip(req) })).success)
    return json({ erro: 'limite', mensagem: 'Muitos pedidos. Espere um minuto.' }, 429);
  const texto = await req.text();
  if (texto.length > LIMITE_PACOTE + 4096)
    return json({ erro: 'grande', mensagem: 'Ficha grande demais.' }, 413);
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return json({ erro: 'invalido', mensagem: 'Pedido inválido.' }, 400);
  }
  // Campo-isca: gente não vê nem preenche; robô preenche.
  if (d.isca) return json({ erro: 'invalido', mensagem: 'Pedido inválido.' }, 400);
  if (!(await turnstileConfere(env, d.turnstile, req)))
    return json(
      { erro: 'robo', mensagem: 'Não deu para confirmar que é uma pessoa. Tente de novo.' },
      403,
    );
  // Quem entrou com a conta: o pedido leva o código dela (do cookie), para a psicóloga ligar a conta
  // ao paciente quando confirmar.
  const codigo = await sessaoDaAgenda(env.SERVIDOR_SEGREDO, req.headers.get('Cookie'), apelido);
  return chamar(env, apelido, {
    acao: 'pedir',
    link: typeof d.link === 'string' ? d.link : '',
    envio: d.envio,
    pacote: d.pacote,
    ...(codigo ? { codigo } : {}),
  });
}

// ─── A conta do paciente (fase 7) ───────────────────────────────────────────────────────────

/** Só a própria página (mesma origem) fala com a sessão do paciente. */
async function daConta(
  req: Request,
  env: EnvAgenda,
  apelido: string,
  sub: string,
): Promise<Response> {
  const url = new URL(req.url);
  const origem = req.headers.get('Origin');
  if (req.method === 'POST' && origem !== url.origin) return json({ erro: 'origem' }, 403);
  if ((sub === '/eu') !== (req.method === 'GET')) return json({ erro: 'metodo' }, 405);
  if (!apelidoValido(apelido)) return json({ erro: 'nao_encontrado' }, 404);
  if (sub === '/sair')
    return json({ ok: true }, 200, {
      'Set-Cookie': `${cookieSessao(apelido)}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
    });
  const limite = sub === '/eu' ? env.LIMITE_VISITA : env.LIMITE_FICHA;
  if (limite && !(await limite.limit({ key: ip(req) })).success)
    return json({ erro: 'limite', mensagem: 'Muitos pedidos. Espere um minuto.' }, 429);
  const codigo = await sessaoDaAgenda(env.SERVIDOR_SEGREDO, req.headers.get('Cookie'), apelido);
  if (!codigo) return json({ erro: 'sem_login', mensagem: 'Entre de novo com a sua conta.' }, 401);
  if (sub === '/eu') return chamar(env, apelido, { acao: 'eu', codigo });
  const texto = await req.text();
  if (texto.length > LIMITE_PACOTE + 1024)
    return json({ erro: 'grande', mensagem: 'Pedido grande demais.' }, 413);
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return json({ erro: 'invalido', mensagem: 'Pedido inválido.' }, 400);
  }
  const r = await chamar(env, apelido, {
    acao: sub === '/reservar' ? 'reservar' : 'cancelar',
    codigo,
    ...(sub === '/reservar'
      ? { data: d.data, min: d.min, envio: d.envio, pacote: d.pacote }
      : { id: d.id, pacote: d.pacote }),
  });
  // A grade guardada na memória deste Worker muda na hora (as outras cópias, no máximo em 10 min;
  // o Durable Object é quem decide se o horário está livre).
  if (r.ok) memoria.delete(apelido);
  return r;
}

const PROVEDOR = /^(google|microsoft)$/;

/** /_/entrar e /_/volta: o login do paciente. */
export async function login(req: Request, env: EnvAgenda, agora: number): Promise<Response> {
  const url = new URL(req.url);
  const cfg = configLogin(env);
  const ligados = provedoresLigados(cfg);
  const voltar = (destino: string, extra: Record<string, string> = {}) =>
    new Response(null, {
      status: 302,
      headers: {
        Location: destino,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        ...extra,
      },
    });
  if (env.LIMITE_VISITA && !(await env.LIMITE_VISITA.limit({ key: ip(req) })).success)
    return new Response('Muitos pedidos. Espere um minuto.', { status: 429 });
  if (url.pathname === '/_/entrar') {
    const apelido = url.searchParams.get('agenda') ?? '';
    const provedor = url.searchParams.get('provedor') ?? '';
    const link = url.searchParams.get('link') ?? '';
    if (
      !apelidoValido(apelido) ||
      !PROVEDOR.test(provedor) ||
      !ligados.includes(provedor as Provedor) ||
      (link && !/^[a-z0-9]{6,12}$/.test(link))
    )
      return voltar('/');
    const { url: destino, cookie } = await inicioDoLogin(
      cfg,
      provedor as Provedor,
      apelido,
      link,
      url.origin,
      agora,
    );
    return voltar(destino, { 'Set-Cookie': cookie });
  }
  // /_/volta
  const apagarIda = `${COOKIE_LOGIN}=; Path=/_/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
  try {
    const v = await voltaDoLogin(
      cfg,
      url.searchParams,
      lerCookies(req.headers.get('Cookie'))[COOKIE_LOGIN],
      url.origin,
      agora,
      env.BUSCAR_LOGIN ?? fetch,
    );
    const pagina = `/${v.apelido}${v.link && v.link !== 'principal' ? `/${v.link}` : ''}`;
    // Nome e e-mail só no fragmento (não vai a servidor nenhum), para preencher a ficha.
    const entrou = btoa(
      String.fromCharCode(...new TextEncoder().encode(JSON.stringify({ n: v.nome, e: v.email }))),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const h = new Headers({
      Location: `${pagina}#entrou=${entrou}`,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    h.append('Set-Cookie', apagarIda);
    h.append('Set-Cookie', await novaSessao(cfg.segredo, v.apelido, v.codigo, agora));
    return new Response(null, { status: 302, headers: h });
  } catch (e) {
    if (!(e instanceof ErroLogin)) console.log(JSON.stringify({ login: 'falha' }));
    return voltar('/_/login-falhou.html', { 'Set-Cookie': apagarIda });
  }
}

// ─── Área do paciente (ADR 0029) ────────────────────────────────────────────────────────────

const cabecalhosPaciente = (extra: Record<string, string> = {}) => ({
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': CSP_PACIENTE,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  ...extra,
});

/** /paciente, /_/paciente/entrar e /_/paciente/volta. */
export async function areaPaciente(req: Request, env: EnvAgenda, agora: number): Promise<Response> {
  const url = new URL(req.url);
  const cfg = configLogin(env);
  const provedores = provedoresLigados(cfg);
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return new Response('Método não permitido.', { status: 405 });
  if (env.LIMITE_VISITA && !(await env.LIMITE_VISITA.limit({ key: ip(req) })).success)
    return new Response('Muitos pedidos. Espere um minuto.', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' },
    });
  const voltar = (destino: string, extra: Record<string, string> = {}) =>
    new Response(null, {
      status: 302,
      headers: {
        Location: destino,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        ...extra,
      },
    });
  if (url.pathname === '/paciente' || url.pathname === '/paciente/')
    return new Response(req.method === 'HEAD' ? null : paginaPaciente({ provedores }), {
      headers: cabecalhosPaciente(),
    });
  if (url.pathname === '/_/paciente/entrar') {
    const provedor = url.searchParams.get('provedor') ?? '';
    if (!PROVEDOR.test(provedor) || !provedores.includes(provedor as Provedor))
      return voltar('/paciente');
    const adicionar = url.searchParams.get('adicionar') ?? '';
    const { url: destino, cookie } = await inicioDoLoginPaciente(
      cfg,
      provedor as Provedor,
      url.origin,
      apelidoValido(adicionar) ? adicionar : '',
      agora,
    );
    return voltar(destino, { 'Set-Cookie': cookie });
  }
  // /_/paciente/volta
  const apagarIda = `${COOKIE_IDA_PACIENTE}=; Path=/_/paciente/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
  try {
    const v = await voltaDoLoginPaciente(
      cfg,
      url.searchParams,
      lerCookies(req.headers.get('Cookie'))[COOKIE_IDA_PACIENTE],
      url.origin,
      agora,
      env.BUSCAR_LOGIN ?? fetch,
    );
    const h = new Headers(cabecalhosPaciente());
    h.append('Set-Cookie', apagarIda);
    h.append('Set-Cookie', await novaSessaoPaciente(cfg.segredo, v, agora));
    // O acesso do Drive vai só dentro da página (nunca no endereço); a página troca o endereço por
    // /paciente logo ao abrir, para um recarregar não usar o código de novo.
    return new Response(
      paginaPaciente({
        provedores,
        entrou: {
          provedor: v.provedor,
          nome: v.nome,
          email: v.email,
          acesso: v.acesso,
          expiraEm: v.expiraEm,
          semDrive: v.semDrive,
          adicionar: v.adicionar,
        },
      }),
      { headers: h },
    );
  } catch (e) {
    if (!(e instanceof ErroLogin)) console.log(JSON.stringify({ loginPaciente: 'falha' }));
    return voltar('/paciente?erro=login', { 'Set-Cookie': apagarIda });
  }
}

const APELIDO_NA_LISTA = /^[a-z0-9-]{3,40}$/;

/** /api/paciente/*: só a própria página (mesma origem), com a sessão da área. */
export async function apiPaciente(req: Request, env: EnvAgenda, agora: number): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== 'POST') return json({ erro: 'metodo' }, 405);
  if (req.headers.get('Origin') !== url.origin) return json({ erro: 'origem' }, 403);
  if (url.pathname === '/api/paciente/sair')
    return json({ ok: true }, 200, { 'Set-Cookie': apagarSessaoPaciente() });
  const enviar = url.pathname === '/api/paciente/enviar';
  if (!enviar && url.pathname !== '/api/paciente/caixa')
    return json({ erro: 'nao_encontrado' }, 404);
  const limite = enviar ? env.LIMITE_FICHA : env.LIMITE_VISITA;
  if (limite && !(await limite.limit({ key: ip(req) })).success)
    return json({ erro: 'limite', mensagem: 'Muitos pedidos. Espere um minuto.' }, 429);
  const texto = await req.text();
  if (texto.length > (enviar ? 5 * LIMITE_ENVELOPE + 8192 : 4096))
    return json({ erro: 'grande', mensagem: 'Pedido grande demais.' }, 413);
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(texto) as Record<string, unknown>;
  } catch {
    return json({ erro: 'invalido', mensagem: 'Pedido inválido.' }, 400);
  }
  const pedidas = enviar ? [d.agenda] : Array.isArray(d.agendas) ? d.agendas : [];
  const apelidos = [
    ...new Set(
      pedidas.filter(
        (a): a is string => typeof a === 'string' && APELIDO_NA_LISTA.test(a) && apelidoValido(a),
      ),
    ),
  ];
  if (apelidos.length > MAX_AGENDAS_POR_CHAMADA)
    return json({ erro: 'grande', mensagem: 'Muitas agendas de uma vez.' }, 413);
  const codigos = await codigosDaSessao(
    env.SERVIDOR_SEGREDO,
    req.headers.get('Cookie'),
    apelidos,
    agora,
  );
  if (!codigos) return json({ erro: 'sem_login', mensagem: 'Entre de novo com a sua conta.' }, 401);
  if (enviar) {
    const apelido = apelidos[0];
    const codigo = apelido ? codigos.get(apelido) : undefined;
    if (!apelido || !codigo) return json({ erro: 'invalido', mensagem: 'Agenda inválida.' }, 400);
    return chamar(env, apelido, {
      acao: 'depositarPaciente',
      codigo,
      apagar: d.apagar,
      envelopes: d.envelopes,
    });
  }
  const agendas: Record<string, unknown> = {};
  await Promise.all(
    apelidos.map(async (a) => {
      const r = await chamar(env, a, { acao: 'caixaPaciente', codigo: codigos.get(a) });
      agendas[a] = r.ok ? await r.json() : { erro: true };
    }),
  );
  return json({ agendas });
}

// ─── A página pública ───────────────────────────────────────────────────────────────────────

/** Teto por agenda (ADR 0028): uma psicóloga muito procurada não derruba as outras. */
export const TETO_VISITAS_DIA = 300;
/** Manda as visitas contadas na memória a cada tantas (e na hora cheia). */
const VISITAS_POR_REMESSA = 50;
const GUARDAR_NO_MAXIMO_MS = 10 * 60_000;

type Guardada = {
  dados: (PaginaCompleta | { desligado: true }) & { visitasHoje: number };
  ate: number;
  pendentes: number;
};
/**
 * A resposta do Durable Object guardada na memória deste Worker até a hora cheia (a máscara só muda
 * nela) ou 10 min (link desligado sai do ar logo). Só a 1ª visita de cada hora acorda o objeto.
 */
const memoria = new Map<string, Guardada>();
export const esquecerMemoria = () => memoria.clear();

const PAGINA = /^\/([a-z0-9-]{3,40})(?:\/([a-z0-9]{6,12}))?\/?$/;

function html(corpo: string, status: number, csp: string): Response {
  return new Response(corpo, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // O navegador e os robôs de prévia podem guardar por pouco tempo; a grade muda na hora cheia.
      'Cache-Control': status === 200 ? 'public, max-age=60' : 'no-store',
      'Content-Security-Policy': csp,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      // Sem X-Frame-Options: quem libera a incorporação é o `frame-ancestors` da CSP.
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    },
  });
}

export async function pagina(req: Request, env: EnvAgenda, agora = Date.now()): Promise<Response> {
  const url = new URL(req.url);
  const m = PAGINA.exec(url.pathname);
  const endereco = `${url.origin}${url.pathname.replace(/\/$/, '')}`;
  const fechada = async (status: number) =>
    html(paginaFechada(endereco), status, cspDaPagina(await resumoCsp(estiloDaCor(null))));
  if (req.method !== 'GET' && req.method !== 'HEAD') return fechada(405);
  if (!m || !apelidoValido(m[1] as string)) return fechada(404);
  if (env.LIMITE_VISITA && !(await env.LIMITE_VISITA.limit({ key: ip(req) })).success)
    return new Response('Muitos pedidos. Espere um minuto.', {
      status: 429,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '60' },
    });
  const apelido = m[1] as string;
  const linkId = m[2] ?? '';

  let g = memoria.get(apelido);
  if (g && agora < g.ate && g.pendentes < VISITAS_POR_REMESSA) g.pendentes++;
  else {
    const r = await chamar(env, apelido, { acao: 'pagina', visitas: (g?.pendentes ?? 0) + 1 });
    if (!r.ok) return fechada(503);
    const dados = (await r.json()) as Guardada['dados'];
    const ate = Math.min(
      'validaAte' in dados ? dados.validaAte : agora + GUARDAR_NO_MAXIMO_MS,
      agora + GUARDAR_NO_MAXIMO_MS,
    );
    g = { dados, ate, pendentes: 0 };
    if (memoria.size > 500) memoria.delete(memoria.keys().next().value as string);
    memoria.set(apelido, g);
  }
  const d = g.dados;
  if ('desligado' in d || !linkLigado(d.links, linkId)) return fechada(404);
  if (d.visitasHoje + g.pendentes > TETO_VISITAS_DIA)
    return html(
      paginaMuitaProcura(endereco, d.perfil),
      429,
      cspDaPagina(await resumoCsp(estiloDaCor(d.perfil.cor))),
    );
  const vista = { ...d, mascara: soFuturo(d.mascara, agora) };
  const corpo = paginaDaAgenda(
    vista,
    endereco,
    linkId || 'principal',
    env.TURNSTILE_CHAVE,
    provedoresLigados(configLogin(env)),
  );
  const resposta = html(
    corpo,
    200,
    cspDaPagina(await resumoCsp(estiloDaCor(d.perfil.cor)), !!env.TURNSTILE_CHAVE),
  );
  return req.method === 'HEAD' ? new Response(null, resposta) : resposta;
}

export default {
  async fetch(req: Request, env: EnvAgenda): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/paciente/')) return apiPaciente(req, env, Date.now());
    if (url.pathname.startsWith('/api/')) return rotear(req, env);
    if (
      url.pathname === '/paciente' ||
      url.pathname === '/paciente/' ||
      url.pathname === '/_/paciente/entrar' ||
      url.pathname === '/_/paciente/volta'
    )
      return areaPaciente(req, env, Date.now());
    if (url.pathname === '/_/entrar' || url.pathname === '/_/volta')
      return login(req, env, Date.now());
    return pagina(req, env);
  },
};
