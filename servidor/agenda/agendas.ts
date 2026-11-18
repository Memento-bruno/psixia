// Agenda pública "máscara" (ADR 0028, pedido do Bruno em 15/11): o que o servidor guarda de cada
// agenda, num Durable Object com SQLite por agenda (o nome do objeto é o apelido, `ana-souza`).
//
// Guarda só o que qualquer visitante vê (cabeçalho público, regras públicas, a máscara livre /
// indisponível), os links (id e se está ligado; o nome do link fica no app), as chaves PÚBLICAS da
// agenda (Ed25519 para conferir quem publica, X25519 para a ficha ser selada no navegador) e o
// WhatsApp de agendamento, que só sai depois da ficha (fase 5). Nada de título, paciente, tipo,
// cor, origem, id de evento ou começo e fim reais de compromisso: esses dados nunca chegam aqui.
//
// Quem publica prova que é a dona da agenda assinando cada pedido com a chave Ed25519 da agenda,
// que nasce e fica no banco cifrado dela (sincroniza só entre os aparelhos dela). Nenhuma permissão
// do Google ou da Microsoft da psicóloga passa por aqui.
//
// A mudança da máscara só aparece na hora cheia seguinte (contra quem fica olhando a página para
// descobrir quando a agenda muda). Link desligado sai do ar na hora.

import {
  deBase64Url,
  FOLGA_RELOGIO_MS,
  fraseAssinada,
  MODELO_PADRAO,
  VARIAVEIS_MODELO,
} from '../../packages/core/src/agendaPublica';

export {
  APELIDOS_RESERVADOS,
  apelidoValido,
  fraseAssinada,
  paraBase64Url,
  resumoHex,
  sugerirApelido,
} from '../../packages/core/src/agendaPublica';

/** O banco do Durable Object (ctx.storage.sql), do jeito que os testes também conseguem imitar. */
export type Banco = {
  exec(sql: string, ...params: (string | number | null)[]): Record<string, unknown>[];
};

export class ErroAgenda extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    readonly status = 400,
  ) {
    super(mensagem);
  }
}

// ---------------------------------------------------------------------------------------------
// O que a psicóloga publica

export type EstadoHorario = 'L' | 'I';
export type MascaraPublica = {
  v: 1;
  duracao: number;
  dias: { data: string; h: [number, EstadoHorario][] }[];
};

export type PerfilPublico = {
  nome: string;
  /** "Psicóloga" ou "Psicólogo". */
  titulo: 'Psicóloga' | 'Psicólogo';
  crp: string;
  apresentacao: string | null;
  /** Cor da clínica (ADR 0014), `#rrggbb`. */
  cor: string | null;
  /** Miniatura da foto dela (JPEG pequeno em `data:`), só se ela tem foto cadastrada. */
  foto?: string;
};

/** A miniatura: só JPEG/WebP/PNG em base64, até ~60 mil caracteres (o app manda ~10 mil). */
const FOTO_OK = /^data:image\/(?:jpeg|webp|png);base64,[A-Za-z0-9+/]+={0,2}$/;

export type ModoMascara = 'livres_e_bloqueios' | 'so_livres';

/** A reserva automática de quem já é paciente (ADR 0028, decisão 6). */
export type RegrasReserva = {
  ligada: boolean;
  /** Quantas reservas futuras cada conta pode ter ao mesmo tempo (padrão 2). */
  maxFuturas: number;
  /** Até quantas horas antes o paciente cancela sozinho (padrão 24). */
  cancelarHoras: number;
};
export const RESERVA_PADRAO: RegrasReserva = { ligada: false, maxFuturas: 2, cancelarHoras: 24 };
export type LinkPublico = { id: string; ativo: boolean };

export type Publicacao = {
  perfil: PerfilPublico;
  modo: ModoMascara;
  /** Antecedência mínima e prazos que a página mostra (as regras públicas). */
  regras: {
    antecedenciaHoras: number;
    diasAFrente: number;
    pedidosPorSemana?: number;
    /** Meses de guarda do pedido que não vira atendimento (vai no texto do consentimento). */
    guardaMeses?: number;
    /** Reserva automática (fase 7): só para contas liberadas por ela. Sem isso, desligada. */
    reserva?: RegrasReserva;
  };
  /** O WhatsApp de agendamento (`55…`), entregue só depois da ficha válida. */
  whatsapp: string | null;
  /** O modelo da mensagem do WhatsApp, com {nome}, {dia} e {hora}. */
  modelo: string | null;
  links: LinkPublico[];
  mascara: MascaraPublica;
};

export const LIMITE_CORPO = 64 * 1024;
const MAX_LINKS = 20;
const MAX_DIAS = 61;
const MAX_HORARIOS_DIA = 144;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ID_LINK = /^[a-z0-9]{6,12}$/;

const texto = (v: unknown, max: number): string | null => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v !== 'string') throw new ErroAgenda('invalido', 'Texto inválido.');
  const t = v.trim();
  if (t.length > max) throw new ErroAgenda('invalido', `Texto maior que ${max} caracteres.`);
  // Nada de sinais de marcação: a página nunca insere nada como HTML, mas não precisa guardar.
  if (/[<>]/.test(t)) throw new ErroAgenda('invalido', 'O texto não pode ter < ou >.');
  return t || null;
};

function lerMascara(x: unknown): MascaraPublica {
  const m = x as Partial<MascaraPublica> | null;
  if (!m || m.v !== 1 || !Number.isInteger(m.duracao) || !Array.isArray(m.dias))
    throw new ErroAgenda('invalido', 'Máscara inválida.');
  const duracao = m.duracao as number;
  if (duracao < 10 || duracao > 240) throw new ErroAgenda('invalido', 'Duração inválida.');
  if (m.dias.length > MAX_DIAS) throw new ErroAgenda('invalido', 'Dias demais na máscara.');
  let anterior = '';
  const dias = m.dias.map((d) => {
    if (!d || typeof d.data !== 'string' || !DATA.test(d.data) || d.data <= anterior)
      throw new ErroAgenda('invalido', 'Data inválida na máscara.');
    anterior = d.data;
    if (!Array.isArray(d.h) || d.h.length > MAX_HORARIOS_DIA)
      throw new ErroAgenda('invalido', 'Horários inválidos na máscara.');
    let ultimo = -1;
    // Só minuto e estado: qualquer coisa a mais é recusada, não ignorada.
    const h = d.h.map((x) => {
      if (!Array.isArray(x) || x.length !== 2)
        throw new ErroAgenda('invalido', 'Horário inválido.');
      const [min, e] = x as [unknown, unknown];
      if (!Number.isInteger(min) || (min as number) <= ultimo || (min as number) >= 1440)
        throw new ErroAgenda('invalido', 'Horário inválido.');
      if (e !== 'L' && e !== 'I') throw new ErroAgenda('invalido', 'Estado inválido.');
      ultimo = min as number;
      return [min as number, e] as [number, EstadoHorario];
    });
    if (Object.keys(d).some((k) => k !== 'data' && k !== 'h'))
      throw new ErroAgenda('invalido', 'Campo a mais na máscara.');
    return { data: d.data, h };
  });
  if (Object.keys(m).some((k) => k !== 'v' && k !== 'duracao' && k !== 'dias'))
    throw new ErroAgenda('invalido', 'Campo a mais na máscara.');
  return { v: 1, duracao, dias };
}

/** Confere e limpa o que a psicóloga publica; recusa o que não reconhece. */
export function lerPublicacao(x: unknown): Publicacao {
  const p = x as Partial<Publicacao> | null;
  if (!p || typeof p !== 'object') throw new ErroAgenda('invalido', 'Publicação inválida.');
  const perfil = (p.perfil ?? {}) as Partial<PerfilPublico>;
  const nome = texto(perfil.nome, 120);
  const crp = texto(perfil.crp, 20);
  if (!nome || !crp)
    throw new ErroAgenda('sem_perfil', 'Nome completo e CRP são obrigatórios na divulgação.');
  if (perfil.titulo !== 'Psicóloga' && perfil.titulo !== 'Psicólogo')
    throw new ErroAgenda('invalido', 'Título inválido.');
  const cor = perfil.cor && /^#[0-9a-fA-F]{6}$/.test(perfil.cor) ? perfil.cor.toLowerCase() : null;
  if (p.modo !== 'livres_e_bloqueios' && p.modo !== 'so_livres')
    throw new ErroAgenda('invalido', 'Modo inválido.');
  const regras = (p.regras ?? {}) as Partial<Publicacao['regras']>;
  const antecedenciaHoras = Number(regras.antecedenciaHoras);
  const diasAFrente = Number(regras.diasAFrente);
  if (!Number.isInteger(antecedenciaHoras) || antecedenciaHoras < 0 || antecedenciaHoras > 720)
    throw new ErroAgenda('invalido', 'Antecedência inválida.');
  if (!Number.isInteger(diasAFrente) || diasAFrente < 1 || diasAFrente > 60)
    throw new ErroAgenda('invalido', 'Prazo inválido.');
  let pedidosPorSemana: number | undefined;
  if (regras.pedidosPorSemana !== undefined) {
    pedidosPorSemana = Number(regras.pedidosPorSemana);
    if (!Number.isInteger(pedidosPorSemana) || pedidosPorSemana < 1 || pedidosPorSemana > 200)
      throw new ErroAgenda('invalido', 'Pedidos por semana inválido.');
  }
  let guardaMeses: number | undefined;
  if (regras.guardaMeses !== undefined) {
    guardaMeses = Number(regras.guardaMeses);
    if (!Number.isInteger(guardaMeses) || guardaMeses < 1 || guardaMeses > 24)
      throw new ErroAgenda('invalido', 'Prazo de guarda inválido.');
  }
  let reserva: RegrasReserva | undefined;
  if (regras.reserva !== undefined) {
    const r = regras.reserva as Partial<RegrasReserva>;
    const maxFuturas = Number(r.maxFuturas);
    const cancelarHoras = Number(r.cancelarHoras);
    if (
      typeof r !== 'object' ||
      typeof r.ligada !== 'boolean' ||
      !Number.isInteger(maxFuturas) ||
      maxFuturas < 1 ||
      maxFuturas > 10 ||
      !Number.isInteger(cancelarHoras) ||
      cancelarHoras < 0 ||
      cancelarHoras > 168
    )
      throw new ErroAgenda('invalido', 'Regras da reserva inválidas.');
    reserva = { ligada: r.ligada, maxFuturas, cancelarHoras };
  }
  let whatsapp: string | null = null;
  if (p.whatsapp) {
    if (typeof p.whatsapp !== 'string' || !/^55\d{10,11}$/.test(p.whatsapp))
      throw new ErroAgenda('invalido', 'WhatsApp inválido.');
    whatsapp = p.whatsapp;
  }
  const modelo = texto(p.modelo, 400);
  if (modelo) {
    const variaveis = modelo.match(/\{[^}]*\}/g) ?? [];
    if (variaveis.some((v) => !(VARIAVEIS_MODELO as readonly string[]).includes(v)))
      throw new ErroAgenda('invalido', 'Variável desconhecida no modelo.');
  }
  if (!Array.isArray(p.links) || p.links.length > MAX_LINKS)
    throw new ErroAgenda('invalido', 'Links inválidos.');
  const ids = new Set<string>();
  const links = p.links.map((l) => {
    if (!l || typeof l.id !== 'string' || !ID_LINK.test(l.id) || ids.has(l.id))
      throw new ErroAgenda('invalido', 'Link inválido.');
    ids.add(l.id);
    return { id: l.id, ativo: l.ativo === true };
  });
  return {
    perfil: {
      nome,
      titulo: perfil.titulo,
      crp,
      apresentacao: texto(perfil.apresentacao, 400),
      cor,
      ...(typeof perfil.foto === 'string' &&
      perfil.foto.length <= 60_000 &&
      FOTO_OK.test(perfil.foto)
        ? { foto: perfil.foto }
        : {}),
    },
    modo: p.modo,
    regras: {
      antecedenciaHoras,
      diasAFrente,
      ...(pedidosPorSemana ? { pedidosPorSemana } : {}),
      ...(guardaMeses ? { guardaMeses } : {}),
      ...(reserva ? { reserva } : {}),
    },
    whatsapp,
    modelo,
    links,
    mascara: lerMascara(p.mascara),
  };
}

// ---------------------------------------------------------------------------------------------
// Assinatura (Ed25519, WebCrypto: funciona no Worker e no Node dos testes)

export async function assinaturaConfere(
  chavePublica: string,
  frase: string,
  assinatura: string,
): Promise<boolean> {
  try {
    const chave = await crypto.subtle.importKey(
      'raw',
      deBase64Url(chavePublica),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      chave,
      deBase64Url(assinatura),
      new TextEncoder().encode(frase),
    );
  } catch {
    return false;
  }
}

const CHAVE_32 = /^[A-Za-z0-9_-]{43}$/;

// ---------------------------------------------------------------------------------------------
// O Durable Object de uma agenda

export function preparar(b: Banco): void {
  b.exec(`CREATE TABLE IF NOT EXISTS agenda (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    apelido TEXT NOT NULL,
    chave_assinatura TEXT NOT NULL,
    chave_caixa TEXT NOT NULL,
    publicacao TEXT,
    mascara_visivel TEXT,
    mascara_proxima TEXT,
    proxima_em INTEGER,
    ultimo_ts INTEGER NOT NULL DEFAULT 0,
    criada_em INTEGER NOT NULL,
    publicada_em INTEGER
  )`);
  // Pedidos de horário (fase 5): a ficha selada para a chave da agenda, até o app buscar (no
  // máximo 30 dias). O servidor não abre: só guarda e entrega.
  b.exec(`CREATE TABLE IF NOT EXISTS pedidos (
    envio TEXT PRIMARY KEY,
    link TEXT NOT NULL,
    pacote TEXT NOT NULL,
    recebido_em INTEGER NOT NULL
  )`);
  // Fase 7: o pedido feito com login leva o código embaralhado da conta (posto pelo Worker, a partir
  // do cookie; o navegador não escolhe). Agendas criadas antes ganham a coluna aqui.
  if (!b.exec('PRAGMA table_info(pedidos)').some((c) => c.name === 'conta'))
    b.exec('ALTER TABLE pedidos ADD COLUMN conta TEXT');
  // Reserva automática (fase 7). O servidor sabe só o código embaralhado da conta (HMAC por
  // agenda, calculado no Worker; nunca nome, e-mail ou CPF) e o horário travado.
  b.exec(`CREATE TABLE IF NOT EXISTS contas (
    codigo TEXT PRIMARY KEY,
    liberada INTEGER NOT NULL,
    mudou_em INTEGER NOT NULL
  )`);
  b.exec(`CREATE TABLE IF NOT EXISTS reservas (
    id TEXT PRIMARY KEY,
    codigo TEXT NOT NULL,
    data TEXT NOT NULL,
    min INTEGER NOT NULL,
    duracao INTEGER NOT NULL,
    inicio INTEGER NOT NULL,
    pacote TEXT NOT NULL,
    criada_em INTEGER NOT NULL,
    cancelada_em INTEGER,
    pacote_cancelamento TEXT,
    entregue INTEGER NOT NULL DEFAULT 0
  )`);
  b.exec('CREATE INDEX IF NOT EXISTS reservas_data ON reservas (data)');
  // Área do paciente (ADR 0029): caixa de passagem. Envelopes selados por código de conta, nas
  // duas direções; o servidor não abre nenhum. Some ao ser buscado ou em 30 dias.
  b.exec(`CREATE TABLE IF NOT EXISTS caixa (
    id TEXT PRIMARY KEY,
    codigo TEXT NOT NULL,
    para TEXT NOT NULL CHECK (para IN ('paciente', 'psicologa')),
    envelope TEXT NOT NULL,
    criado_em INTEGER NOT NULL
  )`);
  b.exec('CREATE INDEX IF NOT EXISTS caixa_codigo ON caixa (codigo, para, criado_em)');
  b.exec(`CREATE TABLE IF NOT EXISTS contadores (
    dia TEXT NOT NULL, nome TEXT NOT NULL, valor INTEGER NOT NULL,
    PRIMARY KEY (dia, nome)
  )`);
}

type Linha = {
  apelido: string;
  chave_assinatura: string;
  chave_caixa: string;
  publicacao: string | null;
  mascara_visivel: string | null;
  mascara_proxima: string | null;
  proxima_em: number | null;
  ultimo_ts: number;
};

const ler = (b: Banco): Linha | null =>
  (b.exec('SELECT * FROM agenda WHERE id = 1')[0] as Linha | undefined) ?? null;

export function contar(b: Banco, nome: string, agora: number, quanto = 1): void {
  const dia = new Date(agora).toISOString().slice(0, 10);
  b.exec(
    `INSERT INTO contadores (dia, nome, valor) VALUES (?, ?, ?)
     ON CONFLICT(dia, nome) DO UPDATE SET valor = valor + excluded.valor`,
    dia,
    nome,
    quanto,
  );
  // Só os últimos 35 dias.
  const corte = new Date(agora - 35 * 86_400_000).toISOString().slice(0, 10);
  b.exec('DELETE FROM contadores WHERE dia < ?', corte);
}

export type PedidoAssinado = {
  acao: 'criar' | 'publicar' | 'excluir' | 'buscar';
  apelido: string;
  ts: number;
  corpo: string;
  assinatura: string;
};

/** Confere hora e assinatura contra a chave guardada (ou a que vem, ao criar). */
async function conferirAssinado(
  p: PedidoAssinado,
  chave: string,
  ultimoTs: number,
  agora: number,
): Promise<void> {
  if (!Number.isInteger(p.ts) || Math.abs(p.ts - agora) > FOLGA_RELOGIO_MS)
    throw new ErroAgenda(
      'relogio',
      'O relógio deste aparelho está errado. Acerte e tente de novo.',
      401,
    );
  if (p.ts <= ultimoTs) throw new ErroAgenda('repetido', 'Pedido repetido.', 409);
  const frase = await fraseAssinada(p.acao, p.apelido, p.ts, p.corpo);
  if (!(await assinaturaConfere(chave, frase, p.assinatura)))
    throw new ErroAgenda('assinatura', 'Assinatura inválida.', 401);
}

/** A hora cheia seguinte, em milissegundos. */
export const proximaHoraCheia = (agora: number) => Math.floor(agora / 3_600_000 + 1) * 3_600_000;

/** Cada ação do Durable Object. Exportada para os testes rodarem com um SQLite do Node. */
export async function executar(
  b: Banco,
  acao: string,
  d: Record<string, unknown>,
  agora = Date.now(),
): Promise<unknown> {
  const linha = ler(b);
  switch (acao) {
    case 'existe':
      return { existe: !!linha };
    case 'criar': {
      const p = { ...d, acao } as unknown as PedidoAssinado;
      if (linha) throw new ErroAgenda('apelido_em_uso', 'Este endereço já é de outra agenda.', 409);
      const c = JSON.parse(p.corpo) as { chaveAssinatura?: unknown; chaveCaixa?: unknown };
      if (
        typeof c.chaveAssinatura !== 'string' ||
        !CHAVE_32.test(c.chaveAssinatura) ||
        typeof c.chaveCaixa !== 'string' ||
        !CHAVE_32.test(c.chaveCaixa)
      )
        throw new ErroAgenda('invalido', 'Chaves inválidas.');
      await conferirAssinado(p, c.chaveAssinatura, 0, agora);
      b.exec(
        `INSERT INTO agenda (id, apelido, chave_assinatura, chave_caixa, ultimo_ts, criada_em)
         VALUES (1, ?, ?, ?, ?, ?)`,
        p.apelido,
        c.chaveAssinatura,
        c.chaveCaixa,
        p.ts,
        agora,
      );
      contar(b, 'agendas_criadas', agora);
      return { ok: true };
    }
    case 'publicar': {
      const p = { ...d, acao } as unknown as PedidoAssinado;
      if (!linha) throw new ErroAgenda('sem_agenda', 'Agenda não encontrada.', 404);
      await conferirAssinado(p, linha.chave_assinatura, linha.ultimo_ts, agora);
      const pub = lerPublicacao(JSON.parse(p.corpo));
      const mascara = JSON.stringify(pub.mascara);
      const { mascara: _fora, ...resto } = pub;
      // Primeira publicação aparece já; as outras, na hora cheia seguinte (se mudou).
      if (!linha.mascara_visivel) {
        b.exec(
          `UPDATE agenda SET mascara_visivel = ?, mascara_proxima = NULL, proxima_em = NULL
           WHERE id = 1`,
          mascara,
        );
      } else if (mascara !== linha.mascara_visivel) {
        b.exec(
          'UPDATE agenda SET mascara_proxima = ?, proxima_em = ? WHERE id = 1',
          mascara,
          proximaHoraCheia(agora),
        );
      } else {
        b.exec('UPDATE agenda SET mascara_proxima = NULL, proxima_em = NULL WHERE id = 1');
      }
      // Perfil, links e WhatsApp valem na hora (desligar um link tira do ar na hora).
      b.exec(
        'UPDATE agenda SET publicacao = ?, ultimo_ts = ?, publicada_em = ? WHERE id = 1',
        JSON.stringify(resto),
        p.ts,
        agora,
      );
      contar(b, 'publicacoes', agora);
      return { ok: true, visivelEm: linha.mascara_visivel ? proximaHoraCheia(agora) : agora };
    }
    case 'excluir': {
      const p = { ...d, acao } as unknown as PedidoAssinado;
      if (!linha) return { ok: true };
      await conferirAssinado(p, linha.chave_assinatura, linha.ultimo_ts, agora);
      b.exec('DELETE FROM agenda');
      b.exec('DELETE FROM pedidos');
      b.exec('DELETE FROM contas');
      b.exec('DELETE FROM reservas');
      b.exec('DELETE FROM caixa');
      return { ok: true };
    }
    case 'pedir':
      return receberPedido(b, linha, d, agora);
    case 'buscar': {
      const p = { ...d, acao } as unknown as PedidoAssinado;
      if (!linha) throw new ErroAgenda('sem_agenda', 'Agenda não encontrada.', 404);
      await conferirAssinado(p, linha.chave_assinatura, linha.ultimo_ts, agora);
      b.exec('UPDATE agenda SET ultimo_ts = ? WHERE id = 1', p.ts);
      const c = JSON.parse(p.corpo) as {
        apagar?: unknown;
        liberar?: unknown;
        revogar?: unknown;
        vistas?: unknown;
        caixa?: unknown;
      };
      const caixa = caixaDoApp(b, c.caixa, agora);
      if (Array.isArray(c.apagar))
        for (const id of c.apagar.slice(0, 500))
          if (typeof id === 'string' && ENVIO.test(id))
            b.exec('DELETE FROM pedidos WHERE envio = ?', id);
      b.exec('DELETE FROM pedidos WHERE recebido_em < ?', agora - GUARDAR_PEDIDO_MS);
      mudarContas(b, c.liberar, 1, agora);
      mudarContas(b, c.revogar, 0, agora);
      if (Array.isArray(c.vistas))
        for (const v of c.vistas.slice(0, 500)) {
          const { id, ate } = (v ?? {}) as { id?: unknown; ate?: unknown };
          if (typeof id === 'string' && ENVIO.test(id) && (ate === 1 || ate === 2))
            b.exec('UPDATE reservas SET entregue = MAX(entregue, ?) WHERE id = ?', ate, id);
        }
      // Reserva já entregue (e o cancelamento, se houve) some 30 dias depois do horário.
      b.exec(
        `DELETE FROM reservas WHERE inicio < ? AND (entregue = 2 OR (entregue = 1 AND
         cancelada_em IS NULL))`,
        agora - GUARDAR_PEDIDO_MS,
      );
      const pedidos = b.exec(
        'SELECT envio, link, pacote, recebido_em, conta FROM pedidos ORDER BY recebido_em LIMIT 100',
      );
      const reservas = b.exec(
        `SELECT id, codigo, data, min, duracao, pacote, criada_em, cancelada_em, pacote_cancelamento,
         entregue FROM reservas WHERE entregue = 0 OR (entregue = 1 AND cancelada_em IS NOT NULL)
         ORDER BY criada_em LIMIT 100`,
      );
      return { pedidos, reservas, caixa };
    }
    case 'ver':
      return verPublica(b, linha, typeof d.link === 'string' ? d.link : '', agora);
    case 'pagina': {
      // A página pública (fase 4): o Worker guarda a resposta na memória até a hora cheia e manda
      // de uma vez as visitas que contou nesse meio tempo.
      const visitas = Math.max(0, Math.min(10_000, Math.floor(Number(d.visitas) || 0)));
      if (visitas && linha) contar(b, 'visitas', agora, visitas);
      const hoje = new Date(agora).toISOString().slice(0, 10);
      const visitasHoje = Number(
        b.exec("SELECT valor FROM contadores WHERE dia = ? AND nome = 'visitas'", hoje)[0]?.valor ??
          0,
      );
      return { ...paginaCompleta(b, linha, agora), visitasHoje };
    }
    case 'uso':
      return b.exec('SELECT dia, nome, valor FROM contadores ORDER BY dia, nome');
    // Daqui para baixo, só o Worker chama, depois de conferir o login do paciente (o código vem do
    // cookie assinado; o Durable Object não é alcançável de fora).
    case 'eu':
      return verConta(b, linha, codigoDe(d), agora);
    case 'reservar':
      return reservar(b, linha, codigoDe(d), d, agora);
    case 'cancelar':
      return cancelar(b, linha, codigoDe(d), d, agora);
    // Área do paciente (ADR 0029): o Worker já conferiu a sessão e calculou o código.
    case 'caixaPaciente':
      return caixaDoPaciente(b, linha, codigoDe(d), agora);
    case 'depositarPaciente':
      return depositarDoPaciente(b, linha, codigoDe(d), d, agora);
    default:
      throw new ErroAgenda('acao', 'Ação desconhecida.', 404);
  }
}

export type VistaPublica = {
  apelido: string;
  perfil: PerfilPublico;
  modo: ModoMascara;
  regras: Publicacao['regras'];
  /** Chave pública X25519 para selar a ficha (fase 5). */
  chaveCaixa: string;
  mascara: MascaraPublica;
  /** Até quando esta máscara vale sem mudar (o Worker pode guardá-la na memória até lá). */
  validaAte: number;
};

// ---------------------------------------------------------------------------------------------
// Pedido de horário (fase 5): o visitante manda a ficha selada e recebe o WhatsApp

/** A ficha selada (base64url): ficha, consentimentos e horário. 8 KB sobram. */
export const LIMITE_PACOTE = 8 * 1024;
const ENVIO = /^[A-Za-z0-9_-]{16,44}$/;
const PACOTE = /^[A-Za-z0-9_-]{64,}$/;
export const GUARDAR_PEDIDO_MS = 30 * 86_400_000;
export const PEDIDOS_POR_SEMANA_PADRAO = 10;

export type RespostaPedido = { whatsapp: string | null; modelo: string };

function receberPedido(
  b: Banco,
  linha: Linha | null,
  d: Record<string, unknown>,
  agora: number,
): RespostaPedido {
  const fechada = () => new ErroAgenda('fechada', 'Esta agenda não está aberta no momento.', 404);
  if (!linha?.publicacao || !linha.mascara_visivel) throw fechada();
  const pub = JSON.parse(linha.publicacao) as Omit<Publicacao, 'mascara'>;
  const link = typeof d.link === 'string' ? d.link : '';
  if (!linkLigado(pub.links, link)) throw fechada();
  const { envio, pacote } = d;
  if (typeof envio !== 'string' || !ENVIO.test(envio))
    throw new ErroAgenda('invalido', 'Pedido inválido.');
  if (typeof pacote !== 'string' || !PACOTE.test(pacote) || pacote.length > LIMITE_PACOTE)
    throw new ErroAgenda('invalido', 'Pedido inválido.');
  const resposta: RespostaPedido = {
    whatsapp: pub.whatsapp,
    modelo: pub.modelo ?? MODELO_PADRAO,
  };
  b.exec('DELETE FROM pedidos WHERE recebido_em < ?', agora - GUARDAR_PEDIDO_MS);
  // O mesmo envio de novo (a rede caiu na volta): devolve igual, sem contar outra vez.
  if (b.exec('SELECT 1 FROM pedidos WHERE envio = ?', envio).length) return resposta;
  const desde = new Date(agora - 6 * 86_400_000).toISOString().slice(0, 10);
  const semana = Number(
    b.exec(
      "SELECT COALESCE(SUM(valor), 0) AS n FROM contadores WHERE nome = 'fichas' AND dia >= ?",
      desde,
    )[0]?.n ?? 0,
  );
  if (semana >= (pub.regras.pedidosPorSemana ?? PEDIDOS_POR_SEMANA_PADRAO))
    throw new ErroAgenda(
      'lotada',
      'Esta agenda já recebeu todos os pedidos desta semana. Tente de novo em alguns dias.',
      429,
    );
  const conta = typeof d.codigo === 'string' && CODIGO.test(d.codigo) ? d.codigo : null;
  b.exec(
    'INSERT INTO pedidos (envio, link, pacote, recebido_em, conta) VALUES (?, ?, ?, ?, ?)',
    envio,
    link || 'principal',
    pacote,
    agora,
    conta,
  );
  contar(b, 'fichas', agora);
  return resposta;
}

/** O link está no ar? Sem id é o principal (o próprio apelido), que também pode ser desligado. */
export function linkLigado(links: readonly LinkPublico[], link: string): boolean {
  const id = link || 'principal';
  return links.find((l) => l.id === id)?.ativo ?? id === 'principal';
}

/** O que o visitante pode ver. Nunca o WhatsApp, nunca o modelo da mensagem. */
function verPublica(
  b: Banco,
  linha: Linha | null,
  link: string,
  agora: number,
): VistaPublica | { desligado: true } {
  const p = paginaCompleta(b, linha, agora);
  if ('desligado' in p || !linkLigado(p.links, link)) return { desligado: true };
  const { links: _l, ...vista } = p;
  return vista;
}

export type PaginaCompleta = VistaPublica & { links: LinkPublico[] };

/** A vista com a lista de links (ligado ou não): o Worker escolhe o link sem voltar aqui. */
function paginaCompleta(
  b: Banco,
  linha: Linha | null,
  agora: number,
): PaginaCompleta | { desligado: true } {
  if (!linha?.publicacao || !linha.mascara_visivel) return { desligado: true };
  const pub = JSON.parse(linha.publicacao) as Omit<Publicacao, 'mascara'>;
  let mascara = linha.mascara_visivel;
  let validaAte = proximaHoraCheia(agora);
  if (linha.mascara_proxima && linha.proxima_em !== null) {
    if (agora >= linha.proxima_em) {
      mascara = linha.mascara_proxima;
      b.exec(
        `UPDATE agenda SET mascara_visivel = mascara_proxima, mascara_proxima = NULL,
         proxima_em = NULL WHERE id = 1`,
      );
    } else validaAte = linha.proxima_em;
  }
  return {
    apelido: linha.apelido,
    perfil: pub.perfil,
    modo: pub.modo,
    regras: pub.regras,
    chaveCaixa: linha.chave_caixa,
    mascara: soFuturo(
      soLivresSe(pub.modo, comReservas(b, JSON.parse(mascara) as MascaraPublica, agora)),
      agora,
    ),
    validaAte,
    links: pub.links,
  };
}

/** "Agora" em Brasília, `AAAA-MM-DD` e minutos (a máscara é em horário de parede de Brasília). */
export function agoraEmBrasilia(agora: number): { data: string; min: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(agora))
      .map((x) => [x.type, x.value]),
  );
  return { data: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

/** No modo "só livres", os indisponíveis não saem nem se a publicação os trouxer. */
function soLivresSe(modo: ModoMascara, m: MascaraPublica): MascaraPublica {
  if (modo !== 'so_livres') return m;
  const dias = m.dias
    .map((d) => ({ ...d, h: d.h.filter(([, e]) => e === 'L') }))
    .filter((d) => d.h.length);
  return { ...m, dias };
}

/** Tira o que já passou: a máscara publicada ontem não mostra horário de ontem. */
export function soFuturo(m: MascaraPublica, agora: number): MascaraPublica {
  const hoje = agoraEmBrasilia(agora);
  const dias = m.dias
    .filter((d) => d.data >= hoje.data)
    .map((d) => (d.data === hoje.data ? { ...d, h: d.h.filter(([min]) => min > hoje.min) } : d))
    .filter((d) => d.h.length);
  return { ...m, dias };
}

// ---------------------------------------------------------------------------------------------
// Reserva automática (fase 7): quem já é paciente e foi liberado por ela trava o horário sozinho

/** O código embaralhado da conta (HMAC-SHA256 em base64url, calculado no Worker). */
export const CODIGO = /^[A-Za-z0-9_-]{43}$/;
const MAX_RESERVAS_DIA = 30;

function codigoDe(d: Record<string, unknown>): string {
  if (typeof d.codigo !== 'string' || !CODIGO.test(d.codigo))
    throw new ErroAgenda('sem_login', 'Entre de novo com a sua conta.', 401);
  return d.codigo;
}

function mudarContas(b: Banco, lista: unknown, liberada: 0 | 1, agora: number): void {
  if (!Array.isArray(lista)) return;
  for (const codigo of lista.slice(0, 500))
    if (typeof codigo === 'string' && CODIGO.test(codigo))
      b.exec(
        `INSERT INTO contas (codigo, liberada, mudou_em) VALUES (?, ?, ?)
         ON CONFLICT(codigo) DO UPDATE SET liberada = excluded.liberada, mudou_em = excluded.mudou_em`,
        codigo,
        liberada,
        agora,
      );
}

/** O instante (ms) de um horário de parede de Brasília (UTC-3 o ano todo desde 2019). */
export const instanteDeBrasilia = (data: string, min: number) => {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d, 0, min) + 3 * 3_600_000;
};

type Reserva = { id: string; data: string; min: number; duracao: number; inicio: number };

const reservasAtivas = (b: Banco, agora: number) =>
  b.exec(
    `SELECT id, data, min, duracao, inicio FROM reservas
     WHERE cancelada_em IS NULL AND inicio + duracao * 60000 > ?`,
    agora,
  ) as unknown as Reserva[];

/** Horário travado por uma reserva vira "indisponível" para todo mundo, na hora. */
function comReservas(b: Banco, m: MascaraPublica, agora: number): MascaraPublica {
  const rs = reservasAtivas(b, agora);
  if (!rs.length) return m;
  return {
    ...m,
    dias: m.dias.map((d) => {
      const doDia = rs.filter((r) => r.data === d.data);
      if (!doDia.length) return d;
      return {
        ...d,
        h: d.h.map(([min, e]): [number, EstadoHorario] =>
          e === 'L' && doDia.some((r) => min < r.min + r.duracao && r.min < min + m.duracao)
            ? [min, 'I']
            : [min, e],
        ),
      };
    }),
  };
}

function publicacaoDe(linha: Linha | null): Omit<Publicacao, 'mascara'> {
  if (!linha?.publicacao || !linha.mascara_visivel)
    throw new ErroAgenda('fechada', 'Esta agenda não está aberta no momento.', 404);
  return JSON.parse(linha.publicacao) as Omit<Publicacao, 'mascara'>;
}

const contaLiberada = (b: Banco, codigo: string) =>
  Number(b.exec('SELECT liberada FROM contas WHERE codigo = ?', codigo)[0]?.liberada ?? 0) === 1;

export type VistaConta = {
  liberada: boolean;
  /** A reserva automática está ligada nesta agenda (e esta conta pode usar). */
  reservaLigada: boolean;
  regras: RegrasReserva;
  /** Só para quem está liberado (para remarcar depois do prazo). */
  whatsapp: string | null;
  reservas: { id: string; data: string; min: number; duracao: number; cancelaAte: number }[];
};

function verConta(b: Banco, linha: Linha | null, codigo: string, agora: number): VistaConta {
  const pub = publicacaoDe(linha);
  const regras = pub.regras.reserva ?? RESERVA_PADRAO;
  const liberada = contaLiberada(b, codigo);
  const reservas = (
    b.exec(
      `SELECT id, data, min, duracao, inicio FROM reservas WHERE codigo = ? AND cancelada_em IS NULL
       AND inicio > ? ORDER BY inicio LIMIT 20`,
      codigo,
      agora,
    ) as unknown as Reserva[]
  ).map((r) => ({
    id: r.id,
    data: r.data,
    min: r.min,
    duracao: r.duracao,
    cancelaAte: r.inicio - regras.cancelarHoras * 3_600_000,
  }));
  return {
    liberada,
    reservaLigada: liberada && regras.ligada,
    regras,
    whatsapp: liberada ? pub.whatsapp : null,
    reservas,
  };
}

function reservar(
  b: Banco,
  linha: Linha | null,
  codigo: string,
  d: Record<string, unknown>,
  agora: number,
): VistaConta & { reservada: string } {
  const pub = publicacaoDe(linha);
  const regras = pub.regras.reserva ?? RESERVA_PADRAO;
  if (!regras.ligada || !contaLiberada(b, codigo))
    throw new ErroAgenda(
      'sem_liberacao',
      'A reserva pela página ainda não está liberada para você. Peça o horário pelo WhatsApp.',
      403,
    );
  const { envio, pacote } = d;
  const data = typeof d.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.data) ? d.data : null;
  const min = Number(d.min);
  if (
    !data ||
    !Number.isInteger(min) ||
    min < 0 ||
    min >= 1440 ||
    typeof envio !== 'string' ||
    !ENVIO.test(envio) ||
    typeof pacote !== 'string' ||
    !PACOTE.test(pacote) ||
    pacote.length > LIMITE_PACOTE
  )
    throw new ErroAgenda('invalido', 'Pedido inválido.');
  // O mesmo envio de novo (a rede caiu na volta): responde igual.
  const ja = b.exec('SELECT id FROM reservas WHERE id = ? AND codigo = ?', envio, codigo)[0];
  if (ja) return { ...verConta(b, linha, codigo, agora), reservada: envio };
  const vista = paginaCompleta(b, linha, agora);
  if ('desligado' in vista) throw new ErroAgenda('fechada', 'Esta agenda não está aberta.', 404);
  const livre = vista.mascara.dias
    .find((x) => x.data === data)
    ?.h.some(([m, e]) => m === min && e === 'L');
  if (!livre)
    throw new ErroAgenda('ocupado', 'Este horário não está mais livre. Escolha outro.', 409);
  const inicio = instanteDeBrasilia(data, min);
  if (inicio < agora + pub.regras.antecedenciaHoras * 3_600_000)
    throw new ErroAgenda(
      'antecedencia',
      `Este horário é cedo demais: reserve com pelo menos ${pub.regras.antecedenciaHoras} h de antecedência.`,
      409,
    );
  const futuras = Number(
    b.exec(
      'SELECT COUNT(*) AS n FROM reservas WHERE codigo = ? AND cancelada_em IS NULL AND inicio > ?',
      codigo,
      agora,
    )[0]?.n ?? 0,
  );
  if (futuras >= regras.maxFuturas)
    throw new ErroAgenda(
      'limite_reservas',
      `Você já tem ${futuras} ${futuras === 1 ? 'horário reservado' : 'horários reservados'}, o máximo desta agenda. Depois do próximo, reserve outro.`,
      409,
    );
  const hoje = new Date(agora).toISOString().slice(0, 10);
  const doDia = Number(
    b.exec("SELECT valor FROM contadores WHERE dia = ? AND nome = 'reservas'", hoje)[0]?.valor ?? 0,
  );
  if (doDia >= MAX_RESERVAS_DIA)
    throw new ErroAgenda('lotada', 'Muitas reservas hoje. Tente de novo amanhã.', 429);
  b.exec(
    `INSERT INTO reservas (id, codigo, data, min, duracao, inicio, pacote, criada_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    envio,
    codigo,
    data,
    min,
    vista.mascara.duracao,
    inicio,
    pacote,
    agora,
  );
  contar(b, 'reservas', agora);
  return { ...verConta(b, linha, codigo, agora), reservada: envio };
}

function cancelar(
  b: Banco,
  linha: Linha | null,
  codigo: string,
  d: Record<string, unknown>,
  agora: number,
): VistaConta {
  const pub = publicacaoDe(linha);
  const regras = pub.regras.reserva ?? RESERVA_PADRAO;
  const { id, pacote } = d;
  if (
    typeof id !== 'string' ||
    !ENVIO.test(id) ||
    typeof pacote !== 'string' ||
    !PACOTE.test(pacote) ||
    pacote.length > LIMITE_PACOTE
  )
    throw new ErroAgenda('invalido', 'Pedido inválido.');
  const r = b.exec(
    'SELECT inicio, cancelada_em FROM reservas WHERE id = ? AND codigo = ?',
    id,
    codigo,
  )[0] as { inicio: number; cancelada_em: number | null } | undefined;
  if (!r) throw new ErroAgenda('nao_encontrada', 'Reserva não encontrada.', 404);
  if (r.cancelada_em === null) {
    if (agora > r.inicio - regras.cancelarHoras * 3_600_000)
      throw new ErroAgenda(
        'prazo',
        `Pela página, só dá para cancelar até ${regras.cancelarHoras} h antes. Fale pelo WhatsApp.`,
        409,
      );
    b.exec(
      'UPDATE reservas SET cancelada_em = ?, pacote_cancelamento = ? WHERE id = ?',
      agora,
      pacote,
      id,
    );
    contar(b, 'cancelamentos', agora);
  }
  return verConta(b, linha, codigo, agora);
}

// ---------------------------------------------------------------------------------------------
// Área do paciente (ADR 0029): caixa de passagem

/** Maior envelope aceito (o mesmo teto de `@psixia/crypto/envelope`, LIMITE_ENVELOPE_CAIXA). */
export const LIMITE_ENVELOPE = 48 * 1024;
/** Esperando o paciente, por código (o app manda de novo depois, se passar). */
export const MAX_PARA_PACIENTE = 50;
/** Esperando a psicóloga, por código (contra quem tenta encher a caixa dela). */
export const MAX_PARA_PSICOLOGA = 20;
/** Envelopes que o paciente manda numa chamada. */
const MAX_DEPOSITO = 5;
const ID_CAIXA = /^[A-Za-z0-9_-]{8,64}$/;
/** Para o paciente: PSIXIA-P1. Para a psicóloga: resposta a pedido (R1) ou a chave dele (K1). */
const ENVELOPE_PACIENTE = /^PSIXIA-P1\.[A-Za-z0-9_-]+$/;
const ENVELOPE_PSICOLOGA =
  /^(?:PSIXIA-R1\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|PSIXIA-K1)\.[A-Za-z0-9_-]+$/;

const limparCaixa = (b: Banco, agora: number) =>
  b.exec('DELETE FROM caixa WHERE criado_em < ?', agora - GUARDAR_PEDIDO_MS);

const pendentes = (b: Banco, codigo: string, para: 'paciente' | 'psicologa') =>
  Number(
    b.exec('SELECT count(*) AS n FROM caixa WHERE codigo = ? AND para = ?', codigo, para)[0]?.n ??
      0,
  );

/**
 * Na busca assinada do app: guarda os envelopes para os pacientes, apaga as respostas que o app já
 * guardou e devolve as que esperam. `aceitos` diz ao app quais pode tirar da fila dele.
 */
function caixaDoApp(
  b: Banco,
  x: unknown,
  agora: number,
): {
  aceitos: string[];
  recusados: string[];
  respostas: { id: string; codigo: string; envelope: string }[];
} {
  limparCaixa(b, agora);
  const c = (x ?? {}) as { enviar?: unknown; confirmar?: unknown };
  const aceitos: string[] = [];
  const recusados: string[] = [];
  if (Array.isArray(c.confirmar))
    for (const id of c.confirmar.slice(0, 500))
      if (typeof id === 'string' && ID_CAIXA.test(id))
        b.exec("DELETE FROM caixa WHERE id = ? AND para = 'psicologa'", id);
  if (Array.isArray(c.enviar))
    for (const e of c.enviar.slice(0, 200)) {
      const { id, codigo, envelope } = (e ?? {}) as Record<string, unknown>;
      if (typeof id !== 'string' || !ID_CAIXA.test(id)) continue;
      if (
        typeof codigo !== 'string' ||
        !CODIGO.test(codigo) ||
        typeof envelope !== 'string' ||
        envelope.length > LIMITE_ENVELOPE ||
        !ENVELOPE_PACIENTE.test(envelope)
      ) {
        recusados.push(id);
        continue;
      }
      // O mesmo envio de novo (a resposta se perdeu): já está guardado.
      if (b.exec('SELECT 1 FROM caixa WHERE id = ?', id).length) {
        aceitos.push(id);
        continue;
      }
      if (pendentes(b, codigo, 'paciente') >= MAX_PARA_PACIENTE) continue;
      b.exec(
        "INSERT INTO caixa (id, codigo, para, envelope, criado_em) VALUES (?, ?, 'paciente', ?, ?)",
        id,
        codigo,
        envelope,
        agora,
      );
      aceitos.push(id);
      contar(b, 'caixa_para_paciente', agora);
    }
  const respostas = b.exec(
    `SELECT id, codigo, envelope FROM caixa WHERE para = 'psicologa' ORDER BY criado_em LIMIT 50`,
  ) as { id: string; codigo: string; envelope: string }[];
  return { aceitos, recusados, respostas };
}

export type CaixaDoPaciente =
  | { existe: false }
  | {
      existe: true;
      /** Nome e título como na página pública (para a lista e a pasta dos PDFs). */
      nome: string;
      titulo: string;
      /** Para selar a chave do paciente (K1) para esta agenda. */
      chaveCaixa: string;
      envelopes: { id: string; envelope: string }[];
    };

/** O que espera este paciente nesta agenda (só os envelopes do código dele). */
function caixaDoPaciente(
  b: Banco,
  linha: Linha | null,
  codigo: string,
  agora: number,
): CaixaDoPaciente {
  if (!linha) return { existe: false };
  limparCaixa(b, agora);
  const pub = linha.publicacao
    ? (JSON.parse(linha.publicacao) as Omit<Publicacao, 'mascara'>)
    : null;
  const envelopes = b.exec(
    `SELECT id, envelope FROM caixa WHERE codigo = ? AND para = 'paciente'
     ORDER BY criado_em LIMIT ?`,
    codigo,
    MAX_PARA_PACIENTE,
  ) as { id: string; envelope: string }[];
  contar(b, 'caixa_visitas', agora);
  return {
    existe: true,
    nome: pub?.perfil.nome ?? linha.apelido,
    titulo: pub?.perfil.titulo ?? 'Psicóloga',
    chaveCaixa: linha.chave_caixa,
    envelopes,
  };
}

/** O paciente deixa respostas e a chave dele, e apaga o que já guardou no Drive dele. */
function depositarDoPaciente(
  b: Banco,
  linha: Linha | null,
  codigo: string,
  d: Record<string, unknown>,
  agora: number,
): { ok: true; guardados: number } {
  if (!linha) throw new ErroAgenda('sem_agenda', 'Agenda não encontrada.', 404);
  limparCaixa(b, agora);
  if (Array.isArray(d.apagar))
    for (const id of d.apagar.slice(0, MAX_PARA_PACIENTE))
      if (typeof id === 'string' && ID_CAIXA.test(id))
        b.exec("DELETE FROM caixa WHERE id = ? AND codigo = ? AND para = 'paciente'", id, codigo);
  let guardados = 0;
  const lista = Array.isArray(d.envelopes) ? d.envelopes : [];
  if (lista.length > MAX_DEPOSITO)
    throw new ErroAgenda('grande', 'Muitos documentos de uma vez.', 413);
  for (const e of lista) {
    const { id, envelope } = (e ?? {}) as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      !ID_CAIXA.test(id) ||
      typeof envelope !== 'string' ||
      envelope.length > LIMITE_ENVELOPE ||
      !ENVELOPE_PSICOLOGA.test(envelope)
    )
      throw new ErroAgenda('invalido', 'Documento inválido.');
    if (b.exec('SELECT 1 FROM caixa WHERE id = ?', id).length) continue;
    if (pendentes(b, codigo, 'psicologa') >= MAX_PARA_PSICOLOGA)
      throw new ErroAgenda(
        'cheia',
        'Você já mandou muitos documentos que ainda não foram abertos. Tente de novo depois.',
        429,
      );
    b.exec(
      "INSERT INTO caixa (id, codigo, para, envelope, criado_em) VALUES (?, ?, 'psicologa', ?, ?)",
      id,
      codigo,
      envelope,
      agora,
    );
    guardados++;
    contar(b, 'caixa_para_psicologa', agora);
  }
  return { ok: true, guardados };
}
