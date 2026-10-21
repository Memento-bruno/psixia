// Arquivos que o PsiEasy grava na pasta do app na nuvem (ADR 0009). Todos são gravados uma vez e
// nunca reescritos, e cada aparelho só grava os próprios: não existe disputa de escrita.
//
//   v1/cofres/<chave>/<ms>.json          a chave da sincronização embrulhada pela senha (não é segredo)
//   v1/chaves/<chave>/<aparelho>.bin     a chave nova, selada para cada aparelho, depois de desligar um
//   v1/retratos/<chave>/<carimbo>.bin    o banco inteiro cifrado, para um aparelho novo começar
//   v1/alteracoes/<aparelho>/<nº>-<chave>.bin   pacotes de alterações de cada aparelho
//
// Pacotes e retratos vão comprimidos (gzip) e cifrados com XChaCha20-Poly1305; o caminho do arquivo
// é o dado associado, então trocar um arquivo de lugar ou mexer em um byte faz a abertura falhar.
import type { Cofre } from '@psieasy/crypto';
import { cifrarCaixa, decifrarCaixa, PacoteInvalido } from '@psieasy/crypto/caixa';
import type { Carimbo } from './hlc';
import type { Alteracao } from './registro';

export const PASTA = {
  cofres: 'v1/cofres/',
  chaves: 'v1/chaves/',
  retratos: 'v1/retratos/',
  alteracoes: 'v1/alteracoes/',
} as const;

const pad = (n: number, t: number) => String(n).padStart(t, '0');

export const caminhoCofre = (chave: string, ms: number) =>
  `${PASTA.cofres}${chave}/${pad(ms, 15)}.json`;
export const caminhoChaveSelada = (chave: string, aparelho: string) =>
  `${PASTA.chaves}${chave}/${aparelho}.bin`;
export const caminhoRetrato = (chave: string, hlc: Carimbo) =>
  `${PASTA.retratos}${chave}/${hlc}.bin`;
export const caminhoPacote = (aparelho: string, seq: number, chave: string) =>
  `${PASTA.alteracoes}${aparelho}/${pad(seq, 10)}-${chave}.bin`;

const RE_PACOTE = /^v1\/alteracoes\/([0-9a-f]{16})\/(\d{10})-([0-9a-f]{16})\.bin$/;
const RE_COFRE = /^v1\/cofres\/([0-9a-f]{16})\/(\d{15})\.json$/;
const RE_RETRATO = /^v1\/retratos\/([0-9a-f]{16})\/(\d{15}-\d{6}-[0-9a-f]{16})\.bin$/;

export function lerCaminhoPacote(c: string) {
  const m = RE_PACOTE.exec(c);
  return m ? { aparelho: m[1] as string, seq: Number(m[2]), chave: m[3] as string } : null;
}
export function lerCaminhoCofre(c: string) {
  const m = RE_COFRE.exec(c);
  return m ? { chave: m[1] as string, ms: Number(m[2]) } : null;
}
export function lerCaminhoRetrato(c: string) {
  const m = RE_RETRATO.exec(c);
  return m ? { chave: m[1] as string, hlc: m[2] as string } : null;
}

/** O que fica em v1/cofres: a chave da sincronização embrulhada pela senha (Argon2id). */
export type ArquivoCofre = {
  versao: 1;
  chave: string;
  criadoEm: string;
  senha: Cofre;
};

async function passar(dados: Uint8Array, t: CompressionStream | DecompressionStream) {
  const fluxo = new Blob([dados as Uint8Array<ArrayBuffer>]).stream().pipeThrough(t);
  return new Uint8Array(await new Response(fluxo).arrayBuffer());
}
const comprimir = (d: Uint8Array) => passar(d, new CompressionStream('gzip'));
const descomprimir = (d: Uint8Array) => passar(d, new DecompressionStream('gzip'));

export async function selarArquivo(chave: Uint8Array, caminho: string, dados: Uint8Array) {
  return cifrarCaixa(chave, caminho, await comprimir(dados));
}

export async function abrirArquivo(chave: Uint8Array, caminho: string, dados: Uint8Array) {
  const claro = decifrarCaixa(chave, caminho, dados);
  try {
    return await descomprimir(claro);
  } catch {
    throw new PacoteInvalido('Conteúdo ilegível');
  }
}

type AlteracaoCompacta = [Carimbo, string, string, string, string | null, Carimbo[]];

export type ConteudoPacote = { v: 1; de: string; seq: number; alteracoes: AlteracaoCompacta[] };

export function montarPacote(de: string, seq: number, lista: readonly Alteracao[]): Uint8Array {
  const conteudo: ConteudoPacote = {
    v: 1,
    de,
    seq,
    alteracoes: lista.map((a) => [a.hlc, a.tabela, a.registro, a.campo, a.valor, a.bases]),
  };
  return new TextEncoder().encode(JSON.stringify(conteudo));
}

export function lerPacote(bytes: Uint8Array, esperado: { aparelho: string; seq: number }) {
  const c = JSON.parse(new TextDecoder().decode(bytes)) as ConteudoPacote;
  if (c.v !== 1 || c.de !== esperado.aparelho || c.seq !== esperado.seq) {
    throw new PacoteInvalido('Pacote não confere com o nome do arquivo');
  }
  return c.alteracoes.map(
    ([hlc, tabela, registro, campo, valor, bases]): Alteracao => ({
      hlc,
      tabela,
      registro,
      campo,
      valor,
      bases,
      aparelho: c.de,
    }),
  );
}

export type CabecalhoRetrato = {
  v: 1;
  de: string;
  /** Maior carimbo que o banco do retrato contém. */
  hlc: Carimbo;
  /** Até que pacote de cada aparelho o retrato já inclui. */
  cursores: Record<string, number>;
  criadoEm: string;
};

export function montarRetrato(cabecalho: CabecalhoRetrato, banco: Uint8Array): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(cabecalho));
  const saida = new Uint8Array(4 + json.length + banco.length);
  new DataView(saida.buffer).setUint32(0, json.length);
  saida.set(json, 4);
  saida.set(banco, 4 + json.length);
  return saida;
}

export function lerRetrato(bytes: Uint8Array): { cabecalho: CabecalhoRetrato; banco: Uint8Array } {
  const tamanho = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  const cabecalho = JSON.parse(
    new TextDecoder().decode(bytes.subarray(4, 4 + tamanho)),
  ) as CabecalhoRetrato;
  if (cabecalho.v !== 1) throw new PacoteInvalido('Retrato de uma versão mais nova do app');
  return { cabecalho, banco: bytes.subarray(4 + tamanho) };
}
