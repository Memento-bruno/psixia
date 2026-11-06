// As agendas de fora (Google Agenda e Outlook, as duas ao mesmo tempo desde 28/10) ligadas à Agenda
// do Psixia (redesign, 2026-10-23).
// Fica em `configuracoes`, então sincroniza: ligada no computador, o celular sabe qual é a agenda
// "Psixia" e não cria outra. O acesso (token de 1 hora) é de cada aba; só a renovação do Google
// (pela ponte, 26/10) e a do Outlook ficam aqui, no banco cifrado, para não entrar de novo toda hora.
import { type Banco, uuidv7, valor } from '@psixia/db';
import type { Provedor } from './protocolo';

/** Até 28/10 havia uma agenda só, nesta chave; daí em diante, uma chave por conta. */
const CHAVE_ANTIGA = 'agenda.externa';
const chaveDa = (p: Provedor) => `agenda.externa.${p}`;
const PROVEDORES: readonly Provedor[] = ['google', 'microsoft'];

/** O que vai no título do evento: a agenda de fora não é cifrada. */
export type TituloEvento = 'iniciais' | 'sessao';

export type AgendaExterna = {
  provedor: Provedor;
  /** A agenda "Psixia" criada pelo app na conta da psicóloga. */
  calendarioId: string | null;
  titulo: TituloEvento;
  /** Copiar as sessões para a agenda "Psixia" desta conta. */
  sessoes: boolean;
  /** Mostrar na Agenda do Psixia os compromissos das outras agendas da conta (só leitura). */
  compromissos: boolean;
  /** Renova o acesso sem abrir o login. Ao salvar, `undefined` mantém a que já estava e `null` apaga. */
  renovacao?: string | null;
};

function ler(banco: Banco, chave: string): AgendaExterna | null {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chave],
  );
  if (!v) return null;
  const a = JSON.parse(v) as Partial<AgendaExterna>;
  if (a.provedor !== 'google' && a.provedor !== 'microsoft') return null;
  return {
    provedor: a.provedor,
    calendarioId: typeof a.calendarioId === 'string' ? a.calendarioId : null,
    // Sempre gravado ao salvar; sem ele (dado estranho), o que não mostra nada do paciente.
    titulo: a.titulo === 'iniciais' ? 'iniciais' : 'sessao',
    sessoes: a.sessoes !== false,
    compromissos: a.compromissos !== false,
    ...(typeof a.renovacao === 'string' ? { renovacao: a.renovacao } : {}),
  };
}

/** A agenda ligada desta conta (a da chave antiga vale até ser salva de novo). */
export function obterAgendaExterna(banco: Banco, provedor: Provedor): AgendaExterna | null {
  const nova = ler(banco, chaveDa(provedor));
  if (nova) return nova;
  const antiga = ler(banco, CHAVE_ANTIGA);
  return antiga?.provedor === provedor ? antiga : null;
}

/** As agendas ligadas: Google primeiro, depois Outlook. */
export function obterAgendasExternas(banco: Banco): AgendaExterna[] {
  return PROVEDORES.map((p) => obterAgendaExterna(banco, p)).filter((a) => a !== null);
}

function apagar(banco: Banco, chave: string, iso: string) {
  banco.run(
    'UPDATE configuracoes SET excluido_em = ?, atualizado_em = ? WHERE chave = ? AND excluido_em IS NULL',
    [iso, iso, chave],
  );
}

/** Desliga a agenda desta conta (a agenda "Psixia" fica na conta, sem atualizar mais). */
export function desligarAgendaExterna(banco: Banco, provedor: Provedor, agora = new Date()): void {
  const iso = agora.toISOString();
  apagar(banco, chaveDa(provedor), iso);
  if (ler(banco, CHAVE_ANTIGA)?.provedor === provedor) apagar(banco, CHAVE_ANTIGA, iso);
}

export function salvarAgendaExterna(banco: Banco, a: AgendaExterna, agora = new Date()): void {
  const iso = agora.toISOString();
  const renovacao =
    a.renovacao === undefined
      ? obterAgendaExterna(banco, a.provedor)?.renovacao
      : (a.renovacao ?? undefined);
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [
      uuidv7(),
      iso,
      iso,
      chaveDa(a.provedor),
      JSON.stringify({
        provedor: a.provedor,
        calendarioId: a.calendarioId,
        titulo: a.titulo,
        sessoes: a.sessoes,
        compromissos: a.compromissos,
        ...(renovacao ? { renovacao } : {}),
      }),
    ],
  );
  if (ler(banco, CHAVE_ANTIGA)?.provedor === a.provedor) apagar(banco, CHAVE_ANTIGA, iso);
}
