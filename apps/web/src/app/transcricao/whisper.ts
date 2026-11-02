// A tela conversando com o Whisper (whisper.worker.ts) e o corte do áudio em trechos.
//
// O som capturado (chamada e/ou microfone, transcricao.ts) é reduzido para 16 kHz e cortado nas
// pausas da conversa: cada trecho com fala vai para o worker, e o texto volta para a evolução.
import { AVISO_VERSAO_NOVA } from '../carregarModulo';
import { type PedidoWhisper, REVISAO, type RespostaWhisper } from './modelo';

/** Os arquivos do motor ONNX que o build põe no app (vite.config.ts). */
declare const __ORT_ARQUIVOS__: { mjs: string; wasmGz: string } | null;

export const TAXA = 16_000;

/** Guarda neste aparelho que o modelo já foi baixado (o id da versão; nenhum dado de paciente). */
const CHAVE_BAIXADO = 'psixia-whisper';

export function modeloBaixado(): boolean {
  try {
    return localStorage.getItem(CHAVE_BAIXADO) === REVISAO;
  } catch {
    return false;
  }
}

type PlacaDeVideo = {
  requestAdapter(): Promise<{ features: { has(f: string): boolean } } | null>;
};

/** Se este aparelho roda o Whisper: precisa de placa de vídeo pelo navegador (WebGPU). */
export async function placaParaWhisper(): Promise<{ f16: boolean } | null> {
  const gpu = (globalThis.navigator as { gpu?: PlacaDeVideo } | undefined)?.gpu;
  if (!gpu || typeof __ORT_ARQUIVOS__ === 'undefined' || !__ORT_ARQUIVOS__) return null;
  try {
    const placa = await gpu.requestAdapter();
    return placa ? { f16: placa.features.has('shader-f16') } : null;
  } catch {
    return null;
  }
}

/** O worker do Whisper, um por página (o modelo fica carregado na placa de vídeo). */
class Whisper {
  private worker: Worker | null = null;
  private pronto: Promise<void> | null = null;
  private pendentes = new Map<number, { ok: (t: string) => void; falha: (e: Error) => void }>();
  private proximo = 1;
  aoBaixar: ((fracao: number) => void) | null = null;

  carregar(f16: boolean): Promise<void> {
    if (this.pronto) return this.pronto;
    this.pronto = new Promise<void>((ok, falha) => {
      const arquivos = __ORT_ARQUIVOS__;
      if (!arquivos)
        return falha(new Error('O motor da transcrição não veio nesta versão do app.'));
      const w = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
      this.worker = w;
      w.onerror = () => {
        this.pronto = null;
        falha(new Error(AVISO_VERSAO_NOVA));
      };
      w.onmessage = (e: MessageEvent<RespostaWhisper>) => {
        const r = e.data;
        if (r.tipo === 'baixando') this.aoBaixar?.(r.fracao);
        else if (r.tipo === 'pronto') {
          try {
            localStorage.setItem(CHAVE_BAIXADO, REVISAO);
          } catch {
            // Sem localStorage: só mostra de novo o aviso do tamanho na próxima vez.
          }
          ok();
        } else if (r.tipo === 'texto') {
          this.pendentes.get(r.id)?.ok(r.texto);
          this.pendentes.delete(r.id);
        } else if (r.id !== undefined) {
          this.pendentes.get(r.id)?.falha(new Error(r.mensagem));
          this.pendentes.delete(r.id);
        } else {
          this.pronto = null;
          falha(new Error(`Não deu para carregar o Whisper: ${r.mensagem}`));
        }
      };
      const base = document.baseURI;
      const pedido: PedidoWhisper = {
        tipo: 'carregar',
        ortMjs: new URL(arquivos.mjs, base).href,
        ortWasmGz: new URL(arquivos.wasmGz, base).href,
        f16,
      };
      w.postMessage(pedido);
    });
    return this.pronto;
  }

  transcrever(audio: Float32Array): Promise<string> {
    const w = this.worker;
    if (!w) return Promise.reject(new Error('O Whisper ainda não foi carregado.'));
    const id = this.proximo++;
    return new Promise((ok, falha) => {
      this.pendentes.set(id, { ok, falha });
      const pedido: PedidoWhisper = { tipo: 'transcrever', id, audio };
      w.postMessage(pedido, [audio.buffer]);
    });
  }
}

let unico: Whisper | null = null;
export const whisper = () => {
  unico ??= new Whisper();
  return unico;
};

/** Reduz o som para 16 kHz (média simples entre as amostras; bom para voz). */
export function para16k(entrada: Float32Array, taxa: number): Float32Array {
  if (taxa === TAXA) return entrada.slice();
  const razao = taxa / TAXA;
  const n = Math.floor(entrada.length / razao);
  const saida = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const de = Math.floor(i * razao);
    const ate = Math.min(entrada.length, Math.floor((i + 1) * razao));
    let soma = 0;
    for (let j = de; j < ate; j++) soma += entrada[j] as number;
    saida[i] = soma / Math.max(1, ate - de);
  }
  return saida;
}

/**
 * Corta o som (já em 16 kHz) em trechos nas pausas da conversa. Um trecho sai quando há uma pausa
 * de `pausaS` depois de pelo menos `minimoS` de som, ou ao chegar em `maximoS`. Trecho quase sem
 * fala é jogado fora: no silêncio o Whisper inventa frases ("Obrigado.", legendas).
 */
export class Segmentador {
  private partes: Float32Array[] = [];
  private amostras = 0;
  private silencio = 0;
  private fala = 0;
  constructor(
    private readonly limiar = 0.012,
    private readonly pausaS = 0.8,
    private readonly minimoS = 3,
    private readonly maximoS = 20,
    private readonly falaMinimaS = 0.6,
  ) {}

  /** Acrescenta som; devolve o trecho pronto, se houver. */
  acrescentar(bloco: Float32Array): Float32Array | null {
    let soma = 0;
    for (const v of bloco) soma += v * v;
    const rms = Math.sqrt(soma / Math.max(1, bloco.length));
    const segundos = bloco.length / TAXA;
    if (rms >= this.limiar) {
      this.fala += segundos;
      this.silencio = 0;
    } else this.silencio += segundos;
    // Silêncio antes de alguém falar não entra.
    if (this.fala === 0) return null;
    this.partes.push(bloco);
    this.amostras += bloco.length;
    const duracao = this.amostras / TAXA;
    if ((this.silencio >= this.pausaS && duracao >= this.minimoS) || duracao >= this.maximoS)
      return this.fechar();
    return null;
  }

  /** O que sobrou (ao parar). */
  fechar(): Float32Array | null {
    const partes = this.partes;
    const fala = this.fala;
    const total = this.amostras;
    this.partes = [];
    this.amostras = 0;
    this.silencio = 0;
    this.fala = 0;
    if (fala < this.falaMinimaS || total === 0) return null;
    const trecho = new Float32Array(total);
    let i = 0;
    for (const p of partes) {
      trecho.set(p, i);
      i += p.length;
    }
    return trecho;
  }
}

/** Frases que o Whisper inventa no silêncio ou no ruído (vêm das legendas com que foi treinado). */
const INVENTADAS =
  /^(obrigad[oa]( por assistir)?|tchau|legendas? (pela comunidade )?amara\.org|inscreva-se( no canal)?|\.+|…|\[.*\]|\(.*\))[.!]*$/i;

export function textoAproveitavel(texto: string): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (!t || INVENTADAS.test(t) || /amara\.org/i.test(t)) return '';
  return t;
}
