import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COR_PADRAO, contraste, corPredominante, lerHex, paletaClinica, paraHex } from '../src';

const FUNDOS_CLARO = ['#ffffff', '#f3f4f6'];
const FUNDOS_ESCURO = ['#0f1115', '#1a1d24', '#15181e'];

describe('contraste (WCAG)', () => {
  it('dá 21 para preto no branco e 1 para cores iguais', () => {
    expect(contraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contraste('#777777', '#777777')).toBe(1);
  });
  it('lê #abc e #aabbcc do mesmo jeito', () => {
    expect(paraHex(lerHex('#abc') ?? { r: 0, g: 0, b: 0 })).toBe('#aabbcc');
    expect(lerHex('azul')).toBeNull();
  });
});

describe('paletaClinica', () => {
  it('mantém a cor de sempre do Psixia no tema claro', () => {
    const p = paletaClinica(COR_PADRAO);
    expect(p?.claro.primaria).toBe(COR_PADRAO);
    expect(p?.ajustada).toBe(false);
  });

  it('escurece um amarelo claro para dar leitura no branco, sem mudar o tom', () => {
    const p = paletaClinica('#f5d000');
    expect(p?.ajustada).toBe(true);
    expect(contraste(p?.claro.primaria ?? '', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('qualquer cor vira tons com leitura nos dois temas (4,5:1), também nos botões', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffff }), (n) => {
        const hex = `#${n.toString(16).padStart(6, '0')}`;
        const p = paletaClinica(hex);
        if (!p) return false;
        for (const f of FUNDOS_CLARO)
          expect(contraste(p.claro.primaria, f)).toBeGreaterThanOrEqual(4.5);
        for (const f of FUNDOS_ESCURO)
          expect(contraste(p.escuro.primaria, f)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(p.claro.sobrePrimaria, p.claro.primaria)).toBeGreaterThanOrEqual(4.5);
        expect(contraste(p.escuro.sobrePrimaria, p.escuro.primaria)).toBeGreaterThanOrEqual(4.5);
        expect(p.documento).toBe(p.claro.primaria);
        return true;
      }),
      { numRuns: 400 },
    );
  });
});

describe('corPredominante (cor do logo)', () => {
  const imagem = (cores: [string, number][], fundo?: string, nFundo = 0) => {
    const px: number[] = [];
    const por = (hex: string, n: number, a = 255) => {
      const c = lerHex(hex) ?? { r: 0, g: 0, b: 0 };
      for (let i = 0; i < n; i++) px.push(c.r, c.g, c.b, a);
    };
    if (fundo) por(fundo, nFundo);
    for (const [hex, n] of cores) por(hex, n);
    por('#000000', 50, 0); // transparente
    return new Uint8ClampedArray(px);
  };

  it('acha o verde de um logo verde com fundo branco e texto preto', () => {
    const cor = corPredominante(
      imagem(
        [
          ['#000000', 300],
          ['#2e8b57', 120],
        ],
        '#ffffff',
        2000,
      ),
    );
    expect(cor).toBe('#2e8b57');
  });
  it('logo preto e branco não tem cor', () => {
    expect(
      corPredominante(
        imagem(
          [
            ['#000000', 300],
            ['#888888', 100],
          ],
          '#ffffff',
          900,
        ),
      ),
    ).toBeNull();
  });
});
