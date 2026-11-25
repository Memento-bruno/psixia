// As rotas da licença, do Mercado Pago, do código do autenticador e da administração (13/11).
// O Worker confere quem é a pessoa (pela própria conta Google ou Microsoft dela) e fala com o
// Mercado Pago; o que é guardado fica no Durable Object `Licencas` (um só, SQLite).
//
// - POST /api/licenca                 a licença assinada desta conta (começa o teste no 1º acesso)
// - POST /api/licenca/comprar         cria a cobrança no Mercado Pago e devolve o endereço de pagar
// - POST /api/pagamento/aviso         aviso do Mercado Pago (webhook); o pagamento é sempre relido
//                                     na API deles, então um aviso falso não libera nada
// - POST /api/2fa/{iniciar,confirmar,conferir,desligar}   código do autenticador da psicóloga
// - /api/admin/<ADMIN_CAMINHO>/...    página de administração (endereço secreto, senha + código)

import { svgQr } from '../apps/web/src/app/qr';
import { ADMIN_CSS, ADMIN_HTML, ADMIN_JS } from './admin';
import { guardarAnexo, infoAnexo, lerAnexo, MAX_VIDEO } from './anexos';
import {
  apagarFeedback,
  listarFeedbacks,
  marcarFeedback,
  prepararFeedbacks,
  registrarFeedback,
} from './feedbacks';
import {
  aplicarPagamento,
  assinarLicenca,
  type Banco,
  comprasEsperando,
  conferirDoisFatores,
  confirmarDoisFatores,
  criarCompra,
  definirCortesia,
  definirDiasTeste,
  desligarDoisFatores,
  ErroLicenca,
  entrarAdmin,
  iniciarDoisFatores,
  listarCompras,
  listarUsuarios,
  normalizarEmail,
  type Pagamento,
  PLANOS,
  preparar,
  registrarAcesso,
  resumo,
  SEM_PRAZO,
  SESSAO_ADMIN_MS,
  type SegredosLicenca,
  type Situacao,
  sessaoAdminValida,
  situacao,
} from './licencas';
import { type EnvUso, montarPainel, somarUso } from './uso';

type SqlDO = {
  exec(sql: string, ...p: (string | number | null)[]): { toArray(): Record<string, unknown>[] };
};
type EstadoLicencas = { storage: { sql: SqlDO } };

export type EnvLicenca = SegredosLicenca &
  EnvUso & {
    LICENCAS?: {
      idFromName(nome: string): unknown;
      get(id: unknown): { fetch: (r: Request) => Promise<Response> };
    };
    MP_ACCESS_TOKEN?: string;
    MP_WEBHOOK_SECRET?: string;
    /** "1": manda para a página de pagamento de teste do Mercado Pago (sandbox). */
    MP_TESTE?: string;
    ADMIN_CAMINHO?: string;
    /** Limite de envios por minuto da página de suporte (wrangler.jsonc). */
    LIMITE_SUPORTE?: { limit(o: { key: string }): Promise<{ success: boolean }> };
  };

export const respostaJson = (corpo: unknown, status = 200, extra: HeadersInit = {}) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  });

/** O Durable Object das licenças: recebe {acao, ...dados} e responde JSON. */
export class Licencas {
  private readonly banco: Banco;
  private pronto = false;
  constructor(
    estado: EstadoLicencas,
    private readonly env: EnvLicenca,
  ) {
    this.banco = {
      exec: (q, ...p) => estado.storage.sql.exec(q, ...(p as (string | number | null)[])).toArray(),
    };
  }

  async fetch(req: Request): Promise<Response> {
    if (!this.pronto) {
      preparar(this.banco);
      prepararFeedbacks(this.banco);
      this.pronto = true;
    }
    const rota = new URL(req.url).pathname;
    try {
      if (rota === '/anexo-enviar') return await this.receberAnexo(req);
      if (rota === '/anexo-baixar') return this.entregarAnexo(req);
      const { acao, ...d } = (await req.json()) as { acao: string } & Record<string, unknown>;
      return respostaJson(await executar(this.banco, this.env, acao, d));
    } catch (e) {
      if (e instanceof ErroLicenca)
        return respostaJson({ erro: e.codigo, mensagem: e.message }, e.status);
      console.log(JSON.stringify({ licencas: rota, falha: String(e) }));
      return respostaJson({ erro: 'falha', mensagem: 'Falha no servidor de licenças.' }, 500);
    }
  }

  /** Anexo de um relato: o corpo é o arquivo; o resto vai na URL. */
  private async receberAnexo(req: Request): Promise<Response> {
    const q = new URL(req.url).searchParams;
    const bytes = new Uint8Array(await req.arrayBuffer());
    const r = guardarAnexo(
      this.banco,
      Number(q.get('relato')),
      q.get('chave') ?? '',
      q.get('nome') ?? '',
      q.get('tipo') ?? '',
      bytes,
    );
    return respostaJson({ ok: true, id: r.id });
  }

  /** Bytes de um anexo (ou de um trecho, para o vídeo andar), só para a administração. */
  private entregarAnexo(req: Request): Response {
    const q = new URL(req.url).searchParams;
    const id = Number(q.get('id'));
    const info = infoAnexo(this.banco, id);
    if (!info) return respostaJson({ erro: 'anexo' }, 404);
    const de = Math.max(0, Number(q.get('de') ?? 0));
    const ate = Math.min(info.tamanho - 1, Number(q.get('ate') ?? info.tamanho - 1));
    if (!(de <= ate)) return respostaJson({ erro: 'faixa' }, 416);
    return new Response(lerAnexo(this.banco, id, de, ate) as BodyInit, {
      headers: {
        'Content-Type': info.mime,
        'X-Tamanho': String(info.tamanho),
        'X-Nome': encodeURIComponent(info.nome),
      },
    });
  }
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');

/** Cada ação do Durable Object. Exportada para os testes rodarem com um SQLite do Node. */
export async function executar(
  b: Banco,
  env: EnvLicenca,
  acao: string,
  d: Record<string, unknown>,
  agora = Date.now(),
): Promise<unknown> {
  const email = s(d.email);
  const segredo = env.SERVIDOR_SEGREDO ?? '';
  const precisaSegredo = () => {
    if (!segredo) throw new ErroLicenca('sem_segredo', 'Servidor sem configurar.', 503);
  };
  switch (acao) {
    case 'acesso':
      return {
        situacao: registrarAcesso(b, email, s(d.provedor), agora),
        esperando: comprasEsperando(b, email, agora),
      };
    case 'situacao':
      return { situacao: situacao(b, email) };
    case 'compra':
      return criarCompra(b, email, Number(d.anos), agora);
    case 'pagamento':
      return { resultado: aplicarPagamento(b, d.pagamento as Pagamento, agora) };
    case '2fa-iniciar':
      precisaSegredo();
      return iniciarDoisFatores(b, segredo, email);
    case '2fa-confirmar':
      precisaSegredo();
      return confirmarDoisFatores(b, segredo, email, s(d.codigo), agora);
    case '2fa-conferir':
      precisaSegredo();
      return conferirDoisFatores(b, segredo, email, s(d.codigo), agora);
    case '2fa-desligar': {
      precisaSegredo();
      const r = await conferirDoisFatores(b, segredo, email, s(d.codigo), agora);
      if (!r.ok) throw new ErroLicenca('codigo_errado', 'Código errado.');
      if (r.ligado) desligarDoisFatores(b, email, 'pela própria conta', agora);
      return { ok: true };
    }
    case 'admin-entrar':
      return entrarAdmin(b, env, s(d.senha), s(d.codigo), agora);
    case 'admin-dados':
      return {
        resumo: resumo(b, agora),
        usuarios: listarUsuarios(b, s(d.busca)),
        compras: listarCompras(b),
      };
    case 'uso-somar':
      return { gravadas: somarUso(b, d.remessa, agora) };
    case 'admin-uso':
      return montarPainel(b, env, agora);
    case 'feedback-enviar':
      return registrarFeedback(b, segredo, s(d.ip), d.pedido as Record<string, unknown>, agora);
    case 'admin-feedbacks':
      return listarFeedbacks(b);
    case 'admin-feedback-lido':
      marcarFeedback(b, Number(d.id), d.lido !== false);
      return { ok: true };
    case 'admin-feedback-apagar':
      apagarFeedback(b, Number(d.id));
      return { ok: true };
    case 'admin-dias':
      definirDiasTeste(b, Number(d.dias), agora);
      return { ok: true };
    case 'admin-cortesia': {
      const e = normalizarEmail(s(d.email));
      if (!e) throw new ErroLicenca('email', 'E-mail inválido.');
      const ate = d.ate === null ? null : d.ate === 'sem_prazo' ? SEM_PRAZO : Number(d.ate);
      if (ate !== null && (!Number.isFinite(ate) || ate < agora))
        throw new ErroLicenca('data', 'Escolha uma data no futuro.');
      definirCortesia(b, e, ate, s(d.nota), agora);
      return { ok: true };
    }
    case 'admin-desligar2fa': {
      const e = normalizarEmail(s(d.email));
      if (!e) throw new ErroLicenca('email', 'E-mail inválido.');
      desligarDoisFatores(b, e, 'pela administração', agora);
      return { ok: true };
    }
    default:
      throw new ErroLicenca('acao', 'Ação desconhecida.', 404);
  }
}

// ---------------------------------------------------------------------------------------------
// Lado do Worker

async function chamarDO(env: EnvLicenca, acao: string, dados: Record<string, unknown> = {}) {
  if (!env.LICENCAS) throw new ErroLicenca('sem_licencas', 'Licenças fora do ar.', 503);
  const caixa = env.LICENCAS.get(env.LICENCAS.idFromName('licencas'));
  const r = await caixa.fetch(
    new Request('https://licencas/', { method: 'POST', body: JSON.stringify({ acao, ...dados }) }),
  );
  const j = (await r.json()) as Record<string, unknown>;
  if (!r.ok) throw new ErroLicenca(s(j.erro) || 'falha', s(j.mensagem) || 'Falha.', r.status);
  return j;
}

/**
 * Quem é a pessoa: o e-mail da conta, lido com o acesso que ela já deu ao Psixia (sem pedir
 * permissão nova). Google: a agenda principal tem o e-mail como id; sem a agenda, o "sobre" do
 * Drive. Microsoft: o dono da agenda; sem ela, o dono do OneDrive.
 */
export async function quemE(provedor: string, token: string): Promise<string | null> {
  const ler = async (url: string, campo: (j: Record<string, unknown>) => unknown) => {
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return null;
      const v = campo((await r.json()) as Record<string, unknown>);
      return typeof v === 'string' ? normalizarEmail(v) : null;
    } catch {
      return null;
    }
  };
  type J = Record<string, unknown>;
  if (provedor === 'google')
    return (
      (await ler(
        'https://www.googleapis.com/calendar/v3/calendars/primary?fields=id',
        (j) => j.id,
      )) ??
      (await ler(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)',
        (j) => (j.user as J | undefined)?.emailAddress,
      ))
    );
  if (provedor === 'microsoft')
    return (
      (await ler(
        'https://graph.microsoft.com/v1.0/me/calendar?$select=owner',
        (j) => (j.owner as J | undefined)?.address,
      )) ??
      (await ler(
        'https://graph.microsoft.com/v1.0/me/drive?$select=owner',
        (j) => ((j.owner as J | undefined)?.user as J | undefined)?.email,
      ))
    );
  return null;
}

type Pessoa = { email: string; provedor: string; corpo: Record<string, unknown> };

async function pessoa(req: Request): Promise<Pessoa | Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  let corpo: Record<string, unknown> = {};
  try {
    corpo = ((await req.json()) as Record<string, unknown>) ?? {};
  } catch {
    // corpo vazio
  }
  const provedor = s(corpo.provedor);
  if (!token || (provedor !== 'google' && provedor !== 'microsoft'))
    return respostaJson({ erro: 'pedido', mensagem: 'Entre com a conta de novo.' }, 400);
  const email = await quemE(provedor, token);
  if (!email)
    return respostaJson(
      { erro: 'conta', mensagem: 'A conta não respondeu. Entre com a conta de novo.' },
      401,
    );
  return { email, provedor, corpo };
}

const MP = 'https://api.mercadopago.com';

async function mercadoPago(env: EnvLicenca, caminho: string, init: RequestInit = {}) {
  const r = await fetch(`${MP}${caminho}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: r.ok, status: r.status, j };
}

function lerPagamento(j: Record<string, unknown>): Pagamento | null {
  if (j.id === undefined || typeof j.external_reference !== 'string') return null;
  return {
    id: String(j.id),
    status: s(j.status),
    valor: Number(j.transaction_amount),
    moeda: s(j.currency_id),
    referencia: j.external_reference,
  };
}

/** Confere no Mercado Pago as compras ainda sem resposta (o aviso pode atrasar ou se perder). */
async function conferirEsperando(env: EnvLicenca, ids: string[]): Promise<boolean> {
  if (!env.MP_ACCESS_TOKEN || !ids.length) return false;
  let mudou = false;
  for (const id of ids) {
    try {
      const r = await mercadoPago(
        env,
        `/v1/payments/search?external_reference=${encodeURIComponent(id)}&sort=date_created&criteria=desc`,
      );
      const lista = Array.isArray(r.j.results) ? (r.j.results as Record<string, unknown>[]) : [];
      for (const item of lista) {
        const p = lerPagamento(item);
        if (!p || p.referencia !== id) continue;
        const { resultado } = await chamarDO(env, 'pagamento', { pagamento: p });
        if (resultado === 'aplicada' || resultado === 'estornada') mudou = true;
        if (p.status === 'approved') break;
      }
    } catch {
      // Mercado Pago fora do ar: confere na próxima vez.
    }
  }
  return mudou;
}

async function licenca(req: Request, env: EnvLicenca): Promise<Response> {
  const p = await pessoa(req);
  if (p instanceof Response) return p;
  if (!env.LICENCA_CHAVE)
    return respostaJson({ erro: 'sem_chave', mensagem: 'Licenças fora do ar.' }, 503);
  const r = await chamarDO(env, 'acesso', { email: p.email, provedor: p.provedor });
  let sit = r.situacao as Situacao;
  if (await conferirEsperando(env, (r.esperando as string[]) ?? []))
    sit = (await chamarDO(env, 'situacao', { email: p.email })).situacao as Situacao;
  return respostaJson({
    licenca: await assinarLicenca(sit, env.LICENCA_CHAVE),
    situacao: sit,
    planos: Object.entries(PLANOS).map(([anos, valor]) => ({ anos: Number(anos), valor })),
    vendas: Boolean(env.MP_ACCESS_TOKEN),
  });
}

/**
 * O app manda a contagem das próprias chamadas ao Google e à Microsoft (monitor de uso, 15/11).
 * Sem login e sem nada que identifique a pessoa: só totais por API. Só a própria página do app
 * (mesma origem) pode mandar, e cada número é limitado no servidor.
 */
async function registrarUso(req: Request, env: EnvLicenca): Promise<Response> {
  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    return respostaJson({ erro: 'corpo' }, 400);
  }
  const r = await chamarDO(env, 'uso-somar', { remessa: corpo.remessa });
  return respostaJson({ ok: true, gravadas: r.gravadas });
}

/**
 * Relato da página de suporte (/suporte) ou do app. Aberto a qualquer pessoa, por isso: só a
 * própria página manda (origem), corpo pequeno, limite por minuto no Worker (LIMITE_SUPORTE) e
 * os limites do dia e o campo-isca em servidor/feedbacks.ts.
 */
async function enviarFeedback(req: Request, env: EnvLicenca): Promise<Response> {
  if (Number(req.headers.get('Content-Length') ?? 0) > 8000)
    return respostaJson({ erro: 'grande', mensagem: 'Texto grande demais.' }, 413);
  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    return respostaJson({ erro: 'corpo' }, 400);
  }
  const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip';
  const r = await chamarDO(env, 'feedback-enviar', { ip, pedido: corpo });
  return respostaJson({ ok: r.ok === true, id: r.id, chave: r.chave });
}

/**
 * Anexo (imagem ou vídeo) de um relato já enviado: corpo = o arquivo. O Worker só barra o
 * que é grande demais e passa adiante; a conferência de tipo e conteúdo é do Durable Object.
 */
async function enviarAnexo(req: Request, env: EnvLicenca, url: URL): Promise<Response> {
  const tamanho = Number(req.headers.get('Content-Length') ?? 0);
  if (!tamanho || tamanho > MAX_VIDEO + 1024)
    return respostaJson({ erro: 'anexo_grande', mensagem: 'Arquivo grande demais.' }, 413);
  if (!env.LICENCAS) return respostaJson({ erro: 'sem_licencas' }, 503);
  const nome = url.searchParams.get('nome') ?? '';
  const tipo = (req.headers.get('Content-Type') ?? '').slice(0, 100);
  const caixa = env.LICENCAS.get(env.LICENCAS.idFromName('licencas'));
  const q = new URLSearchParams({
    relato: url.searchParams.get('relato') ?? '',
    chave: url.searchParams.get('chave') ?? '',
    nome,
    tipo,
  });
  return caixa.fetch(
    new Request(`https://licencas/anexo-enviar?${q}`, { method: 'POST', body: req.body }),
  );
}

async function comprar(req: Request, env: EnvLicenca, url: URL): Promise<Response> {
  const p = await pessoa(req);
  if (p instanceof Response) return p;
  if (!env.MP_ACCESS_TOKEN)
    return respostaJson(
      { erro: 'sem_vendas', mensagem: 'A venda ainda não está aberta. Tente mais tarde.' },
      503,
    );
  const anos = Number(p.corpo.anos);
  if (PLANOS[anos] === undefined) return respostaJson({ erro: 'plano' }, 400);
  const c = (await chamarDO(env, 'compra', { email: p.email, anos })) as {
    id: string;
    valor: number;
  };
  const origem = url.origin;
  const r = await mercadoPago(env, '/checkout/preferences', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': c.id },
    body: JSON.stringify({
      items: [
        {
          id: `psixia-${anos}-ano${anos > 1 ? 's' : ''}`,
          title: `Psixia: licença de ${anos} ano${anos > 1 ? 's' : ''}`,
          description: 'Taxa de utilização do Psixia, paga uma vez, sem mensalidade.',
          category_id: 'services',
          quantity: 1,
          currency_id: 'BRL',
          unit_price: c.valor,
        },
      ],
      external_reference: c.id,
      notification_url: `${origem}/api/pagamento/aviso`,
      back_urls: {
        success: `${origem}/app/?pagamento=aprovado`,
        pending: `${origem}/app/?pagamento=pendente`,
        failure: `${origem}/app/?pagamento=recusado`,
      },
      auto_return: 'approved',
      statement_descriptor: 'PSIXIA',
    }),
  });
  const endereco = s(env.MP_TESTE === '1' ? r.j.sandbox_init_point : r.j.init_point);
  if (!r.ok || !endereco.startsWith('https://')) {
    console.log(JSON.stringify({ mercadoPago: 'preferencia', status: r.status }));
    return respostaJson(
      { erro: 'mercado_pago', mensagem: 'O Mercado Pago não respondeu. Tente de novo.' },
      502,
    );
  }
  return respostaJson({ endereco });
}

async function hmacHex(chave: string, texto: string): Promise<string> {
  const k = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(chave),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(texto)));
  return Array.from(h, (x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Assinatura do aviso (x-signature: "ts=…,v1=…"): HMAC-SHA256, com a assinatura secreta, de
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" (documentação do Mercado Pago).
 */
export async function avisoAssinado(
  segredo: string,
  assinatura: string | null,
  requestId: string | null,
  dataId: string,
): Promise<boolean> {
  if (!assinatura) return false;
  const partes = Object.fromEntries(
    assinatura.split(',').map((x) => x.trim().split('=') as [string, string]),
  );
  const ts = partes.ts;
  const v1 = partes.v1;
  if (!ts || !v1) return false;
  let manifesto = '';
  if (dataId) manifesto += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (requestId) manifesto += `request-id:${requestId};`;
  manifesto += `ts:${ts};`;
  const certo = await hmacHex(segredo, manifesto);
  if (certo.length !== v1.length) return false;
  let d = 0;
  for (let i = 0; i < certo.length; i++) d |= certo.charCodeAt(i) ^ v1.charCodeAt(i);
  return d === 0;
}

async function aviso(req: Request, env: EnvLicenca, url: URL): Promise<Response> {
  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    // Alguns avisos vêm só no endereço.
  }
  const dados = (corpo.data ?? {}) as Record<string, unknown>;
  const tipo = s(corpo.type) || url.searchParams.get('type') || url.searchParams.get('topic');
  const id = String(
    dados.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '',
  );
  if (tipo !== 'payment' || !/^\d{1,30}$/.test(id)) return respostaJson({ ok: true });
  if (env.MP_WEBHOOK_SECRET) {
    const ok = await avisoAssinado(
      env.MP_WEBHOOK_SECRET,
      req.headers.get('x-signature'),
      req.headers.get('x-request-id'),
      url.searchParams.get('data.id') ?? id,
    );
    if (!ok) {
      console.log(JSON.stringify({ mercadoPago: 'aviso_sem_assinatura_valida' }));
      return respostaJson({ erro: 'assinatura' }, 401);
    }
  }
  if (!env.MP_ACCESS_TOKEN) return respostaJson({ erro: 'sem_vendas' }, 503);
  const r = await mercadoPago(env, `/v1/payments/${id}`);
  const p = r.ok ? lerPagamento(r.j) : null;
  if (!p) {
    console.log(JSON.stringify({ mercadoPago: 'aviso', status: r.status }));
    // 200 mesmo assim: um pagamento que não é do Psixia (sem referência) não deve ser reenviado.
    return respostaJson({ ok: true }, r.status >= 500 ? 502 : 200);
  }
  const { resultado } = await chamarDO(env, 'pagamento', { pagamento: p });
  console.log(JSON.stringify({ mercadoPago: 'aviso', status: p.status, resultado }));
  return respostaJson({ ok: true });
}

async function doisFatores(req: Request, env: EnvLicenca, acao: string): Promise<Response> {
  const p = await pessoa(req);
  if (p instanceof Response) return p;
  const r = await chamarDO(env, `2fa-${acao}`, { email: p.email, codigo: s(p.corpo.codigo) });
  if (acao === 'iniciar') {
    const e = s(r.endereco);
    return respostaJson({ segredo: r.segredo, endereco: e, qr: svgQr(e) });
  }
  return respostaJson(r);
}

// ---------------------------------------------------------------------------------------------
// Administração

const CABECALHOS_ADMIN = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};

/** O endereço secreto: só letras, números, - e _, com 8 ou mais (senha + código protegem a página; o endereço só a esconde). */
export function caminhoAdminValido(c: string | undefined): c is string {
  return typeof c === 'string' && /^[A-Za-z0-9_-]{8,}$/.test(c);
}

function lerCookie(req: Request, nome: string): string | null {
  for (const parte of (req.headers.get('Cookie') ?? '').split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return v.join('=');
  }
  return null;
}

/**
 * Devolve null quando o endereço não é o da administração (aí o site responde como a qualquer
 * endereço que não existe: 404, sem dizer que há uma página escondida).
 */
export async function admin(req: Request, env: EnvLicenca, url: URL): Promise<Response | null> {
  const caminho = env.ADMIN_CAMINHO;
  if (!caminhoAdminValido(caminho) || !env.ADMIN_SENHA || env.ADMIN_SENHA.length < 12) return null;
  const base = `/api/admin/${caminho}`;
  if (url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return null;
  const resto = url.pathname.slice(base.length);
  const com = (corpo: BodyInit, tipo: string, extra: HeadersInit = {}) =>
    new Response(corpo, {
      headers: { 'Content-Type': tipo, ...CABECALHOS_ADMIN, ...extra },
    });
  if (req.method === 'GET' && resto === '/anexo') {
    if (!(await sessaoAdminValida(env, lerCookie(req, 'psixia_adm'))) || !env.LICENCAS)
      return respostaJson({ erro: 'sessao' }, 401, CABECALHOS_ADMIN);
    const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('Range') ?? '');
    const q = new URLSearchParams({ id: url.searchParams.get('id') ?? '' });
    const bloco = 4 * 1024 * 1024;
    if (faixa) {
      const de = Number(faixa[1] || 0);
      q.set('de', String(de));
      q.set('ate', String(faixa[2] ? Number(faixa[2]) : de + bloco - 1));
    }
    const r = await env.LICENCAS.get(env.LICENCAS.idFromName('licencas')).fetch(
      new Request(`https://licencas/anexo-baixar?${q}`),
    );
    if (!r.ok) return respostaJson({ erro: 'anexo' }, r.status, CABECALHOS_ADMIN);
    const total = Number(r.headers.get('X-Tamanho'));
    const corpo = new Uint8Array(await r.arrayBuffer());
    const de = faixa ? Number(faixa[1] || 0) : 0;
    const nome = r.headers.get('X-Nome') ?? '';
    return new Response(corpo, {
      status: faixa ? 206 : 200,
      headers: {
        ...CABECALHOS_ADMIN,
        'Content-Type': r.headers.get('Content-Type') ?? 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Content-Disposition': `inline; filename*=UTF-8''${nome}`,
        ...(faixa ? { 'Content-Range': `bytes ${de}-${de + corpo.length - 1}/${total}` } : {}),
      },
    });
  }
  if (req.method === 'GET') {
    if (resto === '') return Response.redirect(`${url.origin}${base}/`, 302);
    if (resto === '/') return com(ADMIN_HTML, 'text/html; charset=utf-8');
    if (resto === '/admin.js') return com(ADMIN_JS, 'text/javascript; charset=utf-8');
    if (resto === '/admin.css') return com(ADMIN_CSS, 'text/css; charset=utf-8');
    return null;
  }
  if (req.method !== 'POST') return null;
  // Só a própria página (mesma origem) pode mandar.
  if (req.headers.get('Origin') !== url.origin)
    return respostaJson({ erro: 'origem' }, 403, CABECALHOS_ADMIN);
  let corpo: Record<string, unknown> = {};
  try {
    corpo = (await req.json()) as Record<string, unknown>;
  } catch {
    // vazio
  }
  const cookie = `psixia_adm`;
  const atributos = `Path=${base}/; HttpOnly; Secure; SameSite=Strict`;
  try {
    if (resto === '/entrar') {
      const r = (await chamarDO(env, 'admin-entrar', {
        senha: s(corpo.senha),
        codigo: s(corpo.codigo),
      })) as {
        tipo: string;
        sessao?: string;
        endereco?: string;
        segredo?: string;
        reserva?: string[];
      };
      if (r.tipo === 'cadastrar')
        return respostaJson(
          { cadastrar: true, segredo: r.segredo, qr: svgQr(s(r.endereco)) },
          200,
          CABECALHOS_ADMIN,
        );
      return respostaJson({ ok: true, reserva: r.reserva ?? null }, 200, {
        ...CABECALHOS_ADMIN,
        'Set-Cookie': `${cookie}=${r.sessao}; Max-Age=${SESSAO_ADMIN_MS / 1000}; ${atributos}`,
      });
    }
    if (resto === '/sair')
      return respostaJson({ ok: true }, 200, {
        ...CABECALHOS_ADMIN,
        'Set-Cookie': `${cookie}=; Max-Age=0; ${atributos}`,
      });
    if (!(await sessaoAdminValida(env, lerCookie(req, cookie))))
      return respostaJson({ erro: 'sessao', mensagem: 'Entre de novo.' }, 401, CABECALHOS_ADMIN);
    const acoes: Record<string, string> = {
      '/dados': 'admin-dados',
      '/uso': 'admin-uso',
      '/feedbacks': 'admin-feedbacks',
      '/feedback-lido': 'admin-feedback-lido',
      '/feedback-apagar': 'admin-feedback-apagar',
      '/dias': 'admin-dias',
      '/cortesia': 'admin-cortesia',
      '/desligar2fa': 'admin-desligar2fa',
    };
    const acao = acoes[resto];
    if (!acao) return respostaJson({ erro: 'acao' }, 404, CABECALHOS_ADMIN);
    return respostaJson(await chamarDO(env, acao, corpo), 200, CABECALHOS_ADMIN);
  } catch (e) {
    if (e instanceof ErroLicenca)
      return respostaJson({ erro: e.codigo, mensagem: e.message }, e.status, CABECALHOS_ADMIN);
    throw e;
  }
}

/** Todas as rotas daqui; null = não é com estas rotas. */
export async function rotasLicenca(
  req: Request,
  env: EnvLicenca,
  url: URL,
  doSite: boolean,
): Promise<Response | null> {
  const caminho = url.pathname;
  try {
    if (caminho.startsWith('/api/admin/')) return await admin(req, env, url);
    if (caminho === '/api/pagamento/aviso' && req.method === 'POST')
      return await aviso(req, env, url);
    if (req.method !== 'POST') return null;
    const rotas: Record<string, () => Promise<Response>> = {
      '/api/licenca': () => licenca(req, env),
      '/api/licenca/comprar': () => comprar(req, env, url),
      '/api/uso': () => registrarUso(req, env),
      '/api/suporte': async () => {
        // Limite por minuto por endereço (grátis); fora do ar, os limites do DO seguram.
        try {
          if (env.LIMITE_SUPORTE) {
            const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip';
            if (!(await env.LIMITE_SUPORTE.limit({ key: `suporte:${ip}` })).success)
              return respostaJson(
                { erro: 'limite', mensagem: 'Muitos envios seguidos. Espere um minuto.' },
                429,
              );
          }
        } catch {
          // segue
        }
        return enviarFeedback(req, env);
      },
      '/api/suporte/anexo': async () => {
        try {
          if (env.LIMITE_SUPORTE) {
            const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip';
            if (!(await env.LIMITE_SUPORTE.limit({ key: `anexo:${ip}` })).success)
              return respostaJson(
                { erro: 'limite', mensagem: 'Muitos envios seguidos. Espere um minuto.' },
                429,
              );
          }
        } catch {
          // segue
        }
        return enviarAnexo(req, env, url);
      },
      '/api/2fa/iniciar': () => doisFatores(req, env, 'iniciar'),
      '/api/2fa/confirmar': () => doisFatores(req, env, 'confirmar'),
      '/api/2fa/conferir': () => doisFatores(req, env, 'conferir'),
      '/api/2fa/desligar': () => doisFatores(req, env, 'desligar'),
    };
    const rota = rotas[caminho];
    if (!rota) return null;
    if (!doSite) return respostaJson({ erro: 'origem' }, 403);
    return await rota();
  } catch (e) {
    if (e instanceof ErroLicenca)
      return respostaJson({ erro: e.codigo, mensagem: e.message }, e.status);
    console.log(JSON.stringify({ rota: caminho, falha: String(e) }));
    return respostaJson({ erro: 'falha', mensagem: 'Falha no servidor. Tente de novo.' }, 500);
  }
}
