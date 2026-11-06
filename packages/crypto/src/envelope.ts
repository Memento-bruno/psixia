// Envelope cifrado (ADR 0026): o paciente responde de casa, sem login e sem servidor.
//
// - A psicóloga cria um PEDIDO: um par de chaves X25519 só dele. A chave privada fica só no banco
//   cifrado dela; a pública vai no FRAGMENTO do link (o que vem depois do "#", que o navegador nunca
//   manda ao servidor), junto com as perguntas.
// - A página do paciente sela a resposta com a chave pública (caixa selada do libsodium:
//   X25519 + XSalsa20-Poly1305 com chave efêmera). Só a chave privada do pedido abre.
// - A resposta volta como texto `PSIXIA-R1.<pedido>.<dados>`: num link (de novo no fragmento) ou
//   num arquivo .psixia-resposta. O app acha esse texto no que a psicóloga colar.
//
// Tudo vai comprimido (deflate) antes de selar ou de codificar, para caber num link.
import sodium from 'libsodium-wrappers-sumo';
import { PacoteInvalido } from './caixa';

export { PacoteInvalido };

/** Começo de toda resposta selada: o formato e a versão. */
export const PREFIXO_RESPOSTA = 'PSIXIA-R1';
/** Maior texto aceito depois de descomprimir (protege de "bomba" de compressão). */
export const LIMITE_DESCOMPRIMIDO = 1024 * 1024;

export type ChavesPedido = {
  /** X25519, base64 URL sem "=". Vai no link do pedido. */
  publica: string;
  /** X25519, base64 URL sem "=". Fica só no banco cifrado da psicóloga. */
  privada: string;
};

/** O que vai selado dentro do envelope. */
export type ConteudoResposta<T = unknown> = {
  v: 1;
  /** O pedido a que responde (conferido com o de fora do envelope). */
  pedido: string;
  /** Aleatório, um por envio: o mesmo envelope colado duas vezes é ignorado. */
  envio: string;
  /** Relógio do aparelho do paciente (informativo; quem decide o prazo é o app). */
  respondidoEm: string;
  dados: T;
};

export async function prontoEnvelope(): Promise<void> {
  await sodium.ready;
}

const b64 = (b: Uint8Array) => sodium.to_base64(b, sodium.base64_variants.URLSAFE_NO_PADDING);
function deB64(s: string): Uint8Array {
  try {
    return sodium.from_base64(s, sodium.base64_variants.URLSAFE_NO_PADDING);
  } catch {
    throw new PacoteInvalido('Texto cortado ou alterado');
  }
}

/** Par de chaves novo, só para um pedido. */
export async function novasChavesPedido(): Promise<ChavesPedido> {
  await sodium.ready;
  const par = sodium.crypto_box_keypair();
  const chaves = { publica: b64(par.publicKey), privada: b64(par.privateKey) };
  sodium.memzero(par.privateKey);
  return chaves;
}

async function juntar(stream: ReadableStream<Uint8Array>, limite: number): Promise<Uint8Array> {
  const partes: Uint8Array[] = [];
  let total = 0;
  const leitor = stream.getReader();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await leitor.cancel();
      throw new PacoteInvalido('Conteúdo grande demais');
    }
    partes.push(value);
  }
  const saida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    saida.set(p, i);
    i += p.length;
  }
  return saida;
}

const fluxo = (bytes: Uint8Array) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(bytes);
      c.close();
    },
  });

export async function comprimir(texto: string): Promise<Uint8Array> {
  const bytes = new TextEncoder().encode(texto);
  return juntar(
    fluxo(bytes).pipeThrough(
      new CompressionStream('deflate-raw') as unknown as ReadableWritablePair<
        Uint8Array,
        Uint8Array
      >,
    ),
    Number.MAX_SAFE_INTEGER,
  );
}

export async function descomprimir(
  bytes: Uint8Array,
  limite = LIMITE_DESCOMPRIMIDO,
): Promise<string> {
  try {
    const saida = await juntar(
      fluxo(bytes).pipeThrough(
        new DecompressionStream('deflate-raw') as unknown as ReadableWritablePair<
          Uint8Array,
          Uint8Array
        >,
      ),
      limite,
    );
    return new TextDecoder('utf-8', { fatal: true }).decode(saida);
  } catch (e) {
    if (e instanceof PacoteInvalido) throw e;
    throw new PacoteInvalido('Conteúdo estragado');
  }
}

/** Objeto → texto para o fragmento do link (JSON comprimido em base64 URL). Não cifra. */
export async function codificarFragmento(obj: unknown): Promise<string> {
  await sodium.ready;
  return b64(await comprimir(JSON.stringify(obj)));
}

/** Fragmento do link → objeto (sem conferir o formato: quem chama confere). */
export async function lerFragmento(fragmento: string): Promise<unknown> {
  await sodium.ready;
  const limpo = fragmento.replace(/^#/, '').trim();
  try {
    return JSON.parse(await descomprimir(deB64(limpo)));
  } catch (e) {
    if (e instanceof PacoteInvalido) throw e;
    throw new PacoteInvalido('Link cortado ou alterado');
  }
}

const ID_PEDIDO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Sela a resposta do paciente para o pedido. Devolve o texto do envelope
 * (`PSIXIA-R1.<pedido>.<dados>`), que vai no link de volta ou no arquivo.
 */
export async function selarResposta(
  publica: string,
  pedidoId: string,
  dados: unknown,
  agora = new Date(),
): Promise<string> {
  await sodium.ready;
  if (!ID_PEDIDO.test(pedidoId)) throw new PacoteInvalido('Pedido inválido');
  const chave = deB64(publica);
  if (chave.length !== sodium.crypto_box_PUBLICKEYBYTES)
    throw new PacoteInvalido('Chave do pedido inválida');
  const conteudo: ConteudoResposta = {
    v: 1,
    pedido: pedidoId,
    envio: b64(sodium.randombytes_buf(16)),
    respondidoEm: agora.toISOString(),
    dados,
  };
  const selado = sodium.crypto_box_seal(await comprimir(JSON.stringify(conteudo)), chave);
  return `${PREFIXO_RESPOSTA}.${pedidoId}.${b64(selado)}`;
}

export type EnvelopeAchado = { pedidoId: string; corpo: string };

const ACHAR = new RegExp(
  `${PREFIXO_RESPOSTA}\\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\\.([A-Za-z0-9_-]+)`,
  'g',
);

/**
 * Acha os envelopes num texto colado (o link inteiro, a mensagem do WhatsApp com outras palavras,
 * o conteúdo do arquivo). O mesmo envelope repetido conta uma vez.
 */
export function acharEnvelopes(texto: string): EnvelopeAchado[] {
  // O link pode chegar com o fragmento codificado (%2E no lugar do ponto) por algum aplicativo.
  let t = texto;
  try {
    t = decodeURIComponent(texto);
  } catch {
    // texto com "%" solto: usa como veio
  }
  const vistos = new Set<string>();
  const achados: EnvelopeAchado[] = [];
  for (const m of t.matchAll(ACHAR)) {
    const pedidoId = m[1] as string;
    const corpo = m[2] as string;
    if (vistos.has(corpo)) continue;
    vistos.add(corpo);
    achados.push({ pedidoId, corpo });
  }
  return achados;
}

/**
 * Abre um envelope com as chaves do pedido. Lança `PacoteInvalido` se foi alterado, se é de outro
 * pedido ou se o conteúdo não tem o formato esperado.
 */
export async function abrirResposta(
  chaves: ChavesPedido,
  envelope: EnvelopeAchado,
): Promise<ConteudoResposta> {
  await sodium.ready;
  const publica = deB64(chaves.publica);
  const privada = deB64(chaves.privada);
  let aberto: Uint8Array;
  try {
    aberto = sodium.crypto_box_seal_open(deB64(envelope.corpo), publica, privada);
  } catch {
    throw new PacoteInvalido('Resposta alterada ou de outro pedido');
  } finally {
    sodium.memzero(privada);
  }
  let conteudo: unknown;
  try {
    conteudo = JSON.parse(await descomprimir(aberto));
  } catch (e) {
    if (e instanceof PacoteInvalido) throw e;
    throw new PacoteInvalido('Resposta estragada');
  }
  const c = conteudo as Partial<ConteudoResposta>;
  if (
    !c ||
    typeof c !== 'object' ||
    c.v !== 1 ||
    c.pedido !== envelope.pedidoId ||
    typeof c.envio !== 'string' ||
    typeof c.respondidoEm !== 'string' ||
    !('dados' in c)
  )
    throw new PacoteInvalido('Resposta de outro pedido ou de formato desconhecido');
  return c as ConteudoResposta;
}
