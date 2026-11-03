// Transcrição da sessão (pedido do Bruno, 02/11), sempre no próprio aparelho. Com placa de vídeo
// (WebGPU), o Whisper (transcricao/whisper.ts), que ouve o som que o Psixia captura, inclusive o da
// chamada (ADR 0025, revisão das 23h40). Sem placa, o reconhecimento de
// voz que já vem no navegador, no modo "só no aparelho" (Web Speech API com `processLocally`). Grátis,
// o áudio nunca sai do aparelho e nada de programa de terceiros baixado (a mesma regra da IA desde
// 01/11, ADR 0017 e 0025). Onde o navegador não reconhece português no aparelho, a transcrição não
// aparece: NUNCA cai para o reconhecimento na nuvem do navegador. O áudio não é gravado; só o texto
// fica, no registro da sessão (banco cifrado).
//
// De quem é a voz (Configurações › Transcrição):
// - as duas: o microfone; na sessão online no computador, o microfone junto com o som da chamada
//   (a tela inteira com o som do computador, já pré-escolhida);
// - só o paciente: na sessão online no computador, só o som da chamada (a voz da psicóloga não
//   passa por ele). No presencial, ou no celular, o microfone ouve todo mundo: a tela avisa.
import type { VozesTranscricao } from '../banco/transcricao';
import { para16k } from './transcricao/whisper';

export const IDIOMA = 'pt-BR';

export type SituacaoTranscricao = 'pronta' | 'baixar' | 'baixando' | 'indisponivel';
type Disponibilidade = 'available' | 'downloadable' | 'downloading' | 'unavailable';
type OpcoesIdioma = { langs: string[]; processLocally: boolean };

type ResultadoFala = { isFinal: boolean; 0: { transcript: string } };
export type EventoFala = Event & {
  resultIndex: number;
  results: ArrayLike<ResultadoFala>;
};
export type ErroFala = Event & { error: string };

/** O reconhecedor de voz do navegador, do jeito que a página o enxerga. */
export type Reconhecedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  mode?: string;
  start(trilha?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
  onresult: ((e: EventoFala) => void) | null;
  onerror: ((e: ErroFala) => void) | null;
  onend: (() => void) | null;
};
type ConstrutorReconhecedor = {
  new (): Reconhecedor;
  available?(o: OpcoesIdioma): Promise<Disponibilidade>;
  install?(o: OpcoesIdioma): Promise<boolean>;
  /** Nomes da primeira versão do Chrome (só no aparelho). */
  availableOnDevice?(idioma: string): Promise<Disponibilidade>;
  installOnDevice?(idioma: string): Promise<boolean>;
};

const construtor = (): ConstrutorReconhecedor | undefined =>
  (globalThis as { SpeechRecognition?: ConstrutorReconhecedor }).SpeechRecognition;

const NO_APARELHO: OpcoesIdioma = { langs: [IDIOMA], processLocally: true };

async function disponibilidade(): Promise<Disponibilidade> {
  const C = construtor();
  try {
    if (C?.available) return await C.available(NO_APARELHO);
    if (C?.availableOnDevice) return await C.availableOnDevice(IDIOMA);
  } catch {
    // Navegador que conhece a API mas recusa as opções: como se não tivesse.
  }
  return 'unavailable';
}

/** Se dá para transcrever aqui. Em alguns navegadores a API não responde: 3 s e conta como não. */
export function situacaoTranscricao(espera = 3_000): Promise<SituacaoTranscricao> {
  const conferir = disponibilidade().then(
    (d): SituacaoTranscricao =>
      d === 'available'
        ? 'pronta'
        : d === 'downloading'
          ? 'baixando'
          : d === 'downloadable'
            ? 'baixar'
            : 'indisponivel',
  );
  return Promise.race([
    conferir,
    new Promise<SituacaoTranscricao>((ok) => setTimeout(() => ok('indisponivel'), espera)),
  ]);
}

/** Pede ao navegador o pacote de voz em português (uma vez; ele baixa e guarda). */
export async function instalarPortugues(): Promise<boolean> {
  const C = construtor();
  try {
    if (C?.install) return await C.install(NO_APARELHO);
    if (C?.installOnDevice) return await C.installOnDevice(IDIOMA);
  } catch {
    return false;
  }
  return false;
}

/** Computador com tela larga e mouse: dá para pegar o som da aba da chamada. */
export function podeOuvirAChamada(): boolean {
  const md = globalThis.navigator?.mediaDevices as MediaDevices | undefined;
  return (
    typeof md?.getDisplayMedia === 'function' &&
    !!globalThis.matchMedia?.('(pointer: fine)').matches
  );
}

/** De onde vem o som: os aparelhos abertos para ouvir. */
export type Fontes = { microfone: boolean; chamada: boolean };

/**
 * O que a psicóloga escolhe ao começar: o som da chamada no computador (a tela
 * inteira) ou só o microfone (presencial, celular).
 */
export type FonteSom = 'chamada' | 'microfone';

export function fontesDoSom(vozes: VozesTranscricao, fonte: FonteSom): Fontes {
  if (fonte === 'microfone') return { microfone: true, chamada: false };
  return vozes === 'paciente'
    ? { microfone: false, chamada: true }
    : { microfone: true, chamada: true };
}

/** O que a psicóloga precisa saber sobre de quem é a voz, nesta sessão e neste aparelho. */
export function avisoDasVozes(vozes: VozesTranscricao, fontes: Fontes, online: boolean): string {
  if (fontes.chamada && !fontes.microfone)
    return 'Só a voz do paciente: o Psixia vai ouvir só o som da chamada. Na janela do Chrome, compartilhe a tela inteira com "Compartilhar com áudio do sistema" ligado.';
  if (fontes.chamada)
    return 'As duas vozes: a sua pelo microfone e a do paciente pelo som da chamada. Na janela do Chrome, compartilhe a tela inteira com "Compartilhar com áudio do sistema" ligado.';
  const fone =
    ' Com fone de ouvido, a voz do paciente não chega ao microfone: no computador, escolha "Chamada no computador".';
  if (vozes === 'paciente')
    return online
      ? `Pelo microfone o Psixia não consegue ouvir só a chamada: as duas vozes vão aparecer. Apague o que não for do paciente.${fone}`
      : 'Na sessão presencial o microfone ouve todo mundo na sala: a sua voz também vai aparecer. Apague o que não for do paciente.';
  return `As duas vozes, pelo microfone deste aparelho.${online ? fone : ''}`;
}

/**
 * Junta um trecho reconhecido ao texto: maiúscula no começo e ponto no fim de cada frase.
 * `paragrafo`: começa um parágrafo novo depois do que já está escrito (cada vez que liga).
 */
export function juntarTrecho(texto: string, trecho: string, paragrafo = false): string {
  let t = trecho.trim().replace(/\s+/g, ' ');
  if (!t) return texto;
  t = t[0]?.toLocaleUpperCase('pt-BR') + t.slice(1);
  if (!/[.!?…]$/.test(t)) t += '.';
  const antes = texto.trimEnd();
  if (!antes) return t;
  return paragrafo ? `${antes}\n\n${t}` : `${antes} ${t}`;
}

export type Captura = { trilha: MediaStreamTrack; parar(): void };

/**
 * Abre o microfone e/ou o som da chamada e devolve uma trilha só, sempre passando por um
 * `AudioContext` (mistura as duas e mede o volume para a barrinha da tela). `aoNivel` recebe o
 * volume de 0 a 1, umas 8 vezes por segundo.
 */
export async function capturar(
  fontes: Fontes,
  aoNivel?: (nivel: number) => void,
  /** Recebe o som em blocos de 16 kHz, mono (para o Whisper). */
  aoSom?: (bloco: Float32Array) => void,
): Promise<Captura> {
  const md = navigator.mediaDevices;
  const abertos: MediaStream[] = [];
  const pararTudo = () => {
    for (const s of abertos) for (const t of s.getTracks()) t.stop();
  };
  try {
    if (fontes.chamada) {
      const tela = await md.getDisplayMedia({
        // Já abre na tela inteira (pedido do Bruno, 03/11): pega o som de qualquer programa da
        // chamada (Meet, Zoom, WhatsApp) sem escolher aplicativo. O navegador sempre mostra a
        // janela de escolha; isto só deixa a tela inteira pré-selecionada.
        video: { displaySurface: 'monitor' } as MediaTrackConstraints,
        audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
        ...({
          systemAudio: 'include',
          windowAudio: 'system',
          monitorTypeSurfaces: 'include',
          selfBrowserSurface: 'exclude',
          surfaceSwitching: 'exclude',
        } as object),
      });
      abertos.push(tela);
      // Só o som interessa; a imagem fica desligada (parar a trilha encerraria o compartilhamento
      // em alguns navegadores).
      for (const v of tela.getVideoTracks()) v.enabled = false;
      if (!tela.getAudioTracks().length)
        throw new Error(
          'O som do computador não veio. Compartilhe de novo a tela inteira com "Compartilhar com áudio do sistema" ligado: sem o som a transcrição não começa.',
        );
    }
    if (fontes.microfone)
      abertos.push(
        await md.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        }),
      );
    const trilhas = abertos.flatMap((s) => s.getAudioTracks());
    const ctx = new AudioContext();
    // Criado depois de esperar as permissões: o Chrome pode deixá-lo suspenso (som mudo).
    await ctx.resume().catch(() => {});
    const destino = ctx.createMediaStreamDestination();
    const medidor = ctx.createAnalyser();
    medidor.fftSize = 512;
    const mistura = ctx.createGain();
    mistura.connect(destino);
    mistura.connect(medidor);
    for (const s of abertos)
      if (s.getAudioTracks().length) ctx.createMediaStreamSource(s).connect(mistura);
    // O som em blocos para o Whisper. ScriptProcessor (antigo, mas funciona em todo navegador e não
    // precisa de arquivo à parte); a saída vai muda para o alto-falante só para ele rodar.
    let processador: ScriptProcessorNode | null = null;
    if (aoSom) {
      processador = ctx.createScriptProcessor(4096, 1, 1);
      const mudo = ctx.createGain();
      mudo.gain.value = 0;
      mistura.connect(processador);
      processador.connect(mudo);
      mudo.connect(ctx.destination);
      processador.onaudioprocess = (e) =>
        aoSom(para16k(e.inputBuffer.getChannelData(0), ctx.sampleRate));
    }
    const trilha = destino.stream.getAudioTracks()[0] as MediaStreamTrack;
    // Se a psicóloga parar de compartilhar a chamada, a transcrição acaba junto.
    for (const t of trilhas) t.addEventListener('ended', () => trilha.stop());
    const amostras = new Float32Array(medidor.fftSize);
    const relogio = aoNivel
      ? setInterval(() => {
          medidor.getFloatTimeDomainData(amostras);
          let pico = 0;
          for (const v of amostras) pico = Math.max(pico, Math.abs(v));
          aoNivel(Math.min(1, pico * 2));
        }, 120)
      : undefined;
    return {
      trilha,
      parar: () => {
        clearInterval(relogio);
        if (processador) processador.onaudioprocess = null;
        pararTudo();
        trilha.stop();
        void ctx.close();
      },
    };
  } catch (e) {
    pararTudo();
    throw traduzirErroCaptura(e);
  }
}

function traduzirErroCaptura(e: unknown): Error {
  const nome = (e as { name?: string })?.name;
  if (nome === 'NotAllowedError')
    return new Error(
      'O navegador não deixou usar o som. Permita o microfone (e o compartilhamento) e tente de novo.',
    );
  if (nome === 'NotFoundError') return new Error('Nenhum microfone encontrado neste aparelho.');
  return e instanceof Error ? e : new Error(String(e));
}

/** Mensagem para cada erro do reconhecedor. `null`: só recomeça (silêncio, pausa da conversa). */
export function mensagemDoErro(erro: string): string | null {
  switch (erro) {
    case 'no-speech':
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'O navegador não deixou usar o microfone. Permita o microfone para o Psixia e tente de novo.';
    case 'audio-capture':
      return 'Não deu para ouvir o som. Confira o microfone (ou o compartilhamento da chamada).';
    case 'language-not-supported':
      return 'Este navegador ainda não tem o português instalado para transcrever no aparelho.';
    case 'network':
      return 'O navegador tentou usar a internet para transcrever e o Psixia não deixa. Transcrição parada.';
    default:
      return `A transcrição parou (${erro}).`;
  }
}

export type Ouvinte = {
  /** Trecho que acabou de ser reconhecido (já definitivo). */
  aoTrecho(texto: string): void;
  /** O que está sendo dito agora, ainda provisório. */
  aoParcial(texto: string): void;
  aoErro(mensagem: string): void;
};

/**
 * Liga o reconhecedor do navegador, só no aparelho, ouvindo a trilha. Ele para sozinho depois de
 * um silêncio: enquanto a transcrição estiver ligada, recomeça. Devolve a função de parar.
 */
export function ouvir(trilha: MediaStreamTrack, ouvinte: Ouvinte): () => void {
  const C = construtor();
  if (!C) throw new Error('Este navegador não transcreve no aparelho.');
  let ligado = true;
  let atual: Reconhecedor | null = null;
  let falhasSeguidas = 0;
  const comecar = () => {
    if (!ligado || trilha.readyState === 'ended') return;
    const r = new C();
    atual = r;
    r.lang = IDIOMA;
    r.continuous = true;
    r.interimResults = true;
    // Só no aparelho, sempre: sem isto o Chrome mandaria o áudio para o Google.
    r.processLocally = true;
    if (!C.available) r.mode = 'ondevice-only';
    r.onresult = (e) => {
      falhasSeguidas = 0;
      let parcial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i] as ResultadoFala;
        if (res.isFinal) ouvinte.aoTrecho(res[0].transcript);
        else parcial += res[0].transcript;
      }
      ouvinte.aoParcial(parcial.trim());
    };
    r.onerror = (e) => {
      const msg = mensagemDoErro(e.error);
      if (msg) {
        ligado = false;
        ouvinte.aoErro(msg);
      }
    };
    r.onend = () => {
      ouvinte.aoParcial('');
      // Recomeça depois de um silêncio; se acabar logo de novo várias vezes, desiste.
      if (ligado && ++falhasSeguidas < 60) setTimeout(comecar, 150);
      else if (ligado) {
        ligado = false;
        ouvinte.aoErro('A transcrição parou. Toque em Transcrever para continuar.');
      }
    };
    r.start(trilha);
  };
  trilha.addEventListener('ended', () => {
    if (!ligado) return;
    ligado = false;
    atual?.stop();
    ouvinte.aoErro(
      'O som parou (o compartilhamento da chamada foi encerrado). Transcrição parada.',
    );
  });
  comecar();
  return () => {
    ligado = false;
    atual?.stop();
  };
}
