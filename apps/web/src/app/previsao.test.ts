import { describe, expect, it } from 'vitest';
import { preverSerie, t90 } from './previsao';

/** Números aleatórios com semente, para o teste dar sempre o mesmo resultado. */
function gerador(semente: number) {
  let a = semente >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}

// Peso de cada mês (jan..dez): férias em janeiro e julho, fim de ano fraco.
const PESO = [0.6, 1, 1.15, 1.05, 1.05, 1, 0.75, 1.15, 1.1, 1.05, 1, 0.7];

describe('modelo de Holt-Winters', () => {
  it('reencontra a sazonalidade e a tendência de uma série conhecida', () => {
    const normal = gerador(7);
    const y = Array.from(
      { length: 48 },
      (_, t) => 1000 * 1.01 ** t * (PESO[t % 12] ?? 1) * Math.exp(0.03 * normal()),
    );
    const r = preverSerie(y, 0, 12);
    expect(r?.ajuste.tipo).toBe('sazonal');
    r?.faixas.forEach((f, h) => {
      const verdade = 1000 * 1.01 ** (48 + h) * (PESO[h % 12] ?? 1);
      expect(Math.abs(f.p50 - verdade) / verdade).toBeLessThan(0.08);
      expect(f.p10).toBeLessThan(f.p50);
      expect(f.p90).toBeGreaterThan(f.p50);
    });
  });

  it('sem sazonalidade nos dados, não inventa uma', () => {
    const normal = gerador(11);
    const y = Array.from({ length: 40 }, () => 500 * Math.exp(0.1 * normal()));
    const r = preverSerie(y, 0, 12);
    expect(r?.ajuste.tipo).not.toBe('sazonal');
    const p50 = r?.faixas.map((f) => f.p50) ?? [];
    expect(Math.max(...p50) / Math.min(...p50)).toBeLessThan(1.15);
  });

  it('com menos de 24 meses, não usa sazonalidade; com menos de 3, não prevê', () => {
    expect(preverSerie([100, 120], 0, 12)).toBeNull();
    const y = Array.from({ length: 20 }, (_, t) => (PESO[t % 12] ?? 1) * 100);
    expect(preverSerie(y, 0, 12)?.ajuste.tipo).not.toBe('sazonal');
  });

  it('a faixa de 80% acerta perto de 8 em cada 10 meses', () => {
    let dentro = 0;
    let total = 0;
    for (let s = 1; s <= 40; s++) {
      const normal = gerador(100 + s);
      const y = Array.from(
        { length: 42 },
        (_, t) => 800 * (PESO[t % 12] ?? 1) * Math.exp(0.12 * normal()),
      );
      const r = preverSerie(y.slice(0, 36), 0, 6);
      r?.faixas.forEach((f, h) => {
        const v = y[36 + h] ?? 0;
        total++;
        if (v >= f.p10 && v <= f.p90) dentro++;
      });
    }
    expect(dentro / total).toBeGreaterThan(0.7);
    expect(dentro / total).toBeLessThan(0.95);
  });

  it('aguenta meses zerados (férias) e meses sem dado, sem previsão negativa', () => {
    const y = [0, 900, 1000, 950, 1100, 980, 0, 1000, null, 1050, 990, 400, 0, 950, 1020];
    const r = preverSerie(y, 0, 12);
    expect(r).not.toBeNull();
    for (const f of r?.faixas ?? []) {
      expect(f.p10).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(f.p90)).toBe(true);
    }
  });

  it('com pouca história a faixa abre mais (t de Student)', () => {
    expect(t90(2)).toBeGreaterThan(t90(10));
    expect(t90(500)).toBeCloseTo(1.2816, 3);
  });
});
