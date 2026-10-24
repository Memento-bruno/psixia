// O engajamento de um paciente na ficha (redesign da ficha, 2026-10-24): presença, ritmo, sequência
// sem faltar, faltas recentes, pagamentos em dia, as últimas sessões e o dia e a hora de costume.
// Tudo puro, a partir das sessões já carregadas; as regras de presença e dinheiro são as do painel.
import { type Presenca, situacaoFinanceira } from '@psieasy/core';
import type { SessaoResumo } from '../banco/consultas';
import { ritmoDoPaciente, somarMeses, veio } from './analises';

export type Engajamento = {
  /** Sessões feitas até hoje. */
  total: number;
  /** Entre as sessões com presença marcada, a parte em que o paciente veio (0 a 1). */
  presenca: number | null;
  /** "semanal", "quinzenal", "mensal" ou "a cada N dias", pelo intervalo habitual. */
  frequencia: string | null;
  /** A maior sequência de sessões seguidas em que veio. */
  maiorSequencia: number;
  /** Faltas (justificadas ou não) nos últimos 3 meses. */
  faltasRecentes: number;
  /** Entre as sessões cobradas, a parte já recebida (0 a 1). */
  pagamentosEmDia: number | null;
  /** A presença das últimas 12 sessões, da mais antiga para a mais recente. */
  ultimas: (Presenca | null)[];
};

const PLURAL_DIA = ['domingos', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados'];

const diaDaSemana = (d: string) =>
  new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10))).getUTCDay();

/** O que aparece mais vezes, e quantas vezes. */
function maisComum<T>(itens: readonly T[]): [T, number] | null {
  const conta = new Map<T, number>();
  for (const i of itens) conta.set(i, (conta.get(i) ?? 0) + 1);
  let melhor: [T, number] | null = null;
  for (const par of conta) if (!melhor || par[1] > melhor[1]) melhor = par;
  return melhor;
}

function frequencia(ritmo: number | null): string | null {
  if (ritmo === null) return null;
  if (ritmo <= 8) return 'semanal';
  if (ritmo <= 16) return 'quinzenal';
  if (ritmo >= 26 && ritmo <= 35) return 'mensal';
  return `a cada ${ritmo} dias`;
}

const passadasEmOrdem = (sessoes: readonly SessaoResumo[], hoje: string) =>
  sessoes
    .filter((s): s is SessaoResumo & { data: string } => !!s.data && s.data <= hoje)
    .sort((a, b) =>
      `${a.data}${a.hora_inicio ?? ''}`.localeCompare(`${b.data}${b.hora_inicio ?? ''}`),
    );

export function engajamento(sessoes: readonly SessaoResumo[], hoje: string): Engajamento {
  const passadas = passadasEmOrdem(sessoes, hoje);
  const marcadas = passadas.filter((s) => s.presenca !== null);
  let maiorSequencia = 0;
  let seguidas = 0;
  for (const s of marcadas) {
    seguidas = s.presenca === 'presente' ? seguidas + 1 : 0;
    maiorSequencia = Math.max(maiorSequencia, seguidas);
  }
  const corte = somarMeses(hoje, -3);
  const cobradas = passadas
    .map((s) => situacaoFinanceira(s))
    .filter((x) => x === 'recebido' || x === 'a_receber');
  return {
    total: passadas.length,
    presenca: marcadas.length
      ? marcadas.filter((s) => s.presenca === 'presente').length / marcadas.length
      : null,
    frequencia: frequencia(ritmoDoPaciente(passadas.filter(veio).map((s) => s.data))),
    maiorSequencia,
    faltasRecentes: passadas.filter(
      (s) => s.data > corte && (s.presenca === 'falta' || s.presenca === 'falta_justificada'),
    ).length,
    pagamentosEmDia: cobradas.length
      ? cobradas.filter((x) => x === 'recebido').length / cobradas.length
      : null,
    ultimas: passadas.slice(-12).map((s) => s.presenca),
  };
}

/**
 * O dia e a hora de costume, pelas últimas 8 sessões: "sextas 14:00", só "sextas" quando a hora
 * varia, ou `null` quando não há um dia que se repita na maioria delas.
 */
export function costumaVir(sessoes: readonly SessaoResumo[], hoje: string): string | null {
  const recentes = passadasEmOrdem(sessoes, hoje).slice(-8);
  if (recentes.length < 3) return null;
  const dia = maisComum(recentes.map((s) => diaDaSemana(s.data)));
  if (!dia || dia[1] * 2 <= recentes.length) return null;
  const doDia = recentes.filter((s) => diaDaSemana(s.data) === dia[0]);
  const hora = maisComum(doDia.map((s) => s.hora_inicio).filter((h): h is string => !!h));
  const nome = PLURAL_DIA[dia[0]] ?? '';
  return hora && hora[1] * 2 > doDia.length ? `${nome} ${hora[0]}` : nome;
}
