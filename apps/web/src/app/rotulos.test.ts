import { describe, expect, it } from 'vitest';
import { larguraTexto, rotuloCurto } from './rotulos';

describe('rótulos dos gráficos no celular', () => {
  it('encurta reais, milhares e porcentagens', () => {
    expect(rotuloCurto('R$ 1,7 mil')).toBe('1,7k');
    expect(rotuloCurto('1,7 mil')).toBe('1,7k');
    expect(rotuloCurto('R$ 150')).toBe('150');
    expect(rotuloCurto('100%')).toBe('100');
    expect(rotuloCurto('85,5 %')).toBe('85,5');
    expect(rotuloCurto('12')).toBe('12');
  });
  it('a versão curta cabe numa coluna de 12 meses no celular (~24 px num celular de 412 px)', () => {
    expect(larguraTexto(rotuloCurto('R$ 1,7 mil'), 10) + 3).toBeLessThanOrEqual(24);
    expect(larguraTexto(rotuloCurto('100%'), 10) + 3).toBeLessThanOrEqual(24);
    expect(larguraTexto('R$ 1,7 mil', 11) + 4).toBeGreaterThan(24);
  });
});
