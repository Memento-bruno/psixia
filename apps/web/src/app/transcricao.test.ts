import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  avisoDasVozes,
  escolherFontes,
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
  it('as duas vozes no online do computador: microfone e som da chamada', () => {
    expect(escolherFontes('ambas', true, true)).toEqual({ microfone: true, chamada: true });
  });
  it('só o paciente no online do computador: só o som da chamada', () => {
    expect(escolherFontes('paciente', true, true)).toEqual({ microfone: false, chamada: true });
  });
  it('presencial, ou aparelho que não ouve a chamada: microfone, com aviso', () => {
    const presencial = escolherFontes('paciente', false, true);
    expect(presencial).toEqual({ microfone: true, chamada: false });
    expect(avisoDasVozes('paciente', presencial, false)).toMatch(/presencial.*todo mundo/);
    const celular = escolherFontes('paciente', true, false);
    expect(avisoDasVozes('paciente', celular, true)).toMatch(/não consegue ouvir só a chamada/);
  });
});

describe('texto transcrito', () => {
  it('junta frases com maiúscula e ponto', () => {
    let t = juntarTrecho('', ' hoje eu dormi melhor ');
    t = juntarTrecho(t, 'mas acordei cansada?');
    expect(t).toBe('Hoje eu dormi melhor. Mas acordei cansada?');
    expect(juntarTrecho(t, '   ')).toBe(t);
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
