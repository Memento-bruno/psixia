// O modelo da transcrição e as mensagens entre a tela e o worker do Whisper (whisper.worker.ts).
// Separado do worker para a tela não carregar a biblioteca só por causa destas constantes.

export const MODELO = 'onnx-community/whisper-small';
/** O commit do modelo no Hugging Face: os arquivos baixados são sempre os mesmos. */
export const REVISAO = '36050c46d777d46dc4b5f43f6d90574fc38f8732';
/** Tamanho aproximado do download (codificador em 16 bits + decodificador em 4 bits). */
export const TAMANHO_MB = 320;

export type PedidoWhisper =
  | { tipo: 'carregar'; ortMjs: string; ortWasmGz: string; f16: boolean }
  | { tipo: 'transcrever'; id: number; audio: Float32Array };

export type RespostaWhisper =
  | { tipo: 'baixando'; fracao: number }
  | { tipo: 'pronto' }
  | { tipo: 'texto'; id: number; texto: string }
  | { tipo: 'erro'; id?: number; mensagem: string };
