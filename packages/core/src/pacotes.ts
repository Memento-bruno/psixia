// Pacotes e mensalidades (grupo fiscal, 06/11): N sessões por um valor fechado, ou uma mensalidade
// por alguns meses, pagos em parcelas.
//
// Para a receita não contar duas vezes, o dinheiro do pacote está SÓ nas parcelas: cada parcela é
// um pagamento (com recibo próprio) e entra no faturado pelo vencimento. As sessões que consomem o
// pacote ficam na situação `pacote` (financeiro.ts) e o valor delas não soma.
import type { Presenca } from './financeiro';

export type TipoPacote = 'sessoes' | 'mensal';

export type PacoteRegra = {
  id: string;
  tipo: TipoPacote;
  /** Quantas sessões (tipo `sessoes`). */
  sessoes_total: number | null;
  /** `AAAA-MM-DD`. */
  inicio: string;
  /** `AAAA-MM-DD` (tipo `mensal`: o fim do último mês). */
  fim: string | null;
  encerrado_em: string | null;
  criado_em: string;
};

export type SessaoDoPacote = {
  id: string;
  data: string | null;
  hora_inicio?: string | null;
  presenca: Presenca | null;
  paga: boolean | null;
  pacote_id: string | null;
};

export type ParcelaNova = { numero: number; vencimento: string; valor_centavos: number };

const doisDigitos = (n: number) => String(n).padStart(2, '0');

/** `2026-01-31` + 1 mês → `2026-02-28` (o dia passa para o último do mês quando não existe). */
export function somarMesesData(iso: string, meses: number): string {
  const ano = Number(iso.slice(0, 4));
  const mes = Number(iso.slice(5, 7)) - 1 + meses;
  const dia = Number(iso.slice(8, 10));
  const a = ano + Math.floor(mes / 12);
  const m = ((mes % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return `${a}-${doisDigitos(m + 1)}-${doisDigitos(Math.min(dia, ultimo))}`;
}

/** O último dia do mês de `iso`. */
export function fimDoMes(iso: string): string {
  const a = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return `${a}-${doisDigitos(m)}-${doisDigitos(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}

/**
 * Divide o valor em `n` parcelas mensais a partir do primeiro vencimento. Os centavos que sobram
 * vão na primeira parcela (ex.: R$ 1.000,00 em 3 = 333,34 + 333,33 + 333,33).
 */
export function dividirParcelas(
  totalCentavos: number,
  n: number,
  primeiroVencimento: string,
): ParcelaNova[] {
  if (!Number.isSafeInteger(totalCentavos) || totalCentavos <= 0)
    throw new RangeError('Valor do pacote inválido.');
  if (!Number.isInteger(n) || n < 1 || n > 60) throw new RangeError('Parcelas: de 1 a 60.');
  const base = Math.floor(totalCentavos / n);
  const resto = totalCentavos - base * n;
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1,
    vencimento: somarMesesData(primeiroVencimento, i),
    valor_centavos: base + (i === 0 ? resto : 0),
  }));
}

/** A sessão pode consumir este pacote? (a falta justificada não consome; a falta comum, sim). */
function cabe(p: PacoteRegra, s: SessaoDoPacote): boolean {
  if (!s.data || s.data < p.inicio) return false;
  if (p.fim && s.data > p.fim) return false;
  if (s.presenca === 'falta_justificada') return false;
  // Paga à parte, fora de pacote: o dinheiro dela já entrou como sessão avulsa.
  if (s.paga === true && s.pacote_id === null) return false;
  return true;
}

/**
 * Qual pacote cada sessão consome (`null` = nenhum). Os pacotes mais antigos escolhem primeiro; o
 * de N sessões fica com as N primeiras que cabem, o mensal com todas do período. Pacote encerrado
 * fica só com as sessões que já tinha. A conta é sempre a mesma em qualquer aparelho.
 */
export function vincularSessoes(
  pacotes: readonly PacoteRegra[],
  sessoes: readonly SessaoDoPacote[],
): Map<string, string | null> {
  const r = new Map<string, string | null>(sessoes.map((s) => [s.id, null]));
  const ordenadas = [...sessoes].sort((a, b) =>
    `${a.data ?? ''}${a.hora_inicio ?? ''}${a.id}`.localeCompare(
      `${b.data ?? ''}${b.hora_inicio ?? ''}${b.id}`,
    ),
  );
  const fila = [...pacotes].sort(
    (a, b) => a.inicio.localeCompare(b.inicio) || a.criado_em.localeCompare(b.criado_em),
  );
  for (const p of fila) {
    let vagas = p.tipo === 'sessoes' ? Math.max(0, p.sessoes_total ?? 0) : Number.POSITIVE_INFINITY;
    for (const s of ordenadas) {
      if (vagas <= 0) break;
      if (r.get(s.id) !== null) continue;
      if (!cabe(p, s) || (p.encerrado_em && s.pacote_id !== p.id)) continue;
      r.set(s.id, p.id);
      vagas--;
    }
  }
  return r;
}

export type SaldoPacote = {
  /** Já aconteceram (presente ou falta). */
  usadas: number;
  /** Marcadas para a frente (ou ainda sem presença). */
  agendadas: number;
  /** Quantas ainda cabem (tipo `sessoes`); `null` no mensal. */
  restantes: number | null;
};

export function saldoPacote(
  p: Pick<PacoteRegra, 'tipo' | 'sessoes_total'>,
  vinculadas: readonly Pick<SessaoDoPacote, 'data' | 'presenca'>[],
  hoje: string,
): SaldoPacote {
  let usadas = 0;
  for (const s of vinculadas)
    if (s.data && s.data <= hoje && (s.presenca === 'presente' || s.presenca === 'falta')) usadas++;
  return {
    usadas,
    agendadas: vinculadas.length - usadas,
    restantes:
      p.tipo === 'sessoes' ? Math.max(0, (p.sessoes_total ?? 0) - vinculadas.length) : null,
  };
}
