// Regras de conversão do banco antigo (plano §9.3). Funções puras: recebem o valor como veio do
// SQLite e devolvem o valor do Psixia, ou `null` com um motivo quando não dá para interpretar.
// O valor original nunca se perde: a linha inteira fica em `legado_linhas`.
import {
  completarZerosCpf,
  cpfValido,
  digitos,
  nacionalidadeDoPais,
  normalizarCelular,
} from '@psixia/core';
import type { ValorSql } from '@psixia/db';

export type Conversao<T> = { valor: T | null; aviso?: string };

const ok = <T>(valor: T | null): Conversao<T> => ({ valor });
/** Campo vazio: sem valor e sem aviso. */
const VAZIO: Conversao<never> = { valor: null };
const falha = <T>(aviso: string): Conversao<T> => ({ valor: null, aviso });

/**
 * Texto limpo: espaços nas pontas removidos; vazio e "máscara vazia" do Qt (`() -`, `..-`, `//`,
 * `-`) viram `null`. Números viram texto.
 */
export function texto(v: ValorSql | undefined): string | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Uint8Array) return null;
  const s = String(v).trim();
  if (s === '') return null;
  if (/^[\s()./\-_]*$/.test(s)) return null;
  return s;
}

const UTF8 = new TextDecoder('utf-8', { fatal: true });

/**
 * Igual a `texto`, mas mantém os espaços internos e as quebras de linha (texto clínico). Texto
 * gravado como bytes (BLOB) é lido quando é UTF-8; senão fica só em `legado_linhas`.
 */
export function textoLongo(v: ValorSql | undefined): string | null {
  if (v === null || v === undefined) return null;
  let s: string;
  if (v instanceof Uint8Array) {
    try {
      s = UTF8.decode(v);
    } catch {
      return null;
    }
  } else s = String(v);
  return s.trim() === '' ? null : s;
}

function dataValida(a: number, m: number, d: number): boolean {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || d < 1) return false;
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return d <= dias;
}

const iso = (a: number, m: number, d: number) =>
  `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/**
 * Ano com 2 dígitos (`05/03/24`): do século atual até o ano que vem (sessão já marcada), do anterior
 * depois disso (`24` › 2024, `85` › 1985). Fica o aviso, porque é uma interpretação.
 */
function anoDe2Digitos(aa: number): number {
  const ano = new Date().getFullYear();
  const seculo = ano - (ano % 100);
  return seculo + aa > ano + 1 ? seculo - 100 + aa : seculo + aa;
}

/**
 * `DD/MM/AAAA` (também `D/M/AAAA`, `DD-MM-AAAA`, `DD.MM.AAAA`, `DD/MM/AA` e com a hora depois) ou
 * `AAAA-MM-DD[...]` para ISO.
 */
export function data(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v);
  if (s === null) return VAZIO;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?:[T ]+\d.*)?$/.exec(s);
  if (m) {
    const curto = (m[3] as string).length === 2;
    const [d, me, a] = [
      Number(m[1]),
      Number(m[2]),
      curto ? anoDe2Digitos(Number(m[3])) : Number(m[3]),
    ];
    if (!dataValida(a, me, d)) return falha('data_invalida');
    return curto ? { valor: iso(a, me, d), aviso: 'data_ano_com_2_digitos' } : ok(iso(a, me, d));
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) {
    const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return dataValida(a, me, d) ? ok(iso(a, me, d)) : falha('data_invalida');
  }
  return falha('data_invalida');
}

/** Data de nascimento: `01/01/2000` era o valor padrão do campo no app antigo (67 casos). */
export function nascimento(v: ValorSql | undefined): {
  valor: string | null;
  confirmado: boolean;
  aviso?: string;
} {
  const r = data(v);
  if (r.valor === null)
    return { valor: null, confirmado: false, ...(r.aviso && { aviso: r.aviso }) };
  if (r.valor === '2000-01-01') {
    return { valor: r.valor, confirmado: false, aviso: 'nascimento_padrao_01_01_2000' };
  }
  return { valor: r.valor, confirmado: true };
}

/**
 * Dinheiro em centavos. Aceita REAL (`150.0`), inteiro e texto (`150,00`, `150.00`, `1.500,00`,
 * `R$ 150`, e o formato americano `1,500.00`). Texto é lido dígito a dígito, sem passar por ponto
 * flutuante.
 */
export function centavos(v: ValorSql | undefined): Conversao<number> {
  if (v === null || v === undefined) return VAZIO;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return falha('valor_ilegivel');
    // 0,285 vira 28,4999… em ponto flutuante: a folga de 1e-6 faz arredondar como no papel.
    return ok(Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-6));
  }
  if (typeof v === 'bigint') return ok(Number(v) * 100);
  const s0 = texto(v);
  if (s0 === null) return VAZIO;
  let s = s0.replace(/^R\$\s*/i, '').replace(/\s/g, '');
  const negativo = s.startsWith('-');
  if (negativo) s = s.slice(1);
  // Americano: vírgula de milhar e ponto decimal (só com o ponto no fim; `1,500` continua 1,50).
  if (/^\d{1,3}(,\d{3})+\.\d*$/.test(s)) s = s.replaceAll(',', '');
  let inteiro: string;
  let fracao: string;
  if (s.includes(',')) {
    // Formato brasileiro: ponto é separador de milhar, vírgula é decimal.
    if (!/^\d{1,3}(\.\d{3})*(,\d*)?$|^\d+(,\d*)?$/.test(s)) return falha('valor_ilegivel');
    [inteiro = '', fracao = ''] = s.replaceAll('.', '').split(',');
  } else {
    if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return falha('valor_ilegivel');
    [inteiro = '', fracao = ''] = s.split('.');
  }
  const f = `${fracao}00`;
  let c = Number(inteiro || '0') * 100 + Number(f.slice(0, 2));
  if (f.length > 4 && Number(f[2]) >= 5) c += 1; // terceira casa decimal arredonda
  return { valor: negativo ? -c : c, aviso: 'valor_em_texto' };
}

const hhmm = (h: number, min: number) =>
  `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;

/**
 * Hora da sessão (texto livre no app antigo): `08h`, `09H`, `8h30`, `08:30`, `08:30:00`, `14`, e
 * intervalos `07h-08h`, `07h às 08h30`. Intervalo vira início + duração; os segundos ficam de fora.
 */
export function hora(v: ValorSql | undefined): {
  inicio: string | null;
  duracaoMin: number | null;
  aviso?: string;
} {
  const s = texto(v);
  if (s === null) return { inicio: null, duracaoMin: null };
  const parte = String.raw`(\d{1,2})\s*(?:[hH:]\s*(\d{2})?(?::[0-5]\d)?\s*(?:min)?)?`;
  const um = new RegExp(`^${parte}$`).exec(s);
  const dois = new RegExp(`^${parte}\\s*(?:-|–|às|as|a|até)\\s*${parte}$`, 'i').exec(s);
  const valido = (h: number, m: number) => h >= 0 && h <= 23 && m >= 0 && m <= 59;
  if (um) {
    const h = Number(um[1]);
    const m = Number(um[2] ?? 0);
    if (!valido(h, m)) return { inicio: null, duracaoMin: null, aviso: 'hora_invalida' };
    const padrao = /^\d{2}h$/.test(s);
    return {
      inicio: hhmm(h, m),
      duracaoMin: null,
      ...(!padrao && { aviso: 'hora_fora_do_padrao' }),
    };
  }
  if (dois) {
    const [h1, m1, h2, m2] = [dois[1], dois[2], dois[3], dois[4]].map((x) => Number(x ?? 0)) as [
      number,
      number,
      number,
      number,
    ];
    if (!valido(h1, m1) || !valido(h2, m2)) {
      return { inicio: null, duracaoMin: null, aviso: 'hora_invalida' };
    }
    const duracao = h2 * 60 + m2 - (h1 * 60 + m1);
    return {
      inicio: hhmm(h1, m1),
      duracaoMin: duracao > 0 ? duracao : null,
      aviso: duracao > 0 ? 'hora_intervalo' : 'hora_intervalo_invalido',
    };
  }
  return { inicio: null, duracaoMin: null, aviso: 'hora_invalida' };
}

/** Duração de evento (`50`, `50 min`, `1h`, `1h30`, `01:30`) em minutos. */
export function duracao(v: ValorSql | undefined): Conversao<number> {
  if (typeof v === 'number')
    return Number.isInteger(v) && v >= 0 ? ok(v) : falha('duracao_invalida');
  const s = texto(v);
  if (s === null) return VAZIO;
  let m = /^(\d+)\s*(?:min|m|minutos)?$/i.exec(s);
  if (m) return ok(Number(m[1]));
  m = /^(\d+)\s*[hH:]\s*(\d{1,2})?\s*(?:min)?$/.exec(s);
  if (m) return ok(Number(m[1]) * 60 + Number(m[2] ?? 0));
  return falha('duracao_invalida');
}

/** 0/1 (também `'0'`, `'1'`, `true`/`false` em texto). */
export function booleano(v: ValorSql | undefined): Conversao<boolean> {
  if (v === null || v === undefined) return VAZIO;
  const s = String(v).trim().toLowerCase();
  if (s === '') return VAZIO;
  if (['1', '1.0', 'true', 'sim', 's'].includes(s)) return ok(true);
  if (['0', '0.0', 'false', 'nao', 'não', 'n'].includes(s)) return ok(false);
  return falha('booleano_invalido');
}

export function presenca(v: ValorSql | undefined): Conversao<'presente' | 'falta'> {
  const b = booleano(v);
  if (b.aviso) return falha('presenca_invalida');
  return ok(b.valor === null ? null : b.valor ? 'presente' : 'falta');
}

export function status(v: ValorSql | undefined): Conversao<'ativo' | 'inativo' | 'alta'> {
  const s = texto(v);
  if (s === null) return ok('ativo'); // padrão da coluna no app antigo
  const n = s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
  if (n === 'ativo') return ok('ativo');
  if (n === 'inativo') return ok('inativo');
  if (n.includes('alta')) return ok('alta');
  return { valor: 'ativo', aviso: 'status_desconhecido' };
}

// CPF e celular seguem as mesmas regras do cadastro do app (`@psixia/core`).
export { cpfValido, digitos };

/**
 * CPF só com dígitos. Fora do padrão é importado assim mesmo, com aviso. Gravado como número (ou
 * como os números de uma planilha do Excel), perde os zeros do começo: eles voltam quando o CPF
 * fica válido. Número com casas decimais numa coluna de texto vira `4744645712.0`: o `.0` sai.
 */
export function cpf(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v)?.replace(/^(\d{9,11})\.0+$/, '$1') ?? null;
  if (s === null) return VAZIO;
  const d = digitos(completarZerosCpf(s));
  if (d === '') return falha('cpf_invalido');
  return cpfValido(d) ? ok(d) : { valor: d, aviso: 'cpf_invalido' };
}

/** O app antigo gravava o país ("Brasil"); o Psixia usa a nacionalidade ("Brasileira"). */
export function nacionalidade(v: ValorSql | undefined): string | null {
  return nacionalidadeDoPais(texto(v));
}

/** Celular no formato E.164 para o WhatsApp. Brasil é o padrão quando não há código do país. */
export function celularE164(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v);
  if (s === null) return VAZIO;
  const e164 = normalizarCelular(s);
  return e164 ? ok(e164) : falha('celular_nao_normalizado');
}
