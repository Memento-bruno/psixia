// Código de 6 números que muda a cada 30 segundos (TOTP, RFC 6238), o do Google Authenticator,
// Microsoft Authenticator e parecidos. Pedido do Bruno (13/11): a página de administração entra com
// senha e esse código, e cada psicóloga pode ligar o mesmo código para abrir o Psixia pela conta.
// Só WebCrypto: roda igual no Worker do Cloudflare, no navegador e nos testes (Node).

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const PASSO_S = 30;

/** Base32 sem "=" (o formato que os apps de autenticação leem). */
export function base32(bytes: Uint8Array): string {
  let bits = 0;
  let valor = 0;
  let saida = '';
  for (const b of bytes) {
    valor = (valor << 8) | b;
    bits += 8;
    while (bits >= 5) {
      saida += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) saida += ALFABETO[(valor << (5 - bits)) & 31];
  return saida;
}

export function deBase32(texto: string): Uint8Array {
  const limpo = texto.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let valor = 0;
  const saida: number[] = [];
  for (const c of limpo) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error('base32 inválido');
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      saida.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(saida);
}

/** Um segredo novo: 20 bytes (160 bits), o tamanho que a RFC recomenda para SHA-1. */
export function novoSegredo(): string {
  return base32(crypto.getRandomValues(new Uint8Array(20)));
}

/** O endereço que vira QR: o app de autenticação mostra "Psixia (conta)". */
export function enderecoOtp(segredo: string, conta: string, emissor = 'Psixia'): string {
  const rotulo = encodeURIComponent(`${emissor}:${conta}`);
  const p = new URLSearchParams({
    secret: segredo,
    issuer: emissor,
    algorithm: 'SHA1',
    digits: '6',
    period: String(PASSO_S),
  });
  return `otpauth://totp/${rotulo}?${p.toString()}`;
}

/** O código de um passo (HOTP com o contador = passo de 30 s). */
export async function codigoDoPasso(segredo: string, passo: number): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    deBase32(segredo) as BufferSource,
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const contador = new Uint8Array(8);
  new DataView(contador.buffer).setBigUint64(0, BigInt(passo));
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', chave, contador));
  const i = (h[19] as number) & 0xf;
  const n =
    (((h[i] as number) & 0x7f) << 24) |
    ((h[i + 1] as number) << 16) |
    ((h[i + 2] as number) << 8) |
    (h[i + 3] as number);
  return String(n % 1_000_000).padStart(6, '0');
}

export const passoAgora = (agora = Date.now()) => Math.floor(agora / 1000 / PASSO_S);

/**
 * Confere o código aceitando um passo antes e um depois (relógio do celular um pouco fora). Devolve
 * o passo que bateu, para guardar e recusar o mesmo código de novo (quem espiou não reaproveita),
 * ou null.
 */
export async function conferirCodigo(
  segredo: string,
  codigo: string,
  ultimoPassoUsado = 0,
  agora = Date.now(),
): Promise<number | null> {
  const limpo = codigo.replace(/\D/g, '');
  if (limpo.length !== 6) return null;
  const p = passoAgora(agora);
  for (const passo of [p - 1, p, p + 1]) {
    if (passo <= ultimoPassoUsado) continue;
    if (iguais(await codigoDoPasso(segredo, passo), limpo)) return passo;
  }
  return null;
}

/** Comparação que leva o mesmo tempo acerte ou erre. */
export function iguais(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
