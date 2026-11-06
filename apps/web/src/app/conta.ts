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
