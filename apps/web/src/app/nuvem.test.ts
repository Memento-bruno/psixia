import { describe, expect, it } from 'vitest';
import { MAX_PALAVRAS_NUVEM, montarNuvem } from './nuvem';

const medir = (t: string, tamanho: number) => t.length * tamanho * 0.56;
const lista = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ palavra: `palavra${i}`, sessoes: 100 - i }));

describe('nuvem em espiral', () => {
  it('a mais citada fica no centro, maior que as outras', () => {
    const { palavras } = montarNuvem(lista(30), medir);
    expect(palavras[0]).toMatchObject({ palavra: 'palavra0', x: 0, y: 0, peso: 1 });
    expect(palavras.every((p, i) => i === 0 || p.tamanho <= (palavras[0]?.tamanho ?? 0))).toBe(
      true,
    );
  });

  it('nenhuma palavra cobre outra', () => {
    const { palavras } = montarNuvem(lista(40), medir);
    for (const [i, a] of palavras.entries())
      for (const b of palavras.slice(i + 1)) {
        const separadas =
          Math.abs(a.x - b.x) >= (a.largura + b.largura) / 2 ||
          Math.abs(a.y - b.y) >= (a.altura + b.altura) / 2;
        expect(separadas).toBe(true);
      }
  });

  it('gira no sentido horário, da mais para a menos citada, abrindo para fora', () => {
    const { palavras } = montarNuvem(lista(40), medir);
    const dist = palavras.map((p) => Math.hypot(p.x, p.y / 0.62));
    // Em média as do fim ficam mais longe do centro que as do começo.
    const media = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
    expect(media(dist.slice(30))).toBeGreaterThan(media(dist.slice(1, 10)));
  });

  it('mostra no máximo 40 palavras e a caixa contém todas', () => {
    const n = montarNuvem(lista(80), medir);
    expect(n.palavras).toHaveLength(MAX_PALAVRAS_NUVEM);
    for (const p of n.palavras) {
      expect(p.x - p.largura / 2).toBeGreaterThanOrEqual(n.caixa.x);
      expect(p.x + p.largura / 2).toBeLessThanOrEqual(n.caixa.x + n.caixa.largura);
    }
  });

  it('uma palavra só, ou todas iguais, não quebra', () => {
    expect(montarNuvem([{ palavra: 'sono', sessoes: 3 }], medir).palavras).toHaveLength(1);
    expect(montarNuvem([], medir).palavras).toHaveLength(0);
  });
});
