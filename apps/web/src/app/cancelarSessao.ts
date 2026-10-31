// Cancelar uma sessão agendada (pedido do Bruno, 31/10): a sessão com a presença ainda a marcar vai
// para a lixeira, o horário fica livre e a cópia automática tira o evento da agenda "Psixia" do
// Google Agenda e do Outlook (no Google, o paciente convidado recebe o aviso de cancelamento).
// Restaurar da lixeira traz a sessão e o evento de volta.
import { dataBr } from '@psieasy/core';
import { pedir } from '../banco/cliente';

type SessaoAgendada = { id: string; data: string | null; hora_inicio: string | null };

export function perguntaCancelar(s: SessaoAgendada, nome: string) {
  const quando = `${s.data ? ` em ${dataBr(s.data)}` : ''}${s.hora_inicio ? ` às ${s.hora_inicio}` : ''}`;
  return `Cancelar a sessão de ${nome}${quando}?\n\nO horário fica livre e, com o Google Agenda ou o Outlook ligado, o evento sai de lá também (o paciente convidado recebe o aviso de cancelamento). A sessão vai para a lixeira: dá para desfazer em Configurações › Lixeira.`;
}

/** Pergunta antes; devolve `true` se cancelou. */
export async function cancelarSessao(s: SessaoAgendada, nome: string): Promise<boolean> {
  if (!window.confirm(perguntaCancelar(s, nome))) return false;
  await pedir('arquivarSessoes', { ids: [s.id] });
  return true;
}
