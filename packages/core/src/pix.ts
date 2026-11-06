// Pix copia e cola e QR estático (grupo fiscal, 06/11): o BR Code no padrão EMV que o Banco
// Central definiu para o Pix ("Manual de Padrões para Iniciação do Pix"). Tudo no aparelho, sem API:
// o texto leva a chave, o nome e a cidade de quem recebe, o valor (opcional) e um identificador
// (txid, opcional), e termina com o CRC16-CCITT que o app do banco confere.
import { cpfValido, digitos, emailValido } from './validacao';

export type TipoChavePix = 'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria';

export type RecebedorPix = {
  /** A chave como foi digitada; `normalizarChavePix` deixa no formato do Banco Central. */
  chave: string;
  /** Nome de quem recebe (até 25 letras, sem acento, no código). */
  nome: string;
  /** Cidade de quem recebe (até 15 letras, sem acento, no código). */
  cidade: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Qual é o tipo da chave, ou `null` quando não parece uma chave Pix. */
export function tipoChavePix(chave: string): TipoChavePix | null {
  const s = chave.trim();
  if (!s) return null;
  if (UUID.test(s)) return 'aleatoria';
  if (s.includes('@')) return emailValido(s) ? 'email' : null;
  const d = digitos(s);
  if (s.startsWith('+')) return d.length >= 12 && d.length <= 13 ? 'telefone' : null;
  if (/[^\d\s.\-/()]/.test(s)) return null;
  if (d.length === 14) return 'cnpj';
  if (d.length === 11 && cpfValido(d)) return 'cpf';
  if (d.length === 10 || d.length === 11) return 'telefone';
  return null;
}

/**
 * A chave no formato que vai no código: CPF e CNPJ só com números, telefone com `+55`, e-mail em
 * minúsculas e chave aleatória em minúsculas. `null` quando a chave não é válida.
 */
export function normalizarChavePix(chave: string): string | null {
  const tipo = tipoChavePix(chave);
  const s = chave.trim();
  switch (tipo) {
    case 'cpf':
    case 'cnpj':
      return digitos(s);
    case 'telefone': {
      const d = digitos(s);
      return s.startsWith('+') ? `+${d}` : `+55${d}`;
    }
    case 'email':
    case 'aleatoria':
      return s.toLowerCase();
    default:
      return null;
  }
}

/** Tira acentos e o que não for letra, número, espaço ou pontuação simples (o padrão pede ASCII). */
function ascii(texto: string, max: number): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .,\-/&]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/** Um campo EMV: identificador de 2 dígitos, tamanho de 2 dígitos e o valor. */
function campo(id: string, valor: string): string {
  if (valor.length > 99) throw new RangeError(`Campo ${id} do Pix grande demais.`);
  return `${id}${String(valor.length).padStart(2, '0')}${valor}`;
}

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), em 4 dígitos hexadecimais maiúsculos. */
export function crc16Pix(texto: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(texto)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++)
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** O txid: só letras e números, até 25. Vazio vira `***` (o padrão para "sem identificador"). */
export function txidPix(texto: string | null | undefined): string {
  const t = (texto ?? '')
    .normalize('NFD')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 25);
  return t || '***';
}

export class ErroPix extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroPix';
  }
}

/**
 * O Pix copia e cola (BR Code estático). `valorCentavos` vazio deixa a pessoa digitar o valor no
 * banco. O mesmo texto vira o QR Code.
 */
export function codigoPix(
  recebedor: RecebedorPix,
  opcoes: { valorCentavos?: number | null; txid?: string | null; descricao?: string | null } = {},
): string {
  const chave = normalizarChavePix(recebedor.chave);
  if (!chave) throw new ErroPix('Chave Pix inválida.');
  const nome = ascii(recebedor.nome, 25);
  const cidade = ascii(recebedor.cidade, 15);
  if (!nome) throw new ErroPix('Falta o nome de quem recebe o Pix.');
  if (!cidade) throw new ErroPix('Falta a cidade de quem recebe o Pix.');
  const v = opcoes.valorCentavos;
  if (v !== null && v !== undefined && (!Number.isSafeInteger(v) || v <= 0))
    throw new ErroPix('Valor do Pix inválido.');
  // A descrição só cabe se a conta inteira (chave + descrição) não passar de 99 caracteres.
  const descricao = ascii(opcoes.descricao ?? '', Math.max(0, 99 - 4 - 18 - 4 - chave.length - 4));
  const conta =
    campo('00', 'br.gov.bcb.pix') + campo('01', chave) + (descricao ? campo('02', descricao) : '');
  const sem =
    campo('00', '01') +
    campo('26', conta) +
    campo('52', '0000') +
    campo('53', '986') +
    (v ? campo('54', (v / 100).toFixed(2)) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cidade) +
    campo('62', campo('05', txidPix(opcoes.txid))) +
    '6304';
  return sem + crc16Pix(sem);
}

/** Confere o CRC de um copia e cola (para os testes e para colar um código pronto). */
export function crcPixConfere(codigo: string): boolean {
  if (codigo.length < 8 || codigo.slice(-8, -4) !== '6304') return false;
  return crc16Pix(codigo.slice(0, -4)) === codigo.slice(-4).toUpperCase();
}

/** Recebedor completo e válido, ou `null` (o app esconde o Pix até ela preencher). */
export function recebedorPix(dados: {
  pix_chave?: string | null;
  pix_nome?: string | null;
  pix_cidade?: string | null;
}): RecebedorPix | null {
  const chave = dados.pix_chave?.trim();
  const nome = dados.pix_nome?.trim();
  const cidade = dados.pix_cidade?.trim();
  if (!chave || !nome || !cidade || !normalizarChavePix(chave)) return null;
  return { chave, nome, cidade };
}
