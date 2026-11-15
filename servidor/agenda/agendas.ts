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
};

export type ModoMascara = 'livres_e_bloqueios' | 'so_livres';
export type LinkPublico = { id: string; ativo: boolean };

export type Publicacao = {
  perfil: PerfilPublico;
  modo: ModoMascara;
  /** Antecedência mínima e prazos que a página mostra (as regras públicas). */
  regras: { antecedenciaHoras: number; diasAFrente: number };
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
    },
    modo: p.modo,
    regras: { antecedenciaHoras, diasAFrente },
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
  acao: 'criar' | 'publicar' | 'excluir';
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
      return { ok: true };
    }
    case 'ver':
      return verPublica(b, linha, typeof d.link === 'string' ? d.link : '', agora);
    case 'uso':
      return b.exec('SELECT dia, nome, valor FROM contadores ORDER BY dia, nome');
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

/** O que o visitante pode ver. Nunca o WhatsApp, nunca o modelo da mensagem. */
function verPublica(
  b: Banco,
  linha: Linha | null,
  link: string,
  agora: number,
): VistaPublica | { desligado: true } {
  if (!linha?.publicacao || !linha.mascara_visivel) return { desligado: true };
  const pub = JSON.parse(linha.publicacao) as Omit<Publicacao, 'mascara'>;
  // Sem id é o link principal (o próprio apelido), que também pode ser desligado: id "principal".
  const id = link || 'principal';
  const ligado = pub.links.find((l) => l.id === id)?.ativo ?? id === 'principal';
  if (!ligado) return { desligado: true };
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
    mascara: soFuturo(JSON.parse(mascara) as MascaraPublica, agora),
    validaAte,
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

/** Tira o que já passou: a máscara publicada ontem não mostra horário de ontem. */
export function soFuturo(m: MascaraPublica, agora: number): MascaraPublica {
  const hoje = agoraEmBrasilia(agora);
  const dias = m.dias
    .filter((d) => d.data >= hoje.data)
    .map((d) => (d.data === hoje.data ? { ...d, h: d.h.filter(([min]) => min > hoje.min) } : d))
    .filter((d) => d.h.length);
  return { ...m, dias };
}
