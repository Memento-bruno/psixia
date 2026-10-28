// O acesso à conta Google ou Microsoft por onde o Psixia entra (ADR 0018). O acesso dura 1 hora e
// fica só na aba; a renovação fica no banco cifrado, para o app (aberto pela digital, por exemplo)
// sincronizar sem pedir o login de novo.
import type { AgendaExterna } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import {
  type Acesso,
  acessoValido,
  deuAgenda,
  guardarAcesso,
  renovarGoogle,
  renovarMicrosoft,
} from '../nuvem/conta';

/** Depois de entrar pela conta: guarda a renovação e liga a agenda, se ainda não estava ligada. */
export async function depoisDeEntrar(acesso: Acesso): Promise<void> {
  if (acesso.renovacao) {
    await pedir('guardarRenovacaoDaConta', { renovacao: acesso.renovacao });
  }
  if (!deuAgenda(acesso)) return;
  const ligadas = await pedir('obterAgendasExternas', {});
  if (ligadas.some((a) => a.provedor === acesso.provedor)) return;
  const nova: AgendaExterna = {
    provedor: acesso.provedor,
    calendarioId: null,
    titulo: ligadas[0]?.titulo ?? 'iniciais',
    sessoes: true,
    compromissos: true,
  };
  await pedir('salvarAgendaExterna', { agenda: nova });
}

/** O acesso à conta: o desta aba ou, sem ele, um novo pela renovação guardada no banco. */
export async function acessoDaConta(): Promise<Acesso | null> {
  const desta = await acessoValido('nuvem');
  if (desta) return desta;
  const modo = await pedir('modoDeEntrada', {});
  if (modo?.modo !== 'conta') return null;
  const renovacao = await pedir('renovacaoDaConta', {});
  if (!renovacao) return null;
  let novo: Acesso | null;
  try {
    novo =
      modo.provedor === 'google'
        ? await renovarGoogle(renovacao)
        : await renovarMicrosoft(renovacao, 'conta');
  } catch {
    return null; // Sem internet: tenta de novo depois.
  }
  if (!novo) {
    // A conta recusou (permissão tirada, ou a renovação venceu): será preciso entrar de novo.
    await pedir('guardarRenovacaoDaConta', { renovacao: null });
    return null;
  }
  guardarAcesso(novo, 'nuvem');
  if (novo.renovacao && novo.renovacao !== renovacao) {
    await pedir('guardarRenovacaoDaConta', { renovacao: novo.renovacao });
  }
  return novo;
}
