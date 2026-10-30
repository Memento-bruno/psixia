// IA que o próprio Psixia leva para o aparelho (ADR 0021), para os navegadores sem a IA embutida
// do Chrome ou do Edge: Firefox, Safari (Mac e iPhone) e o Chrome do celular. Roda pela placa de
// vídeo (WebGPU) com a biblioteca WebLLM. Da internet só vêm os arquivos do modelo (Hugging Face)
// e o programa dele (GitHub), uma vez, e ficam guardados no navegador; o texto clínico nunca sai do
// aparelho: a conversa com o modelo acontece toda aqui dentro.

/** Um modelo pequeno, aberto e grátis que escreve bem em português. */
export type ModeloLocal = { id: string; nome: string; tamanho: string };

// No computador, o Gemma 2 de 2 bilhões de parâmetros (melhor texto). No celular, que tem menos
// memória, o Gemma 3 de 1 bilhão. Sem números de 16 bits na placa (shader-f16), as versões de 32.
const MODELOS = {
  computador16: { id: 'gemma-2-2b-it-q4f16_1-MLC', nome: 'Gemma 2 (2B)', tamanho: '1,4 GB' },
  computador32: { id: 'gemma-2-2b-it-q4f32_1-MLC', nome: 'Gemma 2 (2B)', tamanho: '1,6 GB' },
  celular16: { id: 'gemma3-1b-it-q4f16_1-MLC', nome: 'Gemma 3 (1B)', tamanho: '700 MB' },
  celular32: {
    id: 'Llama-3.2-1B-Instruct-q4f32_1-MLC',
    nome: 'Llama 3.2 (1B)',
    tamanho: '900 MB',
  },
} satisfies Record<string, ModeloLocal>;

type Adaptador = { features: { has(f: string): boolean } };
type GPU = { requestAdapter(): Promise<Adaptador | null> };

const gpu = (): GPU | undefined => (globalThis.navigator as { gpu?: GPU } | undefined)?.gpu;

export function ehCelular(nav: Navigator = navigator): boolean {
  const dados = (nav as { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (dados?.mobile !== undefined) return dados.mobile;
  // O iPad se apresenta como Mac; o toque denuncia.
  return /Android|iPhone|iPad|Mobi/i.test(nav.userAgent) || nav.maxTouchPoints > 1;
}

/** O modelo que serve neste aparelho, ou nada se o navegador não tem WebGPU. */
export async function modeloLocal(): Promise<ModeloLocal | null> {
  const g = gpu();
  if (!g) return null;
  try {
    const adaptador = await g.requestAdapter();
    if (!adaptador) return null;
    const f16 = adaptador.features.has('shader-f16');
    const tipo = ehCelular() ? 'celular' : 'computador';
    return MODELOS[`${tipo}${f16 ? '16' : '32'}`];
  } catch {
    return null;
  }
}

// Lembra qual modelo já foi baixado inteiro, para não carregar a biblioteca (6 MB) só para saber.
// Não é dado de paciente; se o navegador apagar o modelo, ele só é baixado de novo.
const CHAVE = 'psixia-ia-local';
export const jaBaixado = (m: ModeloLocal): boolean => {
  try {
    return localStorage.getItem(CHAVE) === m.id;
  } catch {
    return false;
  }
};
function marcarBaixado(m: ModeloLocal) {
  try {
    localStorage.setItem(CHAVE, m.id);
  } catch {
    // Sem armazenamento local: na próxima vez só mostra "baixar" de novo.
  }
}

type Motor = {
  chat: {
    completions: {
      create(p: {
        messages: { role: 'user'; content: string }[];
        temperature: number;
        max_tokens: number;
      }): Promise<{ choices: { message: { content: string | null } }[] }>;
    };
  };
  resetChat(): Promise<void>;
};

// O modelo carregado fica na memória enquanto a página estiver aberta: carregar de novo leva
// alguns segundos.
let carregando: { id: string; motor: Promise<Motor> } | undefined;

function carregar(m: ModeloLocal, aoBaixar?: (fracao: number) => void): Promise<Motor> {
  if (carregando?.id === m.id) return carregando.motor;
  const baixar = !jaBaixado(m);
  const motor = import('@mlc-ai/web-llm').then(({ CreateMLCEngine }) =>
    CreateMLCEngine(m.id, {
      initProgressCallback: (r) => {
        if (baixar) aoBaixar?.(r.progress);
      },
    }),
  ) as Promise<Motor>;
  carregando = { id: m.id, motor };
  motor.then(
    () => marcarBaixado(m),
    () => {
      carregando = undefined;
    },
  );
  return motor;
}

/**
 * Pede ao modelo do aparelho. A instrução vai junto do texto, na mesma mensagem: o Gemma não tem
 * papel de "sistema".
 */
export async function pedirLocal(
  m: ModeloLocal,
  instrucao: string,
  texto: string,
  aoBaixar?: (fracao: number) => void,
): Promise<string> {
  const motor = await carregar(m, aoBaixar);
  await motor.resetChat();
  const resposta = await motor.chat.completions.create({
    messages: [{ role: 'user', content: `${instrucao}\n\nTexto:\n${texto}` }],
    temperature: 0.2,
    max_tokens: 1200,
  });
  return resposta.choices[0]?.message.content ?? '';
}
