import { describe, expect, it } from 'vitest';
import { crc32, montarZip } from './zip';

/** Lê o diretório central de volta: nome, tamanho e conteúdo de cada arquivo. */
function lerZip(z: Uint8Array) {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const fim = z.length - 22;
  expect(v.getUint32(fim, true)).toBe(0x06054b50);
  const n = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  const r: { nome: string; bytes: Uint8Array; crc: number }[] = [];
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const crc = v.getUint32(p + 16, true);
    const tam = v.getUint32(p + 20, true);
    const tamNome = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(z.subarray(p + 46, p + 46 + tamNome));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const ini = local + 30 + v.getUint16(local + 26, true);
    r.push({ nome, bytes: z.subarray(ini, ini + tam), crc });
    p += 46 + tamNome;
  }
  return r;
}

describe('zip', () => {
  it('CRC-32 conhecido', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('monta e lê de volta, com acento e nomes repetidos', () => {
    const t = new TextEncoder();
    const z = montarZip([
      { nome: 'despesas 2026-10.csv', bytes: t.encode('Data;Valor\r\n') },
      { nome: 'comprovantes/aluguel ção.pdf', bytes: new Uint8Array([1, 2, 3]) },
      { nome: 'comprovantes/aluguel ção.pdf', bytes: new Uint8Array([4]) },
    ]);
    const l = lerZip(z);
    expect(l.map((a) => a.nome)).toEqual([
      'despesas 2026-10.csv',
      'comprovantes/aluguel ção.pdf',
      'comprovantes/aluguel ção (2).pdf',
    ]);
    expect(new TextDecoder().decode(l[0]?.bytes)).toBe('Data;Valor\r\n');
    for (const a of l) expect(a.crc).toBe(crc32(a.bytes));
  });
});
