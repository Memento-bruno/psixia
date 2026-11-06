// Preferências do atendimento (Grupo F, pedido do Bruno, 06/11): o link da página de agendamento da
// psicóloga (Google Agenda ou Calendly), o horário de atendimento (para a Agenda achar os horários
// livres e sugerir a lista de espera) e a chave Pix das respostas rápidas do WhatsApp Business.
// Fica em `configuracoes`, então sincroniza com os outros aparelhos.
import { type Banco, uuidv7, valor } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export const CHAVE_PREFERENCIAS = 'agenda.preferencias';

export type Expediente = {
  /** Dias da semana de atendimento (0 = domingo). */
  dias: number[];
  /** `HH:MM`. */
  de: string;
  ate: string;
};

export type PreferenciasAtendimento = {
  linkAgendamento: string | null;
  expediente: Expediente | null;
  chavePix: string | null;
  /**
   * Compromissos do Google ou do Outlook que viraram sessão ("Transformar em sessão"): a Agenda
   * deixa de mostrá-los, para não aparecer o mesmo horário duas vezes.
   */
  convertidos: string[];
};

export const PREFERENCIAS_VAZIAS: PreferenciasAtendimento = {
  linkAgendamento: null,
  expediente: null,
  chavePix: null,
  convertidos: [],
};

/** Quantos compromissos convertidos ficam lembrados (os mais antigos já saíram da Agenda). */
const MAX_CONVERTIDOS = 500;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function lerExpediente(x: unknown): Expediente | null {
  const e = x as Partial<Expediente> | null;
  if (!e || !Array.isArray(e.dias) || typeof e.de !== 'string' || typeof e.ate !== 'string')
    return null;
  if (!HORA.test(e.de) || !HORA.test(e.ate) || e.ate <= e.de) return null;
  const dias = e.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  return dias.length ? { dias: [...new Set(dias)].sort(), de: e.de, ate: e.ate } : null;
}

export function obterPreferencias(banco: Banco): PreferenciasAtendimento {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_PREFERENCIAS],
  );
  if (!v) return { ...PREFERENCIAS_VAZIAS, convertidos: [] };
  try {
    const p = JSON.parse(v) as Partial<PreferenciasAtendimento>;
    return {
      linkAgendamento: typeof p.linkAgendamento === 'string' ? p.linkAgendamento : null,
      expediente: lerExpediente(p.expediente),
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
  if ('expediente' in mudancas) {
    const e = mudancas.expediente;
    if (e) {
      if (!HORA.test(e.de) || !HORA.test(e.ate)) erros.expediente = 'Horário inválido.';
      else if (e.ate <= e.de) erros.expediente = 'O fim do atendimento é antes do começo.';
      else if (!e.dias.length) erros.expediente = 'Escolha pelo menos um dia.';
      novo.expediente = lerExpediente(e);
    } else novo.expediente = null;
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
