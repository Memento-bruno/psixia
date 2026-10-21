import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatarReais, lerReais, numeroPorExtenso, reaisPorExtenso } from '../src';

describe('formatarReais', () => {
  it.each([
    [0, 'R$ 0,00'],
    [5, 'R$ 0,05'],
    [15000, 'R$ 150,00'],
    [123456789, 'R$ 1.234.567,89'],
    [-2550, '-R$ 25,50'],
  ])('%i → %s', (c, s) => expect(formatarReais(c)).toBe(s));
});

describe('lerReais', () => {
  it.each([
    ['150', 15000],
    ['150,00', 15000],
    ['150,5', 15050],
    ['R$ 1.500,00', 150000],
    ['1.500', 150000],
    ['150.50', 15050],
    [' 80 ', 8000],
  ])('%s → %i', (s, c) => expect(lerReais(s)).toBe(c));

  it.each(['', 'abc', '1,2,3', '-10', '1.50.0', '12,345'])('%s não dá para ler', (s) =>
    expect(lerReais(s)).toBeNull(),
  );

  it('lê de volta tudo o que formata', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000_000_00 }), (c) => {
        expect(lerReais(formatarReais(c))).toBe(c);
      }),
    );
  });
});

describe('por extenso', () => {
  it.each([
    [1, 'um'],
    [15, 'quinze'],
    [21, 'vinte e um'],
    [100, 'cem'],
    [101, 'cento e um'],
    [150, 'cento e cinquenta'],
    [1000, 'mil'],
    [1001, 'mil e um'],
    [1200, 'mil e duzentos'],
    [1215, 'mil, duzentos e quinze'],
    [2345, 'dois mil, trezentos e quarenta e cinco'],
    [1_000_000, 'um milhão'],
    [2_500_000, 'dois milhões e quinhentos mil'],
  ])('%i → %s', (n, s) => expect(numeroPorExtenso(n)).toBe(s));

  it.each([
    [15000, 'cento e cinquenta reais'],
    [100, 'um real'],
    [15050, 'cento e cinquenta reais e cinquenta centavos'],
    [1, 'um centavo'],
    [0, 'zero real'],
    [100_000_000, 'um milhão de reais'],
  ])('%i centavos → %s', (c, s) => expect(reaisPorExtenso(c)).toBe(s));
});
