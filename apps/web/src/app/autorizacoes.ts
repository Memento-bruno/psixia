// Quanto de cada autorização do convênio já foi usado (Grupo F, pedido do Bruno, 06/11). As sessões
// do paciente pelo convênio (as em que veio) vão gastando as autorizações em ordem: cada sessão
// entra na primeira autorização do mesmo convênio que vale naquele dia e ainda tem saldo. Assim o
// contador nunca é digitado e não desencontra das sessões. Tudo puro para testar.

import type { Autorizacao } from '../banco/autorizacoes';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { diasEntre } from './analises';

/** Quantas sessões restando já pedem aviso. */
export const AVISO_RESTANTES = 2;
/** Quantos dias antes da validade já pedem aviso. */
export const AVISO_DIAS = 7;

export type SituacaoAutorizacao = 'ok' | 'acabando' | 'vencendo' | 'esgotada' | 'vencida';

export type UsoAutorizacao = {
  autorizacao: Autorizacao;
  /** Sessões em que o paciente veio, contadas nesta autorização. */
  usadas: number;
  restantes: number;
  /** Sessões a marcar, de hoje em diante, dentro da validade (vão gastar o saldo). */
  agendadas: number;
  situacao: SituacaoAutorizacao;
  /** O aviso para mostrar, ou `null` quando está tudo certo. */
  aviso: string | null;
  /** Ids das sessões contadas (para a guia TISS). */
  sessoes: string[];
};

/** O convênio por onde a sessão veio: o da própria sessão, ou o do paciente quando ela não diz. */
export function convenioDaSessao(
  s: Pick<SessaoResumo, 'tipo' | 'convenio_id'>,
  p: Pick<PacienteLista, 'convenio_id'>,
): string | null {
  if (s.tipo) return s.convenio_id ?? null;
  return s.convenio_id ?? p.convenio_id ?? null;
}

const vale = (a: Autorizacao, dia: string) => a.inicio <= dia && (!a.validade || dia <= a.validade);

function situacaoDe(
  a: Autorizacao,
  restantes: number,
  hoje: string,
): { situacao: SituacaoAutorizacao; aviso: string | null } {
  if (a.validade && a.validade < hoje)
    return { situacao: 'vencida', aviso: 'Venceu: peça uma autorização nova ao convênio.' };
  if (restantes <= 0)
    return {
      situacao: 'esgotada',
      aviso: 'Todas as sessões autorizadas foram usadas: peça uma autorização nova.',
    };
  const dias = a.validade ? diasEntre(hoje, a.validade) : null;
  if (dias !== null && dias <= AVISO_DIAS)
    return {
      situacao: 'vencendo',
      aviso: dias === 0 ? 'Vence hoje.' : `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}.`,
    };
  if (restantes <= AVISO_RESTANTES)
    return {
      situacao: 'acabando',
      aviso: `${restantes === 1 ? 'Falta 1 sessão' : `Faltam ${restantes} sessões`} para acabar a autorização.`,
    };
  return { situacao: 'ok', aviso: null };
}

/** O uso de cada autorização dos pacientes (na ordem das autorizações). */
export function usoDasAutorizacoes(
  autorizacoes: readonly Autorizacao[],
  pacientes: readonly PacienteLista[],
  hoje: string,
): UsoAutorizacao[] {
  const porPaciente = new Map<string, Autorizacao[]>();
  for (const a of autorizacoes) {
    const l = porPaciente.get(a.pacienteId) ?? [];
    l.push(a);
    porPaciente.set(a.pacienteId, l);
  }
  const contas = new Map<string, { usadas: string[]; agendadas: number }>(
    autorizacoes.map((a) => [a.id, { usadas: [], agendadas: 0 }]),
  );
  for (const [pacienteId, lista] of porPaciente) {
    const p = pacientes.find((x) => x.id === pacienteId);
    if (!p) continue;
    const ordem = [...lista].sort((a, b) => a.inicio.localeCompare(b.inicio));
    const sessoes = [...p.sessoes]
      .filter((s): s is SessaoResumo & { data: string } => !!s.data)
      .sort((a, b) =>
        `${a.data}${a.hora_inicio ?? ''}`.localeCompare(`${b.data}${b.hora_inicio ?? ''}`),
      );
    for (const s of sessoes) {
      const conv = convenioDaSessao(s, p);
      if (!conv) continue;
      const usada = s.presenca === 'presente';
      const agendada = s.presenca === null && s.data >= hoje;
      if (!usada && !agendada) continue;
      const a = ordem.find((x) => {
        if (x.convenioId !== conv || !vale(x, s.data)) return false;
        const c = contas.get(x.id);
        return !!c && c.usadas.length + (usada ? 0 : c.agendadas) < x.sessoesAutorizadas;
      });
      if (!a) continue;
      const c = contas.get(a.id);
      if (!c) continue;
      if (usada) c.usadas.push(s.id);
      else c.agendadas += 1;
    }
  }
  return autorizacoes.map((a) => {
    const c = contas.get(a.id) ?? { usadas: [], agendadas: 0 };
    const restantes = a.sessoesAutorizadas - c.usadas.length;
    return {
      autorizacao: a,
      usadas: c.usadas.length,
      restantes,
      agendadas: c.agendadas,
      ...situacaoDe(a, restantes, hoje),
      sessoes: c.usadas,
    };
  });
}

/** As autorizações que pedem atenção agora (vencidas e esgotadas só na mais recente do paciente). */
export function avisosDeAutorizacao(usos: readonly UsoAutorizacao[]): UsoAutorizacao[] {
  const ultima = new Map<string, UsoAutorizacao>();
  for (const u of usos) {
    const chave = `${u.autorizacao.pacienteId}:${u.autorizacao.convenioId}`;
    const atual = ultima.get(chave);
    if (!atual || u.autorizacao.inicio >= atual.autorizacao.inicio) ultima.set(chave, u);
  }
  return [...ultima.values()].filter((u) => u.situacao !== 'ok');
}
