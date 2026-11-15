// Preferências do atendimento (Grupo F, pedido do Bruno, 06/11): o link da página de agendamento da
// psicóloga (Google Agenda ou Calendly), o horário de atendimento (para a Agenda achar os horários
// livres e sugerir a lista de espera) e a chave Pix das respostas rápidas do WhatsApp Business.
// Fica em `configuracoes`, então sincroniza com os outros aparelhos.
// Desde 15/11 (agenda pública, ADR 0028), o horário tem vários períodos por dia, pausas, exceções e
// as regras da reserva (`HorarioAtendimento` de @psixia/core). O expediente antigo (`expediente`:
// dias, das, até) é lido e vira o novo sozinho, sem perder nada.
import {
  conferirHorario,
  deExpedienteAntigo,
  type HorarioAtendimento,
  lerHorario,
} from '@psixia/core';
import { type Banco, uuidv7, valor } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export const CHAVE_PREFERENCIAS = 'agenda.preferencias';

export type PreferenciasAtendimento = {
  linkAgendamento: string | null;
  /** Horário de atendimento (Configurações › Agenda). */
  horario: HorarioAtendimento | null;
  chavePix: string | null;
  /**
   * Compromissos do Google ou do Outlook que viraram sessão ("Transformar em sessão"): a Agenda
   * deixa de mostrá-los, para não aparecer o mesmo horário duas vezes.
   */
  convertidos: string[];
};

export const PREFERENCIAS_VAZIAS: PreferenciasAtendimento = {
  linkAgendamento: null,
  horario: null,
  chavePix: null,
  convertidos: [],
};

/** Quantos compromissos convertidos ficam lembrados (os mais antigos já saíram da Agenda). */
const MAX_CONVERTIDOS = 500;

/** O horário guardado; o formato antigo (`expediente`) vira o novo. */
function lerHorarioGuardado(p: {
  horario?: unknown;
  expediente?: unknown;
}): HorarioAtendimento | null {
  return (
    lerHorario(p.horario) ?? (p.horario === undefined ? deExpedienteAntigo(p.expediente) : null)
  );
}

export function obterPreferencias(banco: Banco): PreferenciasAtendimento {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_PREFERENCIAS],
  );
  if (!v) return { ...PREFERENCIAS_VAZIAS, convertidos: [] };
  try {
    const p = JSON.parse(v) as Partial<PreferenciasAtendimento> & { expediente?: unknown };
    return {
      linkAgendamento: typeof p.linkAgendamento === 'string' ? p.linkAgendamento : null,
      horario: lerHorarioGuardado(p),
      chavePix: typeof p.chavePix === 'string' ? p.chavePix : null,
      convertidos: Array.isArray(p.convertidos)
        ? p.convertidos.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return { ...PREFERENCIAS_VAZIAS, convertidos: [] };
  }
}

/** Só `https://`: o link vai para mensagens de pacientes. */
export function linkAgendamentoValido(link: string): boolean {
  try {
    const u = new URL(link.trim());
    return u.protocol === 'https:' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** Grava só o que veio (o resto fica como estava). */
export function salvarPreferencias(
  banco: Banco,
  mudancas: Partial<PreferenciasAtendimento>,
  agora = new Date(),
): PreferenciasAtendimento {
  const erros: Record<string, string> = {};
  const atual = obterPreferencias(banco);
  const novo = { ...atual };
  if ('linkAgendamento' in mudancas) {
    const link = mudancas.linkAgendamento?.trim() || null;
    if (link && !linkAgendamentoValido(link))
      erros.linkAgendamento = 'Cole o link inteiro, começando por https://';
    novo.linkAgendamento = link;
  }
  if ('horario' in mudancas) {
    const h = mudancas.horario;
    if (h) {
      const limpo = lerHorario(h);
      const e = limpo ? conferirHorario(h) : { horario: 'Cadastre pelo menos um período.' };
      for (const [k, m] of Object.entries(e))
        erros[k.startsWith('horario') ? k : `horario.${k}`] = m;
      novo.horario = limpo;
    } else novo.horario = null;
  }
  if ('chavePix' in mudancas) novo.chavePix = mudancas.chavePix?.trim() || null;
  if (mudancas.convertidos)
    novo.convertidos = [...new Set([...atual.convertidos, ...mudancas.convertidos])].slice(
      -MAX_CONVERTIDOS,
    );
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_PREFERENCIAS, JSON.stringify(novo)],
  );
  return novo;
}
