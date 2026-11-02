// Quando a cópia das sessões para o Google Agenda/Outlook precisa falar com a conta (Bruno, 01/11:
// ficar no limite gratuito). Sem tela e sem banco, para dar para testar.
import type { AgendaExterna } from '../banco/agendaExterna';
import type { Provedor } from '../banco/protocolo';

/** Ao abrir a Agenda, confere a agenda da conta (algo apagado lá à mão) no máximo uma vez nisso. */
export const CONFERIR_MS = 10 * 60_000;

/**
 * Como rodar: `agora` sempre fala com a conta (o botão, ou a configuração mudou); `seMudou` só se as
 * sessões que vão para a agenda mudaram desde a última vez que deu certo; `conferir` também quando a
 * última conversa com a conta foi há mais de CONFERIR_MS (ao abrir a Agenda).
 */
export type ModoAgenda = 'agora' | 'seMudou' | 'conferir';

/**
 * Um resumo (hash) do que vai para a agenda de uma conta. Fica no aparelho, por conta, com a hora
 * da última rodada que deu certo; é só um número, sem nome de paciente.
 */
export function assinaturaDaAgenda(config: AgendaExterna, desejados: readonly unknown[]): string {
  const texto = JSON.stringify([config.calendarioId, config.titulo, config.sessoes, desejados]);
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${texto.length.toString(36)}`;
}
export type UltimaRodada = { assinatura: string; quando: number };
const chaveUltima = (p: Provedor) => `psixia.agenda.ultima.${p}`;
export function lerUltima(p: Provedor): UltimaRodada | null {
  try {
    const v = localStorage.getItem(chaveUltima(p));
    return v ? (JSON.parse(v) as UltimaRodada) : null;
  } catch {
    return null;
  }
}
export function gravarUltima(p: Provedor, u: UltimaRodada | null) {
  try {
    if (u) localStorage.setItem(chaveUltima(p), JSON.stringify(u));
    else localStorage.removeItem(chaveUltima(p));
  } catch {}
}
/** Precisa falar com a conta? */
export function precisaRodar(
  modo: ModoAgenda,
  ultima: UltimaRodada | null,
  assinatura: string,
  agora = Date.now(),
): boolean {
  if (modo === 'agora' || !ultima || ultima.assinatura !== assinatura) return true;
  return modo === 'conferir' && agora - ultima.quando >= CONFERIR_MS;
}
