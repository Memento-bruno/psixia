import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  avisoDasVozes,
  fontesDoSom,
  juntarTrecho,
  mensagemDoErro,
  ouvir,
  type Reconhecedor,
  situacaoTranscricao,
} from './transcricao';

const global = globalThis as { SpeechRecognition?: unknown };
afterEach(() => {
  delete global.SpeechRecognition;
  vi.useRealTimers();
});

describe('de quem é a voz', () => {
  it('chamada no computador com as duas vozes: microfone e som da chamada', () => {
    expect(fontesDoSom('ambas', 'chamada')).toEqual({ microfone: true, chamada: true });
  });
  it('só o paciente na chamada: só o som da chamada', () => {
    expect(fontesDoSom('paciente', 'chamada')).toEqual({ microfone: false, chamada: true });
  });
  it('só o microfone: avisa que ouve todo mundo', () => {
    const mic = fontesDoSom('paciente', 'microfone');
    expect(mic).toEqual({ microfone: true, chamada: false });
    expect(avisoDasVozes('paciente', mic, false)).toMatch(/presencial.*todo mundo/);
    expect(avisoDasVozes('paciente', mic, true)).toMatch(/não consegue ouvir só a chamada/);
  });
});

describe('texto transcrito', () => {
  it('junta frases com maiúscula e ponto', () => {
    let t = juntarTrecho('', ' hoje eu dormi melhor ');
    t = juntarTrecho(t, 'mas acordei cansada?');
    expect(t).toBe('Hoje eu dormi melhor. Mas acordei cansada?');
    expect(juntarTrecho(t, '   ')).toBe(t);
    expect(juntarTrecho('Anotação minha.', 'falou da mãe', true)).toBe(
      'Anotação minha.\n\nFalou da mãe.',
    );
  });
  it('silêncio não para a transcrição; falta de permissão para', () => {
    expect(mensagemDoErro('no-speech')).toBeNull();
    expect(mensagemDoErro('not-allowed')).toMatch(/microfone/);
  });
});

describe('reconhecimento do navegador, só no aparelho', () => {
  it('sem a API, indisponível', async () => {
    expect(await situacaoTranscricao()).toBe('indisponivel');
  });

  it('pergunta pelo português no aparelho', async () => {
    const available = vi.fn(async () => 'downloadable');
    global.SpeechRecognition = Object.assign(class {}, { available });
    expect(await situacaoTranscricao()).toBe('baixar');
    expect(available).toHaveBeenCalledWith({ langs: ['pt-BR'], processLocally: true });
  });

  it('liga só no aparelho, ouve a trilha, junta os trechos e recomeça depois do silêncio', () => {
    vi.useFakeTimers();
    const criados: (Reconhecedor & { trilha?: unknown })[] = [];
    global.SpeechRecognition = Object.assign(
      class {
        lang = '';
        continuous = false;
        interimResults = false;
        processLocally = false;
        onresult: Reconhecedor['onresult'] = null;
        onerror: Reconhecedor['onerror'] = null;
        onend: Reconhecedor['onend'] = null;
        trilha?: unknown;
        constructor() {
          criados.push(this as unknown as Reconhecedor);
        }
        start(t: unknown) {
          this.trilha = t;
        }
        stop() {}
        abort() {}
      },
      { available: async () => 'available' },
    );
    const trilha = { readyState: 'live', addEventListener() {} } as unknown as MediaStreamTrack;
    const trechos: string[] = [];
    const parciais: string[] = [];
    const parar = ouvir(trilha, {
      aoTrecho: (t) => trechos.push(t),
      aoParcial: (t) => parciais.push(t),
      aoErro: () => {},
    });
    const r = criados[0] as Reconhecedor & { trilha?: unknown };
    expect(r.processLocally).toBe(true);
    expect(r.lang).toBe('pt-BR');
    expect(r.trilha).toBe(trilha);
    r.onresult?.({
      resultIndex: 0,
      results: [
        { isFinal: true, 0: { transcript: 'oi' } },
        { isFinal: false, 0: { transcript: 'tudo be' } },
      ],
    } as never);
    expect(trechos).toEqual(['oi']);
    expect(parciais.at(-1)).toBe('tudo be');
    r.onend?.();
    vi.advanceTimersByTime(200);
    expect(criados).toHaveLength(2);
    parar();
    criados[1]?.onend?.();
    vi.advanceTimersByTime(200);
    expect(criados).toHaveLength(2);
  });
});
