// Arquivo de backup do PsiEasy 2 (`.psieasy`). Leva o banco inteiro cifrado com a chave dos dados
// (XChaCha20-Poly1305) e o cofre que embrulha essa chave com a senha. Sem a senha, o arquivo é
// inútil; com ela, o backup abre em qualquer aparelho, mesmo que o app de lá nunca tenha existido.
//
// Formato:  "PSIEASY-BACKUP\n" | tamanho do cabeçalho (4 bytes, big-endian) | cabeçalho JSON | dados
// O cabeçalho não é segredo (versão, data, cofre, nonce), mas entra como dado associado na cifra:
// mexer em qualquer byte dele faz o backup recusar abrir.
import sodium from 'libsodium-wrappers-sumo';
import { abrirCofre, type Cofre } from './index';

const MAGICA = new TextEncoder().encode('PSIEASY-BACKUP\n');

export type CabecalhoBackup = {
  versao: 1;
  /** ISO, hora em que o backup foi feito. */
  criadoEm: string;
  cofre: Cofre;
  /** Nonce da cifra dos dados, em base64. */
  nonce: string;
};

export class BackupInvalido extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = 'BackupInvalido';
  }
}

const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.ORIGINAL);
const deB64 = (s: string) => sodium.from_base64(s, sodium.base64_variants.ORIGINAL);

/** Monta o arquivo. `chaveDados` é a chave que o `cofre` embrulha. */
export async function montarBackup(
  cofre: Cofre,
  chaveDados: Uint8Array,
  banco: Uint8Array,
  agora = new Date(),
): Promise<Uint8Array> {
  await sodium.ready;
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const cabecalho: CabecalhoBackup = {
    versao: 1,
    criadoEm: agora.toISOString(),
    cofre,
    nonce: b64(nonce),
  };
  const json = new TextEncoder().encode(JSON.stringify(cabecalho));
  const cifrado = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    banco,
    json,
    null,
    nonce,
    chaveDados,
  );
  const arquivo = new Uint8Array(MAGICA.length + 4 + json.length + cifrado.length);
  arquivo.set(MAGICA);
  new DataView(arquivo.buffer).setUint32(MAGICA.length, json.length);
  arquivo.set(json, MAGICA.length + 4);
  arquivo.set(cifrado, MAGICA.length + 4 + json.length);
  return arquivo;
}

/** Lê só o cabeçalho (para mostrar a data antes de pedir a senha). */
export function lerCabecalhoBackup(arquivo: Uint8Array): {
  cabecalho: CabecalhoBackup;
  json: Uint8Array;
  cifrado: Uint8Array;
} {
  const inicio = MAGICA.length + 4;
  if (arquivo.length < inicio || !MAGICA.every((b, i) => arquivo[i] === b)) {
    throw new BackupInvalido('Este arquivo não é um backup do PsiEasy 2.');
  }
  const tamanho = new DataView(arquivo.buffer, arquivo.byteOffset).getUint32(MAGICA.length);
  if (inicio + tamanho > arquivo.length) throw new BackupInvalido('O backup está incompleto.');
  const json = arquivo.subarray(inicio, inicio + tamanho);
  let cabecalho: CabecalhoBackup;
  try {
    cabecalho = JSON.parse(new TextDecoder().decode(json)) as CabecalhoBackup;
  } catch {
    throw new BackupInvalido('O backup está danificado.');
  }
  if (cabecalho.versao !== 1) {
    throw new BackupInvalido('Backup de uma versão mais nova do app. Atualize o PsiEasy.');
  }
  return { cabecalho, json, cifrado: arquivo.subarray(inicio + tamanho) };
}

/**
 * Abre o backup com a senha que valia quando ele foi feito. Devolve o banco (bytes do SQLite), o
 * cofre e a chave dos dados, para o banco restaurado continuar com a mesma senha.
 * Senha errada: `SenhaErrada` (do cofre). Arquivo alterado: `BackupInvalido`.
 */
export async function abrirBackup(
  arquivo: Uint8Array,
  senha: string,
): Promise<{ banco: Uint8Array; cofre: Cofre; chaveDados: Uint8Array; criadoEm: string }> {
  await sodium.ready;
  const { cabecalho } = lerCabecalhoBackup(arquivo);
  const chaveDados = await abrirCofre(cabecalho.cofre, senha);
  return { ...abrirBackupComChave(arquivo, chaveDados), chaveDados };
}

/**
 * Abre o backup com a chave dos dados já em mãos (veio do suporte, pela chave mestra). Chave de
 * outro consultório ou arquivo alterado: `BackupInvalido`. A chave é apagada se não abrir.
 */
export function abrirBackupComChave(
  arquivo: Uint8Array,
  chaveDados: Uint8Array,
): { banco: Uint8Array; cofre: Cofre; criadoEm: string } {
  const { cabecalho, json, cifrado } = lerCabecalhoBackup(arquivo);
  try {
    const banco = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      cifrado,
      json,
      deB64(cabecalho.nonce),
      chaveDados,
    );
    return { banco, cofre: cabecalho.cofre, criadoEm: cabecalho.criadoEm };
  } catch {
    sodium.memzero(chaveDados);
    throw new BackupInvalido('O backup foi alterado ou está danificado.');
  }
}
