import { describe, expect, it } from 'vitest';
import { para16k, Segmentador, TAXA, textoAproveitavel } from './whisper';

const bloco = (segundos: number, volume: number) =>
  new Float32Array(Math.round(segundos * TAXA)).fill(volume);

describe('corte do som em trechos', () => {
  it('silêncio antes da fala não entra; o trecho sai na pausa depois de 3 s', () => {
    const s = new Segmentador();
    expect(s.acrescentar(bloco(2, 0))).toBeNull();
    for (let i = 0; i < 8; i++) expect(s.acrescentar(bloco(0.5, 0.2))).toBeNull();
    expect(s.acrescentar(bloco(0.5, 0))).toBeNull();
    const trecho = s.acrescentar(bloco(0.5, 0));
    expect(trecho?.length).toBe(5 * TAXA);
  });
  it('fala sem pausa sai aos 20 s', () => {
    const s = new Segmentador();
    let trecho: Float32Array | null = null;
    for (let i = 0; i < 41 && !trecho; i++) trecho = s.acrescentar(bloco(0.5, 0.2));
    expect(trecho?.length).toBe(20 * TAXA);
  });
  it('ao parar, o que sobrou sai; quase sem fala, é jogado fora', () => {
    const s = new Segmentador();
    s.acrescentar(bloco(1, 0.2));
    expect(s.fechar()?.length).toBe(TAXA);
    s.acrescentar(bloco(0.3, 0.2));
    expect(s.fechar()).toBeNull();
  });
});

describe('som e texto', () => {
  it('48 kHz vira 16 kHz', () => {
    expect(para16k(new Float32Array(4800).fill(0.5), 48_000)).toEqual(
      new Float32Array(1600).fill(0.5),
    );
  });
  it('frases que o Whisper inventa no silêncio são descartadas', () => {
    expect(textoAproveitavel(' Obrigado. ')).toBe('');
    expect(textoAproveitavel('Legendas pela comunidade Amara.org')).toBe('');
    expect(textoAproveitavel(' Obrigado pela sessão de hoje. ')).toBe(
      'Obrigado pela sessão de hoje.',
    );
  });
});
