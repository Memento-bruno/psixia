// Lista de espera (Grupo F, pedido do Bruno, 06/11): quem quer um horário e ainda não tem. Pode ser
// alguém que ainda não é paciente (só nome e contato) ou um paciente do consultório. Sincroniza como
// as outras tabelas (uma linha por pessoa), para dois aparelhos poderem anotar sem internet.
import { type Banco, inserir, schema, uuidv7 } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export const PRIORIDADES = ['alta', 'normal', 'baixa'] as const;
export type Prioridade = (typeof PRIORIDADES)[number];
export const TURNOS = ['manha', 'tarde', 'noite'] as const;
export type Turno = (typeof TURNOS)[number];

export type DadosEspera = {
  pacienteId: string | null;
  nome: string;
  celular: string | null;
  email: string | null;
  /** Dias da semana que servem (0 = domingo). Vazio = qualquer dia. */
  dias: number[];
  /** Vazio = qualquer turno. */
  turnos: Turno[];
  prioridade: Prioridade;
  observacao: string | null;
  /** `AAAA-MM-DD`. */
  entrada: string;
};

export type Espera = DadosEspera & {
  id: string;
  avisadoEm: string | null;
  resolvidoEm: string | null;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const limpo = (s: string | null | undefined) => (s?.trim() ? s.trim().replace(/\s+/g, ' ') : null);

function lerLista<T>(v: string | null, validos: (x: unknown) => x is T): T[] {
  if (!v) return [];
  try {
    const l = JSON.parse(v) as unknown;
    return Array.isArray(l) ? l.filter(validos) : [];
  } catch {
    return [];
  }
}

const ehDia = (x: unknown): x is number => Number.isInteger(x) && Number(x) >= 0 && Number(x) <= 6;
const ehTurno = (x: unknown): x is Turno => TURNOS.includes(x as Turno);

/** Toda a lista (quem já saiu também, para o histórico); a tela separa. */
export function listarEspera(banco: Banco): Espera[] {
  return banco
    .all<{
      id: string;
      paciente_id: string | null;
      nome: string;
      celular: string | null;
      email: string | null;
      dias: string | null;
      turnos: string | null;
      prioridade: string;
      observacao: string | null;
      entrada: string;
      avisado_em: string | null;
      resolvido_em: string | null;
    }>(
      `SELECT id, paciente_id, nome, celular, email, dias, turnos, prioridade, observacao, entrada,
              avisado_em, resolvido_em
         FROM lista_espera WHERE excluido_em IS NULL ORDER BY entrada, criado_em`,
    )
    .map((l) => ({
      id: l.id,
      pacienteId: l.paciente_id,
      nome: l.nome,
      celular: l.celular,
      email: l.email,
      dias: lerLista(l.dias, ehDia).sort(),
      turnos: lerLista(l.turnos, ehTurno),
      prioridade: PRIORIDADES.includes(l.prioridade as Prioridade)
        ? (l.prioridade as Prioridade)
        : 'normal',
      observacao: l.observacao,
      entrada: l.entrada,
      avisadoEm: l.avisado_em,
      resolvidoEm: l.resolvido_em,
    }));
}

export function validarEspera(d: DadosEspera): DadosEspera {
  const erros: Record<string, string> = {};
  const nome = limpo(d.nome);
  if (!nome) erros.nome = 'Digite o nome.';
  const celular = limpo(d.celular);
  const email = limpo(d.email);
  if (!d.pacienteId && !celular && !email)
    erros.celular = 'Deixe um celular ou e-mail para avisar quando abrir um horário.';
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = 'E-mail inválido.';
  if (!DATA.test(d.entrada)) erros.entrada = 'Diga quando entrou na lista.';
  if (!PRIORIDADES.includes(d.prioridade)) erros.prioridade = 'Escolha a prioridade.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return {
    pacienteId: d.pacienteId || null,
    nome: nome as string,
    celular,
    email,
    dias: [...new Set(d.dias.filter(ehDia))].sort(),
    turnos: [...new Set(d.turnos.filter(ehTurno))],
    prioridade: d.prioridade,
    observacao: d.observacao?.trim() || null,
    entrada: d.entrada,
  };
}

/** Cria (`id` nulo) ou edita; devolve o id. */
export function salvarEspera(
  banco: Banco,
  id: string | null,
  dados: DadosEspera,
  agora = new Date(),
): string {
  const d = validarEspera(dados);
  const iso = agora.toISOString();
  const colunas = {
    paciente_id: d.pacienteId,
    nome: d.nome,
    celular: d.celular,
    email: d.email,
    dias: d.dias.length ? JSON.stringify(d.dias) : null,
    turnos: d.turnos.length ? JSON.stringify(d.turnos) : null,
    prioridade: d.prioridade,
    observacao: d.observacao,
    entrada: d.entrada,
  };
  if (id) {
    banco.run(
      `UPDATE lista_espera SET paciente_id = ?, nome = ?, celular = ?, email = ?, dias = ?,
         turnos = ?, prioridade = ?, observacao = ?, entrada = ?, atualizado_em = ?
       WHERE id = ? AND excluido_em IS NULL`,
      [...Object.values(colunas), iso, id],
    );
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.lista_espera, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    ...colunas,
  });
  return novo;
}

/**
 * Tira da lista (agendou, virou paciente ou desistiu) ou põe de volta (`dia` nulo). Com
 * `pacienteId`, a pessoa nova passa a apontar para o paciente cadastrado.
 */
export function resolverEspera(
  banco: Banco,
  id: string,
  dia: string | null,
  pacienteId?: string | null,
  agora = new Date(),
) {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE lista_espera SET resolvido_em = ?, paciente_id = coalesce(?, paciente_id),
       atualizado_em = ? WHERE id = ? AND excluido_em IS NULL`,
    [dia, pacienteId ?? null, iso, id],
  );
}

/** Anota o dia do aviso de horário livre (para não mandar dois no mesmo dia sem perceber). */
export function marcarAvisado(banco: Banco, id: string, dia: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run(
    'UPDATE lista_espera SET avisado_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
    [dia, iso, id],
  );
}

export function excluirEspera(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE lista_espera SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}
