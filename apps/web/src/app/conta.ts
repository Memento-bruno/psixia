// O acesso à conta Google ou Microsoft por onde o Psixia entra (ADR 0018). O acesso dura 1 hora e
// fica só na aba; a renovação fica no banco cifrado, para o app (aberto pela digital, por exemplo)
// sincronizar sem pedir o login de novo.
import { useEffect, useState } from 'react';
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

/**
 * Aviso de uma vez só (06/11): a agenda ligou sozinha no login, com o título "Sessão". Fica neste
 * aparelho (só o nome da conta, nenhum dado do consultório) até ela fechar o aviso.
 */
const CHAVE_AVISO_AGENDA = 'psixia.avisoAgendaLigada';
const EVENTO_AVISO_AGENDA = 'psixia-aviso-agenda';

export function avisoAgendaLigada(): Provedor | null {
  try {
    const v = localStorage.getItem(CHAVE_AVISO_AGENDA);
    return v === 'google' || v === 'microsoft' ? v : null;
  } catch {
    return null;
  }
}

function marcarAvisoAgenda(provedor: Provedor | null) {
  try {
    if (provedor) localStorage.setItem(CHAVE_AVISO_AGENDA, provedor);
    else localStorage.removeItem(CHAVE_AVISO_AGENDA);
  } catch {
    // Sem armazenamento: o aviso não aparece (a agenda funciona igual).
  }
  window.dispatchEvent(new Event(EVENTO_AVISO_AGENDA));
}

export const dispensarAvisoAgenda = () => marcarAvisoAgenda(null);

/** O aviso pendente, atualizado quando o login (de qualquer tela) liga a agenda. */
export function useAvisoAgendaLigada(): Provedor | null {
  const [provedor, setProvedor] = useState(avisoAgendaLigada);
  useEffect(() => {
    const atualizar = () => setProvedor(avisoAgendaLigada());
    window.addEventListener(EVENTO_AVISO_AGENDA, atualizar);
    window.addEventListener('storage', atualizar);
    return () => {
      window.removeEventListener(EVENTO_AVISO_AGENDA, atualizar);
      window.removeEventListener('storage', atualizar);
    };
  }, []);
  return provedor;
}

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

/**
 * Depois de entrar pela conta: guarda a renovação e liga a agenda, se ainda não estava ligada. A
 * agenda de fora não é cifrada: na primeira vez sai só "Sessão", sem as iniciais (06/11); quem já
 * escolheu as iniciais na outra conta continua com elas.
 */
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
    titulo: ligadas[0]?.titulo ?? 'sessao',
    sessoes: true,
    compromissos: true,
  };
  await pedir('salvarAgendaExterna', { agenda: nova });
  if (!ligadas.length) marcarAvisoAgenda(acesso.provedor);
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
