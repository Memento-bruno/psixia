// Confirmar a sessão com um toque (Grupo F, pedido do Bruno, 06/11): o WhatsApp da psicóloga abre
// com o pedido de confirmação escrito; quando o paciente responde, ela marca "Confirmada" na sessão
// e a Agenda mostra. Nada é enviado sem ela.
import type { SessaoResumo } from '../banco/consultas';
import { diaPorExtenso, primeiroNome } from './avisoSessao';

/** O pedido de confirmação (sem nada clínico: outra pessoa pode ver o WhatsApp do paciente). */
export function textoConfirmacao(a: {
  paciente: string;
  data: string;
  hora: string | null;
  online?: boolean | undefined;
  profissional?: string | null | undefined;
  hoje?: string | undefined;
  amanha?: string | undefined;
}): string {
  const dia =
    a.data === a.hoje
      ? `hoje (${diaPorExtenso(a.data)})`
      : a.data === a.amanha
        ? `amanhã (${diaPorExtenso(a.data)})`
        : diaPorExtenso(a.data);
  const linhas = [
    `Olá, ${primeiroNome(a.paciente)}! Tudo bem?`,
    `Posso confirmar nossa sessão${a.online ? ' online' : ''} ${a.data === a.hoje || a.data === a.amanha ? '' : 'de '}${dia}${a.hora ? ` às ${a.hora}` : ''}?`,
    'Responda SIM para confirmar ou me avise se precisar remarcar.',
  ];
  if (a.profissional?.trim()) linhas.push('', a.profissional.trim());
  return linhas.join('\n');
}

/** A sessão pode pedir confirmação: está a marcar e é de hoje em diante. */
export const confirmavel = (s: Pick<SessaoResumo, 'presenca' | 'data'>, hoje: string) =>
  s.presenca === null && !!s.data && s.data >= hoje;

/** A primeira sessão a marcar do paciente num dia (a do lembrete de amanhã, por exemplo). */
export function sessaoDoDia(
  p: { sessoes: readonly SessaoResumo[] },
  dia: string,
): SessaoResumo | null {
  return (
    p.sessoes
      .filter((s) => s.data === dia && s.presenca === null)
      .sort((a, b) => (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'))[0] ?? null
  );
}
