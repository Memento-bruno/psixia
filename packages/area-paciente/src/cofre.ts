// O cofre do paciente (ADR 0029): a chave dele e a lista das psicólogas, guardados na pasta do app
// no Drive/OneDrive DELE. O nosso servidor nunca vê esta lista: cada agenda só conhece o próprio
// código do paciente (HMAC com sal por agenda, ADR 0028).
//
// Ligar a uma psicóloga nunca impede ligar a outra (pedido do Bruno, 15/11): a lista só cresce, e
// cada entrada é independente.
import {
  type ChavesPaciente,
  chavePublicaValida,
  novasChavesPaciente,
} from '@psixia/crypto/envelope';

/** Nome do arquivo na pasta do app (escondida no Google; "Aplicativos/Psixia" no OneDrive). */
export const ARQUIVO_COFRE = 'psixia-paciente.json';
/** Teto da lista (proteção contra arquivo estragado; ninguém se trata com 100 psicólogas). */
export const MAXIMO_PSICOLOGAS = 100;

export type PsicologaDoPaciente = {
  /** Apelido da agenda dela (ADR 0028): o endereço da caixa de passagem. */
  agenda: string;
  /** Nome como aparece na agenda pública, para a lista e a pasta dos PDFs. */
  nome: string;
  /** Quando entrou na lista (ISO). */
  desde: string;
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
    const desde = typeof p.desde === 'string' && !Number.isNaN(Date.parse(p.desde)) ? p.desde : '';
    psicologas.push({ agenda: p.agenda, nome: curto(p.nome, 200) || p.agenda, desde });
  }
  return { v: 1, chaves: { publica: publica as string, privada }, psicologas };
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
