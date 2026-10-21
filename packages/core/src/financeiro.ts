// Definição única de Recebido, A receber e Inadimplente (plano §7.3). Toda tela e todo relatório
// usam estas funções; no app antigo cada tela fazia a conta de um jeito (mapa do legado §9.4).

export type Presenca = 'presente' | 'falta' | 'falta_justificada';

/** O mínimo de uma sessão que as contas precisam. Sessões na lixeira não devem ser passadas. */
export type SessaoFinanceira = {
  presenca: Presenca | null;
  paga: boolean | null;
  valor_centavos: number | null;
};

export type RegrasFinanceiras = {
  /**
   * Falta sem justificativa é cobrada? No banco real, 159 de 160 faltas estão pagas, então o
   * padrão é sim. Falta justificada nunca é cobrada.
   */
  cobrarFalta: boolean;
};

export const REGRAS_PADRAO: RegrasFinanceiras = { cobrarFalta: true };

/**
 * - `recebido`: paga, seja qual for a presença (o dinheiro entrou);
 * - `a_receber`: aconteceu (presente, ou falta cobrada) e não foi paga;
 * - `nao_cobrada`: falta justificada, ou falta quando faltas não são cobradas;
 * - `a_marcar`: presença ainda não marcada, então ainda não conta como dívida.
 */
export type SituacaoFinanceira = 'recebido' | 'a_receber' | 'nao_cobrada' | 'a_marcar';

export function situacaoFinanceira(
  s: SessaoFinanceira,
  regras: RegrasFinanceiras = REGRAS_PADRAO,
): SituacaoFinanceira {
  if (s.paga === true) return 'recebido';
  if (s.presenca === null) return 'a_marcar';
  if (s.presenca === 'falta_justificada') return 'nao_cobrada';
  if (s.presenca === 'falta' && !regras.cobrarFalta) return 'nao_cobrada';
  return 'a_receber';
}

export type ResumoFinanceiro = {
  recebidoCentavos: number;
  aReceberCentavos: number;
  sessoesRecebidas: number;
  sessoesAReceber: number;
  /** Média das sessões pagas com valor; `null` sem nenhuma. */
  ticketMedioCentavos: number | null;
  /** Presenças ÷ sessões com presença marcada (faltas justificadas contam), de 0 a 1. */
  presenca: number | null;
};

export function resumoFinanceiro(
  sessoes: readonly SessaoFinanceira[],
  regras: RegrasFinanceiras = REGRAS_PADRAO,
): ResumoFinanceiro {
  let recebido = 0;
  let aReceber = 0;
  let nRecebidas = 0;
  let nAReceber = 0;
  let nPagasComValor = 0;
  let marcadas = 0;
  let presentes = 0;
  for (const s of sessoes) {
    const valor = s.valor_centavos ?? 0;
    const sit = situacaoFinanceira(s, regras);
    if (sit === 'recebido') {
      recebido += valor;
      nRecebidas++;
      if (s.valor_centavos !== null) nPagasComValor++;
    } else if (sit === 'a_receber') {
      aReceber += valor;
      nAReceber++;
    }
    if (s.presenca !== null) {
      marcadas++;
      if (s.presenca === 'presente') presentes++;
    }
  }
  return {
    recebidoCentavos: recebido,
    aReceberCentavos: aReceber,
    sessoesRecebidas: nRecebidas,
    sessoesAReceber: nAReceber,
    ticketMedioCentavos: nPagasComValor ? Math.round(recebido / nPagasComValor) : null,
    presenca: marcadas ? presentes / marcadas : null,
  };
}

/** Paciente inadimplente: pelo menos uma sessão `a_receber`. */
export function inadimplente(
  sessoes: readonly SessaoFinanceira[],
  regras: RegrasFinanceiras = REGRAS_PADRAO,
): boolean {
  return sessoes.some((s) => situacaoFinanceira(s, regras) === 'a_receber');
}
