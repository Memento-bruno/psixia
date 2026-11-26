// O acesso à conta Google ou Microsoft por onde o Psixia entra (ADR 0018). O acesso dura 1 hora e
// fica só na memória da aba (some no F5 e no bloqueio); a renovação fica só no banco cifrado, para o
// app (aberto pela digital, ou depois do F5) sincronizar sem pedir o login de novo.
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
  marcarRenovacao,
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
  if (!renovacao) {
    // Nenhuma no banco (outro aparelho viu a conta recusar e apagou): o próximo login do Google
    // tem de pedir uma nova ("consent"), senão vem sem ela e vence em 1 hora.
    marcarRenovacao(modo.provedor, 'nuvem', false);
    return null;
  }
  let novo: Acesso | null;
  try {
    novo =
      modo.provedor === 'google'
        ? await renovarGoogle(renovacao, 'nuvem')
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

/** Quanto a abertura pela digital (ou pela senha) espera a conta responder, no máximo. */
export const ESPERA_DESLIGADO_MS = 3_000;

/**
 * Logo depois de abrir pela digital ou pela senha, que abrem sem a conta: com internet e acesso à
 * conta, confere se este aparelho foi desligado em outro (perdido ou roubado). Se foi, o worker
 * apaga os dados daqui e banco/cliente.ts volta à primeira tela, mesmo que a resposta chegue
 * depois da espera. Sem internet, com a conta demorando ou sem acesso guardado, o app abre como
 * sempre: offline não há como saber, e esse caso NÃO tem como ser fechado (quem está com o
 * aparelho em modo avião abre pela digital). A sincronização confere de novo quando a internet
 * volta (worker.ts, `apagarSeDesligado`).
 */
export async function conferirSeFoiDesligado(espera = ESPERA_DESLIGADO_MS): Promise<void> {
  if (!navigator.onLine) return;
  const conferir = (async () => {
    const acesso = await acessoDaConta();
    if (!acesso) return;
    await pedir('conferirDesligado', { provedor: acesso.provedor, token: acesso.token });
  })().catch(() => undefined);
  let relogio = 0;
  await Promise.race([
    conferir,
    new Promise<void>((ok) => {
      relogio = window.setTimeout(ok, espera);
    }),
  ]);
  window.clearTimeout(relogio);
}

/**
 * O acesso de enviar e-mail das campanhas: o desta aba ou, sem ele, um novo pela renovação guardada
 * no banco cifrado (assim o F5 e o bloqueio não pedem o login de novo).
 */
export async function acessoDoEmail(provedor: Provedor): Promise<Acesso | null> {
  let acesso = await acessoValido('email', provedor);
  const guardada = await pedir('renovacaoDoEmail', { provedor });
  if (!acesso && !guardada) marcarRenovacao(provedor, 'email', false);
  if (!acesso && guardada) {
    try {
      acesso =
        provedor === 'google'
          ? await renovarGoogle(guardada, 'email')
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
