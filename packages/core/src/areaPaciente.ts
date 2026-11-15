// Área do paciente (ADR 0029): o que vai selado do app da psicóloga para o paciente (a "carta") e
// o convite de uso único. A cifra fica em `@psixia/crypto/envelope` (PSIXIA-P1 para o paciente,
// PSIXIA-R1 de volta, igual ao 0026). Aqui só o formato e a conferência, que valem igual no
// navegador do paciente e no app.
//
// Regra de ouro (a mesma do 0026): quem recebe confere tudo. O navegador do paciente lê a carta com
// `lerCarta` (pedido conferido por `lerPedidoLink`, valores do cadastro limpos contra os campos);
// o app confere o vínculo com `limparVinculo`.
import {
  type CampoEnvelope,
  ErroEnvelope,
  lerPedidoLink,
  limparValores,
  type PedidoLink,
  type ValorEnvelope,
} from './envelope';

/** Título do pedido permanente "Meu cadastro" (só os dados do cadastro, já preenchidos). */
export const TITULO_MEU_CADASTRO = 'Meu cadastro';

/** O que o app manda ao paciente pela caixa de passagem, selado para a chave dele. */
export type CartaParaPaciente =
  /** A psicóloga liberou um item. No cadastro, `valores` vem com o que já está na ficha. */
  | { tipo: 'liberar'; pedido: PedidoLink; valores?: Record<string, ValorEnvelope> }
  /** Ela recolheu um item ainda não respondido. */
  | { tipo: 'recolher'; pedidoId: string }
  /** Ela desligou a área deste paciente (o que ele já guardou continua com ele). */
  | { tipo: 'desligar' };

/** O fragmento do link do convite (`/paciente/#…`). Sem dado clínico. */
export type ConviteLink = {
  v: 1;
  tipo: 'convite';
  /** Id do convite (UUID): a resposta volta como `PSIXIA-R1.<id>.…`. */
  id: string;
  /** Chave pública X25519 do convite (base64 URL). */
  k: string;
  /** Até quando vale (ISO). */
  exp: string;
  /** Primeiro nome do paciente, para a saudação. */
  para: string;
  /** Nome da psicóloga. */
  de: string;
  /** Apelido da agenda dela (ADR 0028), onde fica a caixa de passagem. */
  agenda?: string;
};

/** O que o paciente devolve ao aceitar o convite (selado para a chave do convite). */
export type DadosVinculo = {
  tipo: 'vinculo';
  /** Chave pública X25519 do paciente (base64 URL). */
  chave: string;
  /** "Código do paciente na agenda" (ADR 0028), quando a página já o tem. */
  codigo?: string;
};

/** Dias que o convite vale. */
export const VALIDADE_CONVITE_DIAS = 14;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CHAVE = /^[A-Za-z0-9_-]{43}$/;
/** O código do 0028 é um HMAC-SHA256: 32 bytes em base64 URL (43) ou hexadecimal (64). */
const APELIDO = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const CODIGO = /^(?:[A-Za-z0-9_-]{43}|[0-9a-f]{64})$/;

const ehObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const curto = (x: unknown, max: number) =>
  typeof x === 'string' ? x.replaceAll(String.fromCharCode(0), '').trim().slice(0, max) : '';

/** Confere uma carta que o navegador do paciente acabou de abrir. Lança `ErroEnvelope`. */
export function lerCarta(x: unknown): CartaParaPaciente {
  if (!ehObjeto(x)) throw new ErroEnvelope('Carta de formato desconhecido.');
  switch (x.tipo) {
    case 'liberar': {
      const pedido = lerPedidoLink(x.pedido);
      if (pedido.conteudo.tipo !== 'cadastro' || x.valores === undefined)
        return { tipo: 'liberar', pedido };
      const campos: CampoEnvelope[] = pedido.conteudo.secoes.flatMap((s) => s.campos);
      return { tipo: 'liberar', pedido, valores: limparValores(campos, x.valores) };
    }
    case 'recolher':
      if (typeof x.pedidoId !== 'string' || !ID.test(x.pedidoId))
        throw new ErroEnvelope('Carta sem o pedido.');
      return { tipo: 'recolher', pedidoId: x.pedidoId };
    case 'desligar':
      return { tipo: 'desligar' };
    default:
      throw new ErroEnvelope('Carta de formato desconhecido.');
  }
}

/** Confere o que veio no link do convite. Lança `ErroEnvelope` se faltar algo. */
export function lerConviteLink(x: unknown): ConviteLink {
  if (!ehObjeto(x) || x.v !== 1 || x.tipo !== 'convite')
    throw new ErroEnvelope('Convite de um formato desconhecido.');
  if (typeof x.id !== 'string' || !ID.test(x.id)) throw new ErroEnvelope('Convite sem id.');
  if (typeof x.k !== 'string' || !CHAVE.test(x.k)) throw new ErroEnvelope('Convite sem a chave.');
  if (typeof x.exp !== 'string' || Number.isNaN(Date.parse(x.exp)))
    throw new ErroEnvelope('Convite sem validade.');
  const c: ConviteLink = {
    v: 1,
    tipo: 'convite',
    id: x.id,
    k: x.k,
    exp: x.exp,
    para: curto(x.para, 80),
    de: curto(x.de, 200),
  };
  if (typeof x.agenda === 'string' && APELIDO.test(x.agenda)) c.agenda = x.agenda;
  return c;
}

/** Confere o vínculo que voltou do paciente (no app). Lança `ErroEnvelope`. */
export function limparVinculo(x: unknown): DadosVinculo {
  if (!ehObjeto(x) || x.tipo !== 'vinculo')
    throw new ErroEnvelope('A resposta não é deste convite.');
  if (typeof x.chave !== 'string' || !CHAVE.test(x.chave))
    throw new ErroEnvelope('O convite voltou sem a chave do paciente.');
  const v: DadosVinculo = { tipo: 'vinculo', chave: x.chave };
  if (typeof x.codigo === 'string' && CODIGO.test(x.codigo)) v.codigo = x.codigo;
  return v;
}
