// Worker da agenda pública (ADR 0028), separado do app: outra origem, então uma falha nesta página
// não alcança o banco cifrado do app (OPFS), o service worker nem o localStorage da psicóloga.
//
// Rotas (fase 3; a página pública, a ficha e a reserva vêm nas fases seguintes):
// - GET    /api/agendas/<apelido>/existe   o apelido está livre? (o app pergunta antes de criar)
// - POST   /api/agendas/<apelido>          cria a agenda com as chaves públicas (assinado)
// - PUT    /api/agendas/<apelido>          publica perfil, links, regras e a máscara (assinado)
// - DELETE /api/agendas/<apelido>          apaga a agenda do servidor (assinado)
// - GET    /api/agendas/<apelido>/ver?link= o que o visitante vê (sem WhatsApp, sem modelo)
//
// Nunca registra corpo de pedido, cabeçalho de assinatura nem nada da ficha nos logs.

import {
  apelidoValido,
  type Banco,
  ErroAgenda,
  executar,
  LIMITE_CORPO,
  type PedidoAssinado,
  preparar,
} from './agendas';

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
};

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
  const m = /^\/api\/agendas\/([^/]+)(\/existe|\/ver)?$/.exec(url.pathname);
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

  const acao = { POST: 'criar', PUT: 'publicar', DELETE: 'excluir' }[req.method] as
    | PedidoAssinado['acao']
    | undefined;
  if (!acao || sub) return responder(json({ erro: 'metodo' }, 405));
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

export default {
  async fetch(req: Request, env: EnvAgenda): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return rotear(req, env);
    return new Response('Agenda não encontrada.', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
    });
  },
};
