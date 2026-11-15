// Peças de cifra da sincronização (ADR 0009), todas do libsodium:
// - caixa simétrica (XChaCha20-Poly1305) para os pacotes e retratos que vão à nuvem. O "dado
//   associado" (o caminho do arquivo) não é segredo, mas entra na conta: trocar um pacote de lugar
//   ou mexer em um byte faz a abertura falhar;
// - caixa selada (X25519) para entregar a chave nova da sincronização a cada aparelho depois que um
//   aparelho perdido é desligado: só quem tem a chave privada daquele aparelho abre.
import sodium from 'libsodium-wrappers-sumo';

export class PacoteInvalido extends Error {
  constructor(motivo = 'Pacote adulterado, trocado de lugar ou de outra chave') {
    super(motivo);
    this.name = 'PacoteInvalido';
  }
}

export async function prontoCaixa(): Promise<void> {
  await sodium.ready;
}

export function aleatorio(bytes: number): Uint8Array {
  return sodium.randombytes_buf(bytes);
}

const ad = (dado: string | Uint8Array) =>
  typeof dado === 'string' ? sodium.from_string(dado) : dado;

/** nonce (24 bytes) | texto cifrado com etiqueta. */
export function cifrarCaixa(chave: Uint8Array, associado: string, dados: Uint8Array): Uint8Array {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const cifrado = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    dados,
    ad(associado),
    null,
    nonce,
    chave,
  );
  const saida = new Uint8Array(nonce.length + cifrado.length);
  saida.set(nonce);
  saida.set(cifrado, nonce.length);
  return saida;
}

/** Lança `PacoteInvalido` se o pacote foi alterado, renomeado ou cifrado com outra chave. */
export function decifrarCaixa(
  chave: Uint8Array,
  associado: string,
  pacote: Uint8Array,
): Uint8Array {
  const n = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  if (pacote.length < n + sodium.crypto_aead_xchacha20poly1305_ietf_ABYTES) {
    throw new PacoteInvalido('Pacote incompleto');
  }
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      pacote.subarray(n),
      ad(associado),
      pacote.subarray(0, n),
      chave,
    );
  } catch {
    throw new PacoteInvalido();
  }
}

export type ParDeChaves = { publica: Uint8Array; privada: Uint8Array };

export function novoParDeChaves(): ParDeChaves {
  const par = sodium.crypto_box_keypair();
  return { publica: par.publicKey, privada: par.privateKey };
}

export function selar(publica: Uint8Array, dados: Uint8Array): Uint8Array {
  return sodium.crypto_box_seal(dados, publica);
}

export function abrirSelado(par: ParDeChaves, selado: Uint8Array): Uint8Array {
  try {
    return sodium.crypto_box_seal_open(selado, par.publica, par.privada);
  } catch {
    throw new PacoteInvalido('Chave selada para outro aparelho ou alterada');
  }
}

/**
 * Par de chaves Ed25519 (agenda pública, ADR 0028): a privada fica no banco cifrado da psicóloga e
 * assina cada publicação; o servidor só conhece a pública e confere com o WebCrypto.
 */
export function novoParAssinatura(): ParDeChaves {
  const par = sodium.crypto_sign_keypair();
  return { publica: par.publicKey, privada: par.privateKey };
}

export function assinar(privada: Uint8Array, mensagem: string): Uint8Array {
  return sodium.crypto_sign_detached(sodium.from_string(mensagem), privada);
}

export function assinaturaConfere(publica: Uint8Array, mensagem: string, s: Uint8Array): boolean {
  try {
    return sodium.crypto_sign_verify_detached(s, sodium.from_string(mensagem), publica);
  } catch {
    return false;
  }
}

export const paraBase64 = (b: Uint8Array) =>
  sodium.to_base64(b, sodium.base64_variants.URLSAFE_NO_PADDING);
export const deBase64 = (s: string) =>
  sodium.from_base64(s, sodium.base64_variants.URLSAFE_NO_PADDING);

/**
 * Selo (BLAKE2b com chave) de um texto que vai aberto para a nuvem, como o cofre: quem não tem a
 * chave não consegue trocar o texto por outro sem que o selo deixe de conferir.
 */
export function selo(chave: Uint8Array, contexto: string, texto: string): string {
  const k = sodium.crypto_generichash(32, sodium.from_string(contexto), chave);
  const s = sodium.crypto_generichash(32, sodium.from_string(texto), k);
  sodium.memzero(k);
  return paraBase64(s);
}

export function seloConfere(chave: Uint8Array, contexto: string, texto: string, s: string) {
  const esperado = sodium.from_string(selo(chave, contexto, texto));
  const recebido = sodium.from_string(s);
  return esperado.length === recebido.length && sodium.memcmp(esperado, recebido);
}
