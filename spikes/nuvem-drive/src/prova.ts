// A ida e volta da prova 2: este aparelho grava pacotes cifrados na própria subpasta,
// lê de volta, e lê também os pacotes que os outros aparelhos deixaram.
// É o mesmo desenho da prova 6 (spikes/sync), agora contra o Drive e o OneDrive de verdade.
import type { ArquivoRemoto, PastaRemota } from './nuvens';

export const PASTA = 'prova-2/alteracoes/';

const codificar = new TextEncoder();
const decodificar = new TextDecoder();

/**
 * Chave da prova, tirada de uma frase de teste digitada igual nos dois aparelhos.
 * No app de verdade a chave dos dados é aleatória e passa de um aparelho ao outro pelo
 * pareamento (ADR 0001); aqui a frase só serve para os dois aparelhos lerem os pacotes um do outro.
 */
export async function chaveDaFrase(frase: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', codificar.encode(frase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: codificar.encode('psieasy-prova-2'),
      iterations: 200_000,
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// O caminho entra como dado associado: mover ou trocar um pacote de lugar é detectado.
export async function cifrar(chave: CryptoKey, caminho: string, texto: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: codificar.encode(caminho) },
    chave,
    codificar.encode(texto),
  );
  const saida = new Uint8Array(12 + cifrado.byteLength);
  saida.set(iv);
  saida.set(new Uint8Array(cifrado), 12);
  return saida;
}

export async function decifrar(chave: CryptoKey, caminho: string, dados: Uint8Array<ArrayBuffer>) {
  const claro = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: dados.subarray(0, 12), additionalData: codificar.encode(caminho) },
    chave,
    dados.subarray(12),
  );
  return decodificar.decode(claro);
}

export const caminhoPacote = (aparelho: string, seq: number) =>
  `${PASTA}${aparelho}/${String(seq).padStart(10, '0')}.bin`;

const aparelhoDo = (caminho: string) => caminho.slice(PASTA.length).split('/')[0] ?? '';

/** Um pacote de alterações inventado, do tamanho típico de uma sessão anotada (~2 KB). */
export function pacoteSintetico(aparelho: string, seq: number): string {
  const alteracoes = Array.from({ length: 6 }, (_, i) => ({
    tabela: i % 2 ? 'sessoes' : 'pacientes',
    id: `00000000-0000-7000-8000-${String(seq * 10 + i).padStart(12, '0')}`,
    campo: i % 2 ? 'anotacao' : 'nome',
    valor:
      i % 2 ? `Anotação inventada número ${seq}. `.repeat(8) : `Paciente Inventado ${seq}-${i}`,
  }));
  return JSON.stringify({ aparelho, seq, hlc: `${Date.now()}-0000-${aparelho}`, alteracoes });
}

export interface ResultadoIdaEVolta {
  provedor: string;
  gravados: number;
  lidosDeVolta: number;
  conferem: boolean;
  ilegivelNaNuvem: boolean;
  msGravarMedio: number;
  msListar: number;
  msLerMedio: number;
  outrosAparelhos: { aparelho: string; pacotes: number }[];
  pacotesDeOutrosLidos: number;
}

const agora = () => performance.now();
const media = (xs: number[]) =>
  xs.length ? Math.round(xs.reduce((a, b) => a + b) / xs.length) : 0;

export async function idaEVolta(
  pasta: PastaRemota,
  chave: CryptoKey,
  aparelho: string,
  quantos = 10,
): Promise<ResultadoIdaEVolta> {
  // Continua a numeração do que este aparelho já gravou, como o app fará.
  const meus = (await pasta.listar(PASTA)).filter((a) => aparelhoDo(a.caminho) === aparelho);
  const primeiro = meus.length + 1;

  const originais = new Map<string, string>();
  const tempos: number[] = [];
  for (let seq = primeiro; seq < primeiro + quantos; seq++) {
    const caminho = caminhoPacote(aparelho, seq);
    const texto = pacoteSintetico(aparelho, seq);
    originais.set(caminho, texto);
    const t = agora();
    await pasta.gravar(caminho, await cifrar(chave, caminho, texto));
    tempos.push(agora() - t);
  }

  let t = agora();
  const todos = await pasta.listar(PASTA);
  const msListar = Math.round(agora() - t);

  const leituras: number[] = [];
  let lidosDeVolta = 0;
  let conferem = true;
  let ilegivelNaNuvem = true;
  const ler = async (a: ArquivoRemoto) => {
    t = agora();
    const bytes = await pasta.ler(a);
    leituras.push(agora() - t);
    return bytes;
  };
  for (const a of todos.filter((x) => originais.has(x.caminho))) {
    const bytes = await ler(a);
    if (decodificar.decode(bytes).includes('Paciente Inventado')) ilegivelNaNuvem = false;
    const texto = await decifrar(chave, a.caminho, bytes);
    lidosDeVolta++;
    if (texto !== originais.get(a.caminho)) conferem = false;
  }

  // Pacotes dos outros aparelhos: lê os 3 mais recentes de cada um, para provar que abrem aqui.
  const porAparelho = new Map<string, ArquivoRemoto[]>();
  for (const a of todos) {
    const dono = aparelhoDo(a.caminho);
    if (dono === aparelho) continue;
    porAparelho.set(dono, [...(porAparelho.get(dono) ?? []), a]);
  }
  let pacotesDeOutrosLidos = 0;
  for (const lista of porAparelho.values()) {
    for (const a of lista.slice(-3)) {
      await decifrar(chave, a.caminho, await ler(a));
      pacotesDeOutrosLidos++;
    }
  }

  return {
    provedor: pasta.provedor,
    gravados: quantos,
    lidosDeVolta,
    conferem,
    ilegivelNaNuvem,
    msGravarMedio: media(tempos),
    msListar,
    msLerMedio: media(leituras),
    outrosAparelhos: [...porAparelho].map(([dono, l]) => ({ aparelho: dono, pacotes: l.length })),
    pacotesDeOutrosLidos,
  };
}

/** Apaga só os pacotes deste aparelho; os dos outros ficam para eles mesmos apagarem. */
export async function apagarMeus(pasta: PastaRemota, aparelho: string): Promise<number> {
  const meus = (await pasta.listar(PASTA)).filter((a) => aparelhoDo(a.caminho) === aparelho);
  for (const a of meus) await pasta.apagar(a);
  return meus.length;
}
