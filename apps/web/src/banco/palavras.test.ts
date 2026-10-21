import { describe, expect, it } from 'vitest';
import { contarPalavras } from './palavras';

describe('palavras mais frequentes', () => {
  it('conta cada palavra uma vez por sessão, sem as comuns, com acento', () => {
    const r = contarPalavras([
      ['Ansiedade com o trabalho, ansiedade de novo.', 'Trabalhar a ansiedade'],
      ['Falou da mãe e do trabalho.', null],
      ['Que sessão para não esquecer: mãe.', null],
    ]);
    expect(r.slice(0, 3)).toEqual([
      { palavra: 'mãe', sessoes: 2 },
      { palavra: 'trabalho', sessoes: 2 },
      { palavra: 'ansiedade', sessoes: 1 },
    ]);
    expect(r.map((p) => p.palavra)).not.toContain('que');
    expect(r.map((p) => p.palavra)).not.toContain('para');
  });

  it('respeita as palavras que a psicóloga mandou ignorar', () => {
    const r = contarPalavras([['Trabalho e família'], ['Trabalho']], ['TRABALHO ']);
    expect(r).toEqual([{ palavra: 'família', sessoes: 1 }]);
  });

  it('deixa de fora "palavras" enormes, como um link colado, que estourariam a tela', () => {
    const r = contarPalavras([[`Sono ${'x'.repeat(40)}`]], []);
    expect(r).toEqual([{ palavra: 'sono', sessoes: 1 }]);
  });
});
