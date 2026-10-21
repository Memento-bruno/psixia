import { describe, expect, it } from 'vitest';
import { desembrulhar, EmbrulhoErrado, embrulhar } from '../src/embrulho';
import { chaveDoKit, KitInvalido, lerPalavras, novoKit } from '../src/kit';

describe('kit de recuperação', () => {
  it('24 palavras em português que devolvem a mesma chave, digitadas de qualquer jeito', async () => {
    const { palavras, chave } = await novoKit();
    expect(palavras).toHaveLength(24);
    const baguncado = palavras
      .map((p, i) => `${i + 1}. ${i % 3 === 0 ? p.toUpperCase() : p}`)
      .join('\n');
    expect(await chaveDoKit(baguncado)).toEqual(chave);
    expect(await chaveDoKit(palavras.join(' '))).toEqual(chave);
  });

  it('palavra errada, faltando ou fora de ordem: erro que diz o que conferir', async () => {
    const { palavras } = await novoKit();
    await expect(chaveDoKit(palavras.slice(0, 23).join(' '))).rejects.toThrow(/foram digitadas 23/);
    const trocada = [...palavras];
    trocada[4] = 'xyzw';
    await expect(chaveDoKit(trocada.join(' '))).rejects.toThrow(/palavra 5/);
    const invertida = [...palavras].reverse();
    await expect(chaveDoKit(invertida.join(' '))).rejects.toBeInstanceOf(KitInvalido);
  });

  it('acentos e números são ignorados na leitura', () => {
    expect(lerPalavras('1) Ábaco 2) ÁRVORE\n3. lápis')).toEqual(['abaco', 'arvore', 'lapis']);
  });

  it('o kit embrulha uma chave e só ele abre', async () => {
    const { chave } = await novoKit();
    const outro = await novoKit();
    const segredo = new Uint8Array(32).fill(7);
    const e = await embrulhar(segredo, chave);
    expect(await desembrulhar(e, chave)).toEqual(segredo);
    await expect(desembrulhar(e, outro.chave)).rejects.toBeInstanceOf(EmbrulhoErrado);
  });
});
