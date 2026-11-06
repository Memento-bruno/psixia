// O acesso à conta Google ou Microsoft por onde o Psixia entra (ADR 0018). O acesso dura 1 hora e
// fica só na memória da aba (some no F5 e no bloqueio); a renovação fica só no banco cifrado, para o
// app (aberto pela digital, ou depois do F5) sincronizar sem pedir o login de novo.
import type { AgendaExterna } from '../banco/agendaExterna';
import { ErroBanco, pedir } from '../banco/cliente';
import type { Provedor } from '../banco/protocolo';
import {
  type Acesso,
  acessoValido,
  deuAgenda,
  esquecerToken,
  guardarAcesso,
  renovarGoogle,
  renovarMicrosoft,
} from '../nuvem/conta';

/** O worker recusou a conta do acesso: não é a do consultório deste aparelho. */
export const contaRecusada = (e: unknown): e is ErroBanco =>
  e instanceof ErroBanco && e.codigo === 'outra_conta';

/**
 * A conta deste acesso não é a do consultório (escolhida por engano na tela do Google): o acesso sai
 * da aba e, se a renovação guardada é dela, sai também. Assim nenhuma rodada volta a usá-la.
 */
export async function recusarAcesso(acesso: Acesso): Promise<void> {
  esquecerToken(acesso.token);
  if (!acesso.renovacao) return;
  try {
    if ((await pedir('renovacaoDaConta', {})) === acesso.renovacao) {
      await pedir('guardarRenovacaoDaConta', { renovacao: null });
    }
  } catch {
    // App bloqueado: a renovação guardada (dentro do banco) não é desta conta.
  }
}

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

let renovando: Promise<Acesso | null> | null = null;
/**
 * O acesso à conta: o desta aba ou, sem ele, um novo pela renovação guardada no banco. Depois do F5
 * a sincronização e a agenda pedem juntas: uma renovação só serve às duas.
 */
export function acessoDaConta(): Promise<Acesso | null> {
  renovando ??= buscarAcessoDaConta().finally(() => {
    renovando = null;
  });
  return renovando;
}

async function buscarAcessoDaConta(): Promise<Acesso | null> {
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

/**
 * O acesso de enviar e-mail das campanhas: o desta aba ou, sem ele, um novo pela renovação guardada
 * no banco cifrado (assim o F5 e o bloqueio não pedem o login de novo).
 */
export async function acessoDoEmail(provedor: Provedor): Promise<Acesso | null> {
  let acesso = await acessoValido('email', provedor);
  const guardada = await pedir('renovacaoDoEmail', { provedor });
  if (!acesso && guardada) {
    try {
      acesso =
        provedor === 'google'
          ? await renovarGoogle(guardada)
          : await renovarMicrosoft(guardada, 'email');
    } catch {
      return null; // Sem internet: tenta de novo depois.
    }
    if (acesso) guardarAcesso(acesso, 'email');
    // A conta recusou (permissão tirada ou renovação vencida): esquece e pede para entrar.
    else await pedir('guardarRenovacaoDoEmail', { provedor, renovacao: null });
  }
  if (acesso?.renovacao && acesso.renovacao !== guardada)
    await pedir('guardarRenovacaoDoEmail', { provedor, renovacao: acesso.renovacao });
  return acesso;
}
