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

// ─── Área do paciente (ADR 0029): envelope selado PARA o paciente ────────────────────────────
//
// O caminho de volta do 0026. A psicóloga libera um item (pedido, diário) ou responde algo, e o
// app sela para a chave pública do PACIENTE (par X25519 que nasce no navegador dele e mora na pasta
// escondida do Drive/OneDrive dele). O envelope passa pela caixa da agenda (Durable Object), que só
// vê `PSIXIA-P1.<dados>` e o tamanho. Só o navegador do paciente abre.

/** Começo de todo envelope para o paciente: o formato e a versão. */
export const PREFIXO_PACIENTE = 'PSIXIA-P1';
/** Maior envelope aceito na caixa de passagem (texto inteiro, com o prefixo; o mesmo do servidor). */
export const LIMITE_ENVELOPE_CAIXA = 48 * 1024;

/** Chaves do paciente: o mesmo formato das do pedido. A privada fica só no Drive dele. */
export type ChavesPaciente = ChavesPedido;

/** O que vai selado dentro do envelope para o paciente. */
export type ConteudoParaPaciente<T = unknown> = {
  v: 1;
  /** Aleatório, um por envio: o mesmo envelope lido duas vezes conta uma vez. */
  envio: string;
  /** Relógio do aparelho da psicóloga (informativo). */
  enviadoEm: string;
  dados: T;
};

/** Par de chaves novo do paciente (feito uma vez, no navegador dele). */
export const novasChavesPaciente = novasChavesPedido;

/** Confere se o texto é uma chave pública X25519 em base64 URL (sem abrir nada). */
export async function chavePublicaValida(publica: unknown): Promise<boolean> {
  if (typeof publica !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(publica)) return false;
  await sodium.ready;
  try {
    return deB64(publica).length === sodium.crypto_box_PUBLICKEYBYTES;
  } catch {
    return false;
  }
}

/**
 * Sela `dados` para a chave pública do paciente. Devolve `PSIXIA-P1.<dados>`. Lança
 * `PacoteInvalido` se a chave não presta ou se o envelope passa do limite da caixa.
 */
export async function selarParaPaciente(
  publicaPaciente: string,
  dados: unknown,
  agora = new Date(),
): Promise<string> {
  await sodium.ready;
  if (!(await chavePublicaValida(publicaPaciente)))
    throw new PacoteInvalido('Chave do paciente inválida');
  const conteudo: ConteudoParaPaciente = {
    v: 1,
    envio: b64(sodium.randombytes_buf(16)),
    enviadoEm: agora.toISOString(),
    dados,
  };
  const selado = sodium.crypto_box_seal(
    await comprimir(JSON.stringify(conteudo)),
    deB64(publicaPaciente),
  );
  const envelope = `${PREFIXO_PACIENTE}.${b64(selado)}`;
  if (envelope.length > LIMITE_ENVELOPE_CAIXA) throw new PacoteInvalido('Conteúdo grande demais');
  return envelope;
}

const ENVELOPE_PACIENTE = new RegExp(`^${PREFIXO_PACIENTE}\\.([A-Za-z0-9_-]+)$`);

/**
 * Abre, no navegador do paciente, um envelope que veio da caixa. Lança `PacoteInvalido` se foi
 * alterado, se é para outra chave, se passa do limite ou se o conteúdo não tem o formato esperado.
 */
export async function abrirParaPaciente(
  chaves: ChavesPaciente,
  envelope: string,
): Promise<ConteudoParaPaciente> {
  await sodium.ready;
  if (typeof envelope !== 'string' || envelope.length > LIMITE_ENVELOPE_CAIXA)
    throw new PacoteInvalido('Conteúdo grande demais');
  const m = ENVELOPE_PACIENTE.exec(envelope.trim());
  if (!m) throw new PacoteInvalido('Envelope de formato desconhecido');
  const publica = deB64(chaves.publica);
  const privada = deB64(chaves.privada);
  let aberto: Uint8Array;
  try {
    aberto = sodium.crypto_box_seal_open(deB64(m[1] as string), publica, privada);
  } catch {
    throw new PacoteInvalido('Envelope alterado ou de outra pessoa');
  } finally {
    sodium.memzero(privada);
  }
  let conteudo: unknown;
  try {
    conteudo = JSON.parse(await descomprimir(aberto));
  } catch (e) {
    if (e instanceof PacoteInvalido) throw e;
    throw new PacoteInvalido('Envelope estragado');
  }
  const c = conteudo as Partial<ConteudoParaPaciente>;
  if (
    !c ||
    typeof c !== 'object' ||
    c.v !== 1 ||
    typeof c.envio !== 'string' ||
    typeof c.enviadoEm !== 'string' ||
    !('dados' in c)
  )
    throw new PacoteInvalido('Envelope de formato desconhecido');
  return c as ConteudoParaPaciente;
}

// ─── Área do paciente: a chave do paciente para a agenda (PSIXIA-K1) ────────────────────────
//
// Quando o paciente entra na área a partir da agenda pública, a página sela a chave pública dele
// para a chave da caixa da agenda (a mesma das fichas de pedido). O servidor guarda com o código
// da conta; o app abre, acha o paciente pela conta já ligada (ADR 0028) e liga a área.

export const PREFIXO_CHAVE = 'PSIXIA-K1';

export type ChaveDoPaciente = {
  v: 1;
  tipo: 'chave';
  /** A chave pública X25519 do paciente (base64 URL). */
  chave: string;
  envio: string;
  enviadoEm: string;
};

/** Sela a chave pública do paciente para a chave da caixa da agenda (base64 URL). */
export async function selarChaveParaAgenda(
  chaveCaixa: string,
  chavePaciente: string,
  agora = new Date(),
): Promise<string> {
  await sodium.ready;
  if (!(await chavePublicaValida(chavePaciente)))
    throw new PacoteInvalido('Chave do paciente inválida');
  const caixa = deB64(chaveCaixa);
  if (caixa.length !== sodium.crypto_box_PUBLICKEYBYTES)
    throw new PacoteInvalido('Chave da agenda inválida');
  const conteudo: ChaveDoPaciente = {
    v: 1,
    tipo: 'chave',
    chave: chavePaciente,
    envio: b64(sodium.randombytes_buf(16)),
    enviadoEm: agora.toISOString(),
  };
  const selado = sodium.crypto_box_seal(sodium.from_string(JSON.stringify(conteudo)), caixa);
  return `${PREFIXO_CHAVE}.${b64(selado)}`;
}

const ENVELOPE_CHAVE = new RegExp(`^${PREFIXO_CHAVE}\\.([A-Za-z0-9_-]{1,2048})$`);

/** Abre, no app da psicóloga, a chave do paciente que veio pela caixa da agenda. */
export async function abrirChaveDaAgenda(
  par: { publica: Uint8Array; privada: Uint8Array },
  envelope: string,
): Promise<ChaveDoPaciente> {
  await sodium.ready;
  const m = typeof envelope === 'string' ? ENVELOPE_CHAVE.exec(envelope.trim()) : null;
  if (!m) throw new PacoteInvalido('Envelope de formato desconhecido');
  let c: Partial<ChaveDoPaciente>;
  try {
    c = JSON.parse(
      sodium.to_string(
        sodium.crypto_box_seal_open(deB64(m[1] as string), par.publica, par.privada),
      ),
    ) as Partial<ChaveDoPaciente>;
  } catch {
    throw new PacoteInvalido('Envelope alterado ou de outra agenda');
  }
  if (
    c?.v !== 1 ||
    c.tipo !== 'chave' ||
    !(await chavePublicaValida(c.chave)) ||
    typeof c.envio !== 'string' ||
    typeof c.enviadoEm !== 'string'
  )
    throw new PacoteInvalido('Envelope de formato desconhecido');
  return c as ChaveDoPaciente;
}
