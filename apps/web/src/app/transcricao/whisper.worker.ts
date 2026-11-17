// O Whisper rodando no aparelho (pedido do Bruno, 02/11, ADR 0025): recebe trechos de áudio (16 kHz,
// mono) e devolve o texto. Fica num worker para a tela não travar enquanto a placa de vídeo trabalha.
//
// - A biblioteca (transformers.js) e o motor ONNX vão dentro do Psixia, com versão fixa: nada de
//   código baixado de fora. O motor (.mjs + .wasm) é servido pelo próprio app (vite.config.ts).
// - Do Hugging Face vêm só os pesos do modelo (arquivos de dados), numa versão fixa (REVISAO), uma
//   vez; o navegador guarda no Cache e depois funciona sem internet.
// - Este worker não vê o banco nem a chave: só recebe áudio e devolve texto.
import { env, pipeline } from '@huggingface/transformers';
import { MODELO, type PedidoWhisper, REVISAO, type RespostaWhisper } from './modelo';

type Transcritor = (
  audio: Float32Array,
  opcoes: Record<string, unknown>,
) => Promise<{ text: string } | { text: string }[]>;

let transcritor: Promise<Transcritor> | null = null;
const responder = (r: RespostaWhisper) => (self as unknown as Worker).postMessage(r);

async function baixarWasm(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falhou ao carregar o motor da transcrição (${r.status}).`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  // Se o servidor já descompactou, os bytes começam com "\0asm".
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer as ArrayBuffer;
  const fluxo = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(fluxo).arrayBuffer();
}

async function carregar(p: Extract<PedidoWhisper, { tipo: 'carregar' }>): Promise<Transcritor> {
  const onnx = env.backends.onnx as {
    wasm?: { wasmPaths?: unknown; wasmBinary?: ArrayBuffer; numThreads?: number; proxy?: boolean };
  };
  if (onnx.wasm) {
    // O motor vem do próprio Psixia (sem o endereço de CDN que a biblioteca usa por padrão).
    onnx.wasm.wasmPaths = { mjs: p.ortMjs };
    onnx.wasm.wasmBinary = await baixarWasm(p.ortWasmGz);
    onnx.wasm.numThreads = 1;
    onnx.wasm.proxy = false;
  }
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  // Andamento do download, somando os arquivos.
  const arquivos = new Map<string, { carregado: number; total: number }>();
  const andamento = (info: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (info.status !== 'progress' || !info.file) return;
    arquivos.set(info.file, { carregado: info.loaded ?? 0, total: info.total ?? 0 });
    let c = 0;
    let t = 0;
    for (const a of arquivos.values()) {
      c += a.carregado;
      t += a.total;
    }
    if (t > 0) responder({ tipo: 'baixando', fracao: c / t });
  };
  const t = await pipeline('automatic-speech-recognition', MODELO, {
    revision: REVISAO,
    device: 'webgpu',
    // Codificador em 16 bits quando a placa aceita (metade do tamanho); decodificador em 4 bits.
    dtype: { encoder_model: p.f16 ? 'fp16' : 'fp32', decoder_model_merged: 'q4' },
    progress_callback: andamento,
  } as never);
  responder({ tipo: 'pronto' });
  return t as unknown as Transcritor;
}

self.onmessage = async (e: MessageEvent<PedidoWhisper>) => {
  const p = e.data;
  if (p.tipo === 'carregar') {
    transcritor ??= carregar(p);
    try {
      await transcritor;
    } catch (erro) {
      transcritor = null;
      responder({ tipo: 'erro', mensagem: (erro as Error).message });
    }
    return;
  }
  try {
    if (!transcritor) throw new Error('O Whisper ainda não foi carregado.');
    const t = await transcritor;
    const r = await t(p.audio, { language: 'portuguese', task: 'transcribe' });
    const texto = (Array.isArray(r) ? r.map((x) => x.text).join(' ') : r.text).trim();
    responder({ tipo: 'texto', id: p.id, texto });
  } catch (erro) {
    responder({ tipo: 'erro', id: p.id, mensagem: (erro as Error).message });
  }
};
