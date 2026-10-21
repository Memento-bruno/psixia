// Chave mestra do suporte (decisão do Bruno, 2026-10-21): um par X25519 gerado no computador do
// Bruno, sem internet. O app leva só a parte pública e tranca nela (caixa selada) uma cópia da chave
// dos dados de cada consultório. Quem perdeu a senha e o kit manda ao suporte só o cofre (não os
// dados); o suporte abre a cópia com a parte secreta e devolve um cofre com uma senha provisória.
//
// A parte secreta são 24 palavras (as mesmas do kit, BIP39 em português) para guardar em papel, e um
// arquivo protegido por uma senha do suporte (Argon2id) para o uso no dia a dia da recuperação.
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/portuguese.js';
import sodium from 'libsodium-wrappers-sumo';
import {
  ARGON2_PADRAO,
  abrirCofre,
  type Cofre,
  cofreDaChave,
  type ParametrosArgon2,
} from './index';
import { KitInvalido, lerPalavras } from './kit';

const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.URLSAFE_NO_PADDING);
const deB64 = (s: string) => sodium.from_base64(s, sodium.base64_variants.URLSAFE_NO_PADDING);

/** O que o app guarda no cofre: a chave dos dados selada para a chave mestra. */
export type CopiaMestra = { id: string; selada: string };

/** O arquivo da parte secreta, protegido pela senha do suporte. */
export type ArquivoChaveMestra = {
  tipo: 'psieasy-chave-mestra';
  versao: 1;
  publica: string;
  cofre: Cofre;
};

export class ChaveMestraErrada extends Error {
  constructor() {
    super('Esta chave mestra não abre este cofre.');
    this.name = 'ChaveMestraErrada';
  }
}

/** Identificador curto da chave pública: o app sabe se a cópia foi feita com a chave atual. */
export function idDaMestra(publica: string): string {
  return sodium.to_hex(sodium.crypto_generichash(16, deB64(publica), null));
}

function publicaDe(privada: Uint8Array): string {
  return b64(sodium.crypto_scalarmult_base(privada));
}

/** Gera a chave mestra: palavras para o papel, parte pública para o app e a secreta. */
export async function gerarChaveMestra(): Promise<{
  palavras: string[];
  publica: string;
  privada: Uint8Array;
}> {
  await sodium.ready;
  const privada = sodium.randombytes_buf(32);
  return {
    palavras: entropyToMnemonic(privada, wordlist).split(' '),
    publica: publicaDe(privada),
    privada,
  };
}

/** A parte secreta a partir das 24 palavras do papel. */
export async function chaveMestraDasPalavras(texto: string) {
  await sodium.ready;
  const frase = lerPalavras(texto).join(' ');
  if (!validateMnemonic(frase, wordlist)) {
    throw new KitInvalido('As palavras não conferem. Confira a ordem e a grafia.');
  }
  const privada = mnemonicToEntropy(frase, wordlist);
  return { privada, publica: publicaDe(privada) };
}

export async function protegerChaveMestra(
  privada: Uint8Array,
  senha: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<ArquivoChaveMestra> {
  await sodium.ready;
  return {
    tipo: 'psieasy-chave-mestra',
    versao: 1,
    publica: publicaDe(privada),
    cofre: await cofreDaChave(privada, senha, p),
  };
}

/** Abre o arquivo da chave mestra com a senha do suporte. Senha errada: `SenhaErrada`. */
export async function abrirArquivoChaveMestra(arquivo: ArquivoChaveMestra, senha: string) {
  const privada = await abrirCofre(arquivo.cofre, senha);
  return { privada, publica: arquivo.publica };
}

export async function copiaParaMestra(
  publica: string,
  chaveDados: Uint8Array,
): Promise<CopiaMestra> {
  await sodium.ready;
  return {
    id: idDaMestra(publica),
    selada: b64(sodium.crypto_box_seal(chaveDados, deB64(publica))),
  };
}

export async function abrirCopiaMestra(
  copia: CopiaMestra,
  mestra: { privada: Uint8Array; publica: string },
): Promise<Uint8Array> {
  await sodium.ready;
  if (copia.id !== idDaMestra(mestra.publica)) throw new ChaveMestraErrada();
  try {
    return sodium.crypto_box_seal_open(deB64(copia.selada), deB64(mestra.publica), mestra.privada);
  } catch {
    throw new ChaveMestraErrada();
  }
}

// O caminho da recuperação: o app (bloqueado) faz o pedido, que leva só a cópia selada (nada de
// dados de pacientes). O suporte abre a cópia e devolve a chave dos dados embrulhada numa senha
// provisória, que ele passa por outro canal (telefone). Sem a senha provisória, a resposta não serve.

export type PedidoRecuperacao = {
  tipo: 'psieasy-pedido-recuperacao';
  versao: 1;
  criadoEm: string;
  copia: CopiaMestra;
};

export type RespostaRecuperacao = {
  tipo: 'psieasy-recuperacao';
  versao: 1;
  criadoEm: string;
  cofre: Cofre;
};

export class ArquivoErrado extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'ArquivoErrado';
  }
}

function lerJson<T extends { tipo: string; versao: number }>(
  texto: string,
  tipo: T['tipo'],
  motivo: string,
): T {
  let j: T;
  try {
    j = JSON.parse(texto) as T;
  } catch {
    throw new ArquivoErrado(motivo);
  }
  if (j?.tipo !== tipo || j.versao !== 1) throw new ArquivoErrado(motivo);
  return j;
}

export function montarPedido(copia: CopiaMestra, agora = new Date()): string {
  const pedido: PedidoRecuperacao = {
    tipo: 'psieasy-pedido-recuperacao',
    versao: 1,
    criadoEm: agora.toISOString(),
    copia,
  };
  return JSON.stringify(pedido, null, 2);
}

export function lerPedido(texto: string): PedidoRecuperacao {
  return lerJson<PedidoRecuperacao>(
    texto,
    'psieasy-pedido-recuperacao',
    'Este não é um pedido de recuperação do PsiEasy.',
  );
}

/** Lado do suporte: abre a cópia e embrulha a chave dos dados na senha provisória. */
export async function responderPedido(
  pedido: PedidoRecuperacao,
  mestra: { privada: Uint8Array; publica: string },
  senhaProvisoria: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
  agora = new Date(),
): Promise<string> {
  const chave = await abrirCopiaMestra(pedido.copia, mestra);
  try {
    const resposta: RespostaRecuperacao = {
      tipo: 'psieasy-recuperacao',
      versao: 1,
      criadoEm: agora.toISOString(),
      cofre: await cofreDaChave(chave, senhaProvisoria, p),
    };
    return JSON.stringify(resposta, null, 2);
  } finally {
    sodium.memzero(chave);
  }
}

/** Lado do app: a chave dos dados que veio do suporte. Senha errada: `SenhaErrada`. */
export async function abrirResposta(texto: string, senhaProvisoria: string): Promise<Uint8Array> {
  const r = lerJson<RespostaRecuperacao>(
    texto,
    'psieasy-recuperacao',
    'Este não é o arquivo de recuperação do suporte.',
  );
  return abrirCofre(r.cofre, senhaProvisoria);
}

/** Senha provisória fácil de ditar por telefone: três palavras da lista e um número. */
export async function sugerirSenhaProvisoria(): Promise<string> {
  await sodium.ready;
  const palavras = Array.from({ length: 3 }, () => wordlist[sodium.randombytes_uniform(2048)]);
  return `${palavras.join('-')}-${10 + sodium.randombytes_uniform(90)}`;
}
