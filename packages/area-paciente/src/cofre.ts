// O cofre do paciente (ADR 0029): a chave dele e a lista das psicólogas, guardados na pasta do app
// no Drive/OneDrive DELE. O nosso servidor nunca vê esta lista: cada agenda só conhece o próprio
// código do paciente (HMAC com sal por agenda, ADR 0028).
//
// Ligar a uma psicóloga nunca impede ligar a outra (pedido do Bruno, 15/11): a lista só cresce, e
// cada entrada é independente.
import {
  type CartaParaPaciente,
  ErroEnvelope,
  lerCarta,
  type PedidoLink,
  type ValorEnvelope,
} from '@psixia/core';
import {
  type ChavesPaciente,
  chavePublicaValida,
  novasChavesPaciente,
} from '@psixia/crypto/envelope';

/** Nome do arquivo na pasta do app (escondida no Google; "Aplicativos/Psixia" no OneDrive). */
export const ARQUIVO_COFRE = 'psixia-paciente.json';
/** Teto da lista (proteção contra arquivo estragado; ninguém se trata com 100 psicólogas). */
export const MAXIMO_PSICOLOGAS = 100;
/** Itens liberados guardados por psicóloga (proteção contra arquivo estragado). */
export const MAXIMO_ITENS = 100;
/** Envios já lidos que o cofre lembra (o mesmo envelope lido duas vezes conta uma). */
const MAXIMO_VISTOS = 300;

/** Um item que a psicóloga liberou (o pedido do 0026, sem o link), esperando resposta. */
export type ItemLiberado = {
  pedido: PedidoLink;
  /** "Meu cadastro": o que já está na ficha, para vir preenchido. */
  valores?: Record<string, ValorEnvelope>;
  recebidoEm: string;
};

export type PsicologaDoPaciente = {
  /** Apelido da agenda dela (ADR 0028): o endereço da caixa de passagem. */
  agenda: string;
  /** Nome como aparece na agenda pública, para a lista e a pasta dos PDFs. */
  nome: string;
  /** Quando entrou na lista (ISO). */
  desde: string;
  /** Já chegou alguma carta dela (a área está ligada). Antes disso, a página manda a chave. */
  ligada?: boolean;
  /** Ela desligou a área deste paciente (ISO). */
  desligadaEm?: string;
  /** Última vez que a chave foi mandada para a caixa da agenda dela (ISO). */
  chaveEnviadaEm?: string;
  /** O que ela liberou e ainda está aberto. */
  itens?: ItemLiberado[];
  /** Envios já lidos (ids aleatórios de dentro do envelope). */
  vistos?: string[];
};

export type CofrePaciente = {
  v: 1;
  chaves: ChavesPaciente;
  psicologas: PsicologaDoPaciente[];
};

const APELIDO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const B64 = /^[A-Za-z0-9_-]{43}$/;

const ehObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const curto = (x: unknown, max: number) =>
  typeof x === 'string' ? x.replaceAll(String.fromCharCode(0), '').trim().slice(0, max) : '';

/** Confere o cofre lido do Drive. `null` se não serve (aí a página pede para criar de novo). */
export async function lerCofre(x: unknown): Promise<CofrePaciente | null> {
  if (!ehObjeto(x) || x.v !== 1 || !ehObjeto(x.chaves)) return null;
  const { publica, privada } = x.chaves;
  if (!(await chavePublicaValida(publica)) || typeof privada !== 'string' || !B64.test(privada))
    return null;
  const vistas = new Set<string>();
  const psicologas: PsicologaDoPaciente[] = [];
  for (const p of Array.isArray(x.psicologas) ? x.psicologas : []) {
    if (!ehObjeto(p) || typeof p.agenda !== 'string' || !APELIDO.test(p.agenda)) continue;
    if (vistas.has(p.agenda) || psicologas.length >= MAXIMO_PSICOLOGAS) continue;
    vistas.add(p.agenda);
    const desde = dataOuVazio(p.desde);
    const entrada: PsicologaDoPaciente = {
      agenda: p.agenda,
      nome: curto(p.nome, 200) || p.agenda,
      desde,
    };
    if (p.ligada === true) entrada.ligada = true;
    if (dataOuVazio(p.desligadaEm)) entrada.desligadaEm = p.desligadaEm as string;
    if (dataOuVazio(p.chaveEnviadaEm)) entrada.chaveEnviadaEm = p.chaveEnviadaEm as string;
    const itens = lerItens(p.itens);
    if (itens.length) entrada.itens = itens;
    const vistos = (Array.isArray(p.vistos) ? p.vistos : [])
      .filter((v): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v))
      .slice(-MAXIMO_VISTOS);
    if (vistos.length) entrada.vistos = vistos;
    psicologas.push(entrada);
  }
  return { v: 1, chaves: { publica: publica as string, privada }, psicologas };
}

const dataOuVazio = (x: unknown) =>
  typeof x === 'string' && !Number.isNaN(Date.parse(x)) ? x : '';

/** Os itens guardados passam pela mesma conferência da carta (o arquivo pode ter sido mexido). */
function lerItens(x: unknown): ItemLiberado[] {
  const itens: ItemLiberado[] = [];
  const ids = new Set<string>();
  for (const i of Array.isArray(x) ? x : []) {
    if (!ehObjeto(i) || itens.length >= MAXIMO_ITENS) continue;
    try {
      const c = lerCarta({ tipo: 'liberar', pedido: i.pedido, valores: i.valores });
      if (c.tipo !== 'liberar' || ids.has(c.pedido.id)) continue;
      ids.add(c.pedido.id);
      itens.push({
        pedido: c.pedido,
        ...(c.valores ? { valores: c.valores } : {}),
        recebidoEm: dataOuVazio(i.recebidoEm) || new Date(0).toISOString(),
      });
    } catch (e) {
      if (!(e instanceof ErroEnvelope)) throw e;
    }
  }
  return itens;
}

export async function novoCofre(): Promise<CofrePaciente> {
  return { v: 1, chaves: await novasChavesPaciente(), psicologas: [] };
}

/**
 * Soma uma psicóloga à lista (ao abrir a agenda dela com login, ou ao aceitar o convite). Se já
 * está, só atualiza o nome. Devolve um cofre novo e se mudou algo (para só gravar quando mudar).
 */
export function adicionarPsicologa(
  cofre: CofrePaciente,
  p: { agenda: string; nome: string },
  agora = new Date(),
): { cofre: CofrePaciente; mudou: boolean } {
  if (!APELIDO.test(p.agenda)) throw new Error('Agenda inválida.');
  const nome = curto(p.nome, 200) || p.agenda;
  const ja = cofre.psicologas.find((x) => x.agenda === p.agenda);
  if (ja) {
    if (ja.nome === nome) return { cofre, mudou: false };
    return {
      cofre: {
        ...cofre,
        psicologas: cofre.psicologas.map((x) => (x.agenda === p.agenda ? { ...x, nome } : x)),
      },
      mudou: true,
    };
  }
  if (cofre.psicologas.length >= MAXIMO_PSICOLOGAS) throw new Error('Lista de psicólogas cheia.');
  return {
    cofre: {
      ...cofre,
      psicologas: [...cofre.psicologas, { agenda: p.agenda, nome, desde: agora.toISOString() }],
    },
    mudou: true,
  };
}

/** Uma psicóloga só: a página vai direto para ela. Mais de uma: a pessoa escolhe. */
export function psicologaDireta(cofre: CofrePaciente): PsicologaDoPaciente | null {
  return cofre.psicologas.length === 1 ? (cofre.psicologas[0] ?? null) : null;
}

/**
 * Aplica uma carta que chegou da psicóloga (já aberta e conferida com `lerCarta`). `envio` é o id
 * aleatório de dentro do envelope: a mesma carta lida duas vezes conta uma. Devolve um cofre novo.
 */
export function aplicarCarta(
  cofre: CofrePaciente,
  agenda: string,
  carta: CartaParaPaciente,
  envio: string,
  agora = new Date(),
): CofrePaciente {
  const p = cofre.psicologas.find((x) => x.agenda === agenda);
  if (!p || p.vistos?.includes(envio)) return cofre;
  const nova: PsicologaDoPaciente = {
    ...p,
    ligada: true,
    vistos: [...(p.vistos ?? []), envio].slice(-MAXIMO_VISTOS),
  };
  const itens = p.itens ?? [];
  if (carta.tipo === 'liberar') {
    delete nova.desligadaEm;
    // "Meu cadastro" é um só: o novo substitui o anterior.
    const resto = itens.filter(
      (i) =>
        i.pedido.id !== carta.pedido.id &&
        !(i.pedido.conteudo.tipo === 'cadastro' && i.pedido.titulo === carta.pedido.titulo),
    );
    nova.itens = [
      ...resto,
      {
        pedido: carta.pedido,
        ...(carta.valores ? { valores: carta.valores } : {}),
        recebidoEm: agora.toISOString(),
      },
    ].slice(-MAXIMO_ITENS);
  } else if (carta.tipo === 'recolher') {
    nova.itens = itens.filter((i) => i.pedido.id !== carta.pedidoId);
  } else {
    nova.desligadaEm = agora.toISOString();
    nova.itens = [];
  }
  if (!nova.itens?.length) delete nova.itens;
  return { ...cofre, psicologas: cofre.psicologas.map((x) => (x.agenda === agenda ? nova : x)) };
}

/** Depois de responder: o item sai da lista (o diário fica aberto até ela fechar). */
export function itemRespondido(
  cofre: CofrePaciente,
  agenda: string,
  pedidoId: string,
): CofrePaciente {
  return {
    ...cofre,
    psicologas: cofre.psicologas.map((p) => {
      if (p.agenda !== agenda || !p.itens) return p;
      const itens = p.itens.filter(
        (i) => i.pedido.id !== pedidoId || i.pedido.conteudo.tipo === 'diario',
      );
      const nova: PsicologaDoPaciente = { ...p, itens };
      if (!itens.length) delete nova.itens;
      return nova;
    }),
  };
}

/** Marca que a chave foi mandada para a caixa da agenda dela (a página manda de novo 1 vez/dia). */
export function chaveEnviada(
  cofre: CofrePaciente,
  agenda: string,
  agora = new Date(),
): CofrePaciente {
  return {
    ...cofre,
    psicologas: cofre.psicologas.map((p) =>
      p.agenda === agenda ? { ...p, chaveEnviadaEm: agora.toISOString() } : p,
    ),
  };
}

/** Ainda sem nenhuma carta dela e sem mandar a chave hoje: hora de mandar (de novo). */
export function precisaMandarChave(p: PsicologaDoPaciente, agora = new Date()): boolean {
  if (p.ligada || p.desligadaEm) return false;
  if (!p.chaveEnviadaEm) return true;
  return agora.getTime() - Date.parse(p.chaveEnviadaEm) > 20 * 3_600_000;
}
