// Kit de recuperação: 24 palavras (padrão BIP39, lista em português, 256 bits de acaso) que abrem
// os dados quando a senha se perde. As palavras não passam pelo Argon2id: já têm acaso de sobra
// (2^256), então nenhuma tentativa de adivinhar chega perto. Delas sai a CHAVE DO KIT (BLAKE2b),
// que embrulha a chave dos dados (aparelho sem sincronização) ou a chave do consultório.
import { entropyToMnemonic, mnemonicToEntropy, validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/portuguese.js';
import sodium from 'libsodium-wrappers-sumo';

export const PALAVRAS_DO_KIT = 24;

export class KitInvalido extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'KitInvalido';
  }
}

const CONTEXTO = 'psieasy.kit.v1';

function chaveDaEntropia(entropia: Uint8Array): Uint8Array {
  return sodium.crypto_generichash(32, entropia, sodium.from_string(CONTEXTO));
}

/** Kit novo: as palavras (para a psicóloga guardar) e a chave que sai delas. */
export async function novoKit(): Promise<{ palavras: string[]; chave: Uint8Array }> {
  await sodium.ready;
  const entropia = sodium.randombytes_buf(32);
  const palavras = entropyToMnemonic(entropia, wordlist).split(' ');
  const chave = chaveDaEntropia(entropia);
  sodium.memzero(entropia);
  return { palavras, chave };
}

/** Separa e normaliza o que foi digitado: minúsculas, sem acento, espaços ou quebras de linha. */
export function lerPalavras(texto: string): string[] {
  return texto
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\d+[.)]?/g, ' ')
    .split(/[^a-z]+/)
    .filter(Boolean);
}

/** A chave do kit a partir das palavras digitadas. Erro claro quando alguma não confere. */
export async function chaveDoKit(texto: string): Promise<Uint8Array> {
  await sodium.ready;
  const palavras = lerPalavras(texto);
  if (palavras.length !== PALAVRAS_DO_KIT) {
    throw new KitInvalido(
      `O kit tem ${PALAVRAS_DO_KIT} palavras; foram digitadas ${palavras.length}.`,
    );
  }
  const desconhecida = palavras.findIndex((p) => !wordlist.includes(p));
  if (desconhecida >= 0) {
    throw new KitInvalido(
      `A palavra ${desconhecida + 1} ("${palavras[desconhecida]}") não é do kit. Confira a grafia.`,
    );
  }
  const frase = palavras.join(' ');
  if (!validateMnemonic(frase, wordlist)) {
    throw new KitInvalido('As palavras não conferem. Confira a ordem e se nenhuma foi trocada.');
  }
  const entropia = mnemonicToEntropy(frase, wordlist);
  const chave = chaveDaEntropia(entropia);
  sodium.memzero(entropia);
  return chave;
}
