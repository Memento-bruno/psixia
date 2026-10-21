// Embrulhar uma chave com outra (XChaCha20-Poly1305): kit → chave do consultório, chave do
// consultório → chave dos dados, digital → chave dos dados. Resultado em base64: nonce + cifrado.
import sodium from 'libsodium-wrappers-sumo';

const AD = 'psieasy.embrulho.v1';

export class EmbrulhoErrado extends Error {
  constructor() {
    super('Esta chave não abre este embrulho');
    this.name = 'EmbrulhoErrado';
  }
}

export async function embrulhar(chave: Uint8Array, com: Uint8Array): Promise<string> {
  await sodium.ready;
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const c = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(chave, AD, null, nonce, com);
  const junto = new Uint8Array(nonce.length + c.length);
  junto.set(nonce);
  junto.set(c, nonce.length);
  return sodium.to_base64(junto, sodium.base64_variants.ORIGINAL);
}

export async function desembrulhar(embrulho: string, com: Uint8Array): Promise<Uint8Array> {
  await sodium.ready;
  const junto = sodium.from_base64(embrulho, sodium.base64_variants.ORIGINAL);
  const n = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  try {
    return sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
      null,
      junto.subarray(n),
      AD,
      junto.subarray(0, n),
      com,
    );
  } catch {
    throw new EmbrulhoErrado();
  }
}

/**
 * Chave que embrulha a chave dos dados a partir do segredo PRF da passkey (digital, rosto ou
 * Windows Hello). O autenticador só devolve o segredo depois de reconhecer o dono.
 */
export async function chaveDaPasskey(prf: Uint8Array): Promise<Uint8Array> {
  await sodium.ready;
  return sodium.crypto_generichash(32, prf, sodium.from_string('psieasy.passkey.v1'));
}
