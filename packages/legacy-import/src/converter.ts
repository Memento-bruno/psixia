// Regras de conversão do banco antigo (plano §9.3). Funções puras: recebem o valor como veio do
// SQLite e devolvem o valor do PsiEasy 2, ou `null` com um motivo quando não dá para interpretar.
// O valor original nunca se perde: a linha inteira fica em `legado_linhas`.
import type { ValorSql } from '@psieasy/db';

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

/** Igual a `texto`, mas mantém os espaços internos e as quebras de linha (texto clínico). */
export function textoLongo(v: ValorSql | undefined): string | null {
  if (v === null || v === undefined || v instanceof Uint8Array) return null;
  const s = String(v);
  return s.trim() === '' ? null : s;
}

function dataValida(a: number, m: number, d: number): boolean {
  if (a < 1900 || a > 2100 || m < 1 || m > 12 || d < 1) return false;
  const dias = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return d <= dias;
}

const iso = (a: number, m: number, d: number) =>
  `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

/** `DD/MM/AAAA` (também `D/M/AAAA`, `DD-MM-AAAA`, `DD.MM.AAAA`) ou `AAAA-MM-DD[...]` para ISO. */
export function data(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v);
  if (s === null) return VAZIO;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) {
    const [d, me, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return dataValida(a, me, d) ? ok(iso(a, me, d)) : falha('data_invalida');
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
 * `R$ 150`). Texto é lido dígito a dígito, sem passar por ponto flutuante.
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
 * Hora da sessão (texto livre no app antigo): `08h`, `09H`, `8h30`, `08:30`, `14`, e intervalos
 * `07h-08h`, `07h às 08h30`. Intervalo vira início + duração.
 */
export function hora(v: ValorSql | undefined): {
  inicio: string | null;
  duracaoMin: number | null;
  aviso?: string;
} {
  const s = texto(v);
  if (s === null) return { inicio: null, duracaoMin: null };
  const parte = String.raw`(\d{1,2})\s*(?:[hH:]\s*(\d{2})?\s*(?:min)?)?`;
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

export const digitos = (s: string) => s.replace(/\D/g, '');

export function cpfValido(d: string): boolean {
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** CPF só com dígitos. Fora do padrão é importado assim mesmo, com aviso. */
export function cpf(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v);
  if (s === null) return VAZIO;
  const d = digitos(s);
  if (d === '') return falha('cpf_invalido');
  return cpfValido(d) ? ok(d) : { valor: d, aviso: 'cpf_invalido' };
}

/** Celular no formato E.164 para o WhatsApp. Brasil é o padrão quando não há código do país. */
export function celularE164(v: ValorSql | undefined): Conversao<string> {
  const s = texto(v);
  if (s === null) return VAZIO;
  const d = digitos(s);
  if (s.trim().startsWith('+')) {
    return d.length >= 8 && d.length <= 15 ? ok(`+${d}`) : falha('celular_nao_normalizado');
  }
  const semZero = d.replace(/^0+/, '');
  if (semZero.length === 10 || semZero.length === 11) return ok(`+55${semZero}`);
  if (semZero.startsWith('55') && (semZero.length === 12 || semZero.length === 13)) {
    return ok(`+${semZero}`);
  }
  return falha('celular_nao_normalizado');
}
