import { describe, expect, it } from 'vitest';
import { formatarCarimbo, lerCarimbo, proximoCarimbo } from '../src/hlc';

describe('relógio híbrido', () => {
  it('o contador não passa de 6 dígitos: anda 1 ms e continua em ordem', () => {
    const ultimo = formatarCarimbo(5_000, 999_999, 'aaaaaaaaaaaaaaaa');
    const proximo = proximoCarimbo(ultimo, 1_000, 'bbbbbbbbbbbbbbbb');
    expect(lerCarimbo(proximo)).toEqual({ ms: 5_001, contador: 0, aparelho: 'bbbbbbbbbbbbbbbb' });
    expect(proximo > ultimo).toBe(true);
    expect(proximo).toHaveLength(ultimo.length);
  });
});
