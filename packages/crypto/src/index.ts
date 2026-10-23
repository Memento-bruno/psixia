// Cofre de chaves (plano §4.3, criptografia de envelope). O banco é cifrado com uma CHAVE DOS
// DADOS aleatória de 32 bytes, que nunca muda. A senha não cifra o banco: ela passa pelo Argon2id
// e vira a CHAVE DA SENHA, que só embrulha (cifra) a chave dos dados com XChaCha20-Poly1305.
//
// Por quê: trocar a senha só reembrulha 32 bytes, sem recifrar o banco inteiro; a Fase 3 acrescenta
// outros embrulhos da mesma chave (kit de recuperação, digital) sem mexer no banco.
//
// O cofre em si (sal, parâmetros e a chave embrulhada) não é segredo: sem a senha, é inútil.
import sodium from 'libsodium-wrappers-sumo';
import { SENHA_MINIMA } from './regras';

export { SENHA_MINIMA };

export type ParametrosArgon2 = {
  /** Passadas sobre a memória (mais = mais lento para quem tenta adivinhar a senha). */
  ops: number;
  /** Memória usada, em bytes. */
  mem: number;
};

/**
 * 3 passadas e 64 MiB: em torno de 0,5 a 1 s num celular comum, que o usuário sente só ao abrir.
 * Mais memória que isso derruba o navegador de celulares mais simples.
 */
export const ARGON2_PADRAO: ParametrosArgon2 = { ops: 3, mem: 64 * 1024 * 1024 };

/**
 * Limites para os parâmetros que vêm de um cofre (o da nuvem pode ter sido mexido): memória demais
 * derruba o navegador antes de a senha ser conferida. Os testes usam 1 passada e 8 MiB.
 */
const LIMITES = { ops: [1, 10], mem: [8 * 1024 * 1024, 256 * 1024 * 1024] } as const;

const parametrosAceitos = (p: ParametrosArgon2) =>
  Number.isInteger(p.ops) &&
  Number.isInteger(p.mem) &&
  p.ops >= LIMITES.ops[0] &&
  p.ops <= LIMITES.ops[1] &&
  p.mem >= LIMITES.mem[0] &&
  p.mem <= LIMITES.mem[1];

export type Cofre = {
  versao: 1;
  kdf: { alg: 'argon2id13'; ops: number; mem: number; sal: string };
  /** Nonce + chave dos dados cifrada, em base64. */
  chaveEmbrulhada: string;
  criadoEm: string;
  /**
   * Kit de recuperação (Fase 3). `via: 'dados'`: o kit embrulha a chave dos dados deste aparelho.
   * `via: 'consultorio'`: embrulha a chave do consultório (igual em todos os aparelhos), que por
   * sua vez abre `consultorio` abaixo.
   */
  kit?: { via: 'dados' | 'consultorio'; chaveEmbrulhada: string; criadoEm: string };
  /** A chave dos dados embrulhada pela chave do consultório (aparelho que sincroniza). */
  consultorio?: string;
  /** Desbloqueio por digital, rosto ou Windows Hello (passkey com PRF). */
  passkeys?: { id: string; sal: string; chaveEmbrulhada: string; criadoEm: string }[];
};

export class SenhaErrada extends Error {
  constructor() {
    super('Senha errada');
    this.name = 'SenhaErrada';
  }
}

export async function prontoCripto(): Promise<void> {
  await sodium.ready;
}

const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.ORIGINAL);
const deB64 = (s: string) => sodium.from_base64(s, sodium.base64_variants.ORIGINAL);
const AD = 'psieasy.cofre.v1';

function chaveDaSenha(senha: string, sal: Uint8Array, p: ParametrosArgon2): Uint8Array {
  return sodium.crypto_pwhash(
    sodium.crypto_aead_xchacha20poly1305_ietf_KEYBYTES,
    senha.normalize('NFC'),
    sal,
    p.ops,
    p.mem,
    sodium.crypto_pwhash_ALG_ARGON2ID13,
  );
}

function embrulhar(chaveDados: Uint8Array, senha: string, p: ParametrosArgon2): Cofre {
  const sal = sodium.randombytes_buf(sodium.crypto_pwhash_SALTBYTES);
  const kek = chaveDaSenha(senha, sal, p);
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const cifrada = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    chaveDados,
    AD,
    null,
    nonce,
    kek,
  );
  sodium.memzero(kek);
  const junto = new Uint8Array(nonce.length + cifrada.length);
  junto.set(nonce);
  junto.set(cifrada, nonce.length);
  return {
    versao: 1,
    kdf: { alg: 'argon2id13', ops: p.ops, mem: p.mem, sal: b64(sal) },
    chaveEmbrulhada: b64(junto),
    criadoEm: new Date().toISOString(),
  };
}

function conferirSenha(senha: string): void {
  if ([...senha].length < SENHA_MINIMA) {
    throw new RangeError(`A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres`);
  }
}

/**
 * Cofre para uma chave que já existe (a chave da sincronização, que vem de outro aparelho ou da
 * nuvem). A chave não é apagada: quem chama decide.
 */
export async function cofreDaChave(
  chave: Uint8Array,
  senha: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<Cofre> {
  await sodium.ready;
  conferirSenha(senha);
  return embrulhar(chave, senha, p);
}

/** Cofre novo com uma chave dos dados aleatória. Devolve os dois: guarde o cofre, use a chave. */
export async function criarCofre(
  senha: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<{ cofre: Cofre; chaveDados: Uint8Array }> {
  await sodium.ready;
  conferirSenha(senha);
  const chaveDados = sodium.randombytes_buf(32);
  return { cofre: embrulhar(chaveDados, senha, p), chaveDados };
}

/** Abre o cofre com a senha e devolve a chave dos dados. Senha errada: `SenhaErrada`. */
export async function abrirCofre(cofre: Cofre, senha: string): Promise<Uint8Array> {
  await sodium.ready;
  if (cofre.versao !== 1 || cofre.kdf.alg !== 'argon2id13') {
    throw new Error('Cofre de uma versão que este app não conhece');
  }
  if (!parametrosAceitos(cofre.kdf)) throw new Error('Cofre com parâmetros fora do esperado');
  const kek = chaveDaSenha(senha, deB64(cofre.kdf.sal), cofre.kdf);
  const junto = deB64(cofre.chaveEmbrulhada);
  const n = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      junto.subarray(n),
      AD,
      junto.subarray(0, n),
      kek,
    );
  } catch {
    throw new SenhaErrada();
  } finally {
    sodium.memzero(kek);
  }
}

/** Troca a senha: reembrulha a mesma chave dos dados. O banco não muda; kit e digital continuam. */
export async function trocarSenha(
  cofre: Cofre,
  senhaAtual: string,
  senhaNova: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<Cofre> {
  conferirSenha(senhaNova);
  const chave = await abrirCofre(cofre, senhaAtual);
  try {
    return { ...cofre, ...embrulhar(chave, senhaNova, p) };
  } finally {
    sodium.memzero(chave);
  }
}

/**
 * Nova senha para uma chave dos dados que já está aberta (esqueceu a senha e abriu pelo kit, ou a
 * senha foi trocada em outro aparelho). Kit e digital do cofre continuam.
 */
export async function novaSenhaParaChave(
  cofre: Cofre,
  chaveDados: Uint8Array,
  senhaNova: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<Cofre> {
  await sodium.ready;
  conferirSenha(senhaNova);
  return { ...cofre, ...embrulhar(chaveDados, senhaNova, p) };
}

/** Chave em hexadecimal, como o `PRAGMA hexkey` do SQLite3MC espera. */
export function hex(bytes: Uint8Array): string {
  return sodium.to_hex(bytes);
}

/** Apaga a chave da memória (melhor esforço; o JavaScript pode ter feito cópias). */
export function esquecer(bytes: Uint8Array): void {
  sodium.memzero(bytes);
}
