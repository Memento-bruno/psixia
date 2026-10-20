// UUIDv7 (RFC 9562): 48 bits de milissegundos + 74 bits aleatórios. Gerado no próprio aparelho,
// sem consultar ninguém, e em ordem de criação (plano §5.2). Dentro do mesmo milissegundo, um
// contador garante que os IDs continuam crescendo.

let ultimoMs = -1;
let sequencia = 0;

export function uuidv7(agoraMs: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let ms = agoraMs;
  if (ms <= ultimoMs) {
    ms = ultimoMs;
    sequencia++;
    if (sequencia > 0xfff) {
      ms++;
      sequencia = 0;
    }
  } else {
    sequencia = (bytes[6] ?? 0) & 0x07; // começa baixo para sobrar espaço ao contador
  }
  ultimoMs = ms;
  // 48 bits de tempo (big-endian)
  const tempo = BigInt(ms);
  for (let i = 0; i < 6; i++) bytes[i] = Number((tempo >> BigInt(8 * (5 - i))) & 0xffn);
  // versão 7 + 12 bits do contador (rand_a)
  bytes[6] = 0x70 | ((sequencia >> 8) & 0x0f);
  bytes[7] = sequencia & 0xff;
  // variante RFC 4122/9562 (10xx)
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
