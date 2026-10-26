// A agenda de fora (Google Agenda ou Outlook) ligada à Agenda do Psixia (redesign, 2026-10-23).
// Fica em `configuracoes`, então sincroniza: ligada no computador, o celular sabe qual é a agenda
// "Psixia" e não cria outra. O acesso (token de 1 hora) é de cada aba; só a renovação do Google
// (pela ponte, 26/10) fica aqui, no banco cifrado, para não precisar entrar de novo toda hora.
import { type Banco, uuidv7, valor } from '@psieasy/db';
import type { Provedor } from './protocolo';

export const CHAVE_AGENDA_EXTERNA = 'agenda.externa';

/** O que vai no título do evento: a agenda de fora não é cifrada. */
export type TituloEvento = 'iniciais' | 'sessao';

export type AgendaExterna = {
  provedor: Provedor;
  /** A agenda "Psixia" criada pelo app na conta da psicóloga. */
  calendarioId: string | null;
  titulo: TituloEvento;
  /** Mostrar na Agenda do Psixia os compromissos das outras agendas da conta (só leitura). */
  compromissos: boolean;
  /**
   * Só Google, pela ponte do Cloudflare: renova o acesso sem abrir o login. Ao salvar, `undefined`
   * mantém a que já estava e `null` apaga.
   */
  renovacao?: string | null;
};

export function obterAgendaExterna(banco: Banco): AgendaExterna | null {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_AGENDA_EXTERNA],
  );
  if (!v) return null;
  const a = JSON.parse(v) as Partial<AgendaExterna>;
  if (a.provedor !== 'google' && a.provedor !== 'microsoft') return null;
  return {
    provedor: a.provedor,
    calendarioId: typeof a.calendarioId === 'string' ? a.calendarioId : null,
    titulo: a.titulo === 'sessao' ? 'sessao' : 'iniciais',
    compromissos: a.compromissos !== false,
    ...(typeof a.renovacao === 'string' && a.provedor === 'google'
      ? { renovacao: a.renovacao }
      : {}),
  };
}

/** `null` desliga (a agenda "Psixia" fica na conta, sem atualizar mais). */
export function salvarAgendaExterna(
  banco: Banco,
  a: AgendaExterna | null,
  agora = new Date(),
): void {
  const iso = agora.toISOString();
  if (!a) {
    banco.run(
      'UPDATE configuracoes SET excluido_em = ?, atualizado_em = ? WHERE chave = ? AND excluido_em IS NULL',
      [iso, iso, CHAVE_AGENDA_EXTERNA],
    );
    return;
  }
  const antes = a.renovacao === undefined ? obterAgendaExterna(banco) : null;
  const renovacao =
    a.renovacao === undefined
      ? antes?.provedor === a.provedor
        ? antes.renovacao
        : undefined
      : (a.renovacao ?? undefined);
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [
      uuidv7(),
      iso,
      iso,
      CHAVE_AGENDA_EXTERNA,
      JSON.stringify({
        provedor: a.provedor,
        calendarioId: a.calendarioId,
        titulo: a.titulo,
        compromissos: a.compromissos,
        ...(renovacao ? { renovacao } : {}),
      }),
    ],
  );
}
