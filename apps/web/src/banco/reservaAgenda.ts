// Reserva automática da agenda pública (ADR 0028, fase 7), no banco dela:
// - a conta do paciente (só o código embaralhado que o servidor da agenda conhece) fica ligada ao
//   paciente quando ela confirma o 1º pedido feito com login;
// - a liberação vale depois do 1º atendimento (presença marcada), ou na hora com "Liberar agora";
//   alta, inativo ou "Revogar" tiram a liberação. O app avisa o servidor na busca seguinte;
// - a reserva que chega vira sessão com id fixo (dois aparelhos não duplicam). Se o horário já
//   tinha sessão, entra como conflito para ela resolver; o cancelamento do paciente manda a sessão
//   para a lixeira (só se ainda não aconteceu nada nela).
import { CODIGO_CONTA, type PacoteReserva, paraHora } from '@psixia/core';
import { abrirSelado, deBase64, prontoCaixa } from '@psixia/crypto/caixa';
import { type Banco, emTransacao, inserir, schema, valor } from '@psixia/db';
import { chavesDaCaixa } from './agendaPublica';
import { gravarEnderecoDaArea } from './areaPaciente';
import { arquivarSessoes, criarSessao } from './sessoes';

export type SituacaoConta = 'ligada' | 'liberar' | 'liberada' | 'revogar' | 'revogada';
export type ContaAgenda = {
  codigo: string;
  pacienteId: string;
  situacao: SituacaoConta;
  liberadaEm: string | null;
  revogadaEm: string | null;
};

export type SituacaoReserva = 'marcada' | 'conflito' | 'cancelada' | 'sem_paciente';
export type ReservaAgenda = {
  id: string;
  pacienteId: string | null;
  sessaoId: string | null;
  data: string;
  minuto: number;
  duracaoMin: number;
  situacao: SituacaoReserva;
  recebidaEm: string;
  canceladaEm: string | null;
};

/** O que o servidor da agenda manda de cada reserva (só o código e o horário, mais os selados). */
export type ReservaDoServidor = {
  id: string;
  codigo: string;
  data: string;
  min: number;
  duracao: number;
  pacote: string;
  criada_em: number;
  cancelada_em: number | null;
  pacote_cancelamento: string | null;
  entregue: number;
};

type Linha = Record<string, string | number | null>;

const contaDe = (l: Linha): ContaAgenda => ({
  codigo: String(l.id),
  pacienteId: String(l.paciente_id),
  situacao: l.situacao as SituacaoConta,
  liberadaEm: (l.liberada_em as string | null) ?? null,
  revogadaEm: (l.revogada_em as string | null) ?? null,
});

const reservaDe = (l: Linha): ReservaAgenda => ({
  id: String(l.id),
  pacienteId: (l.paciente_id as string | null) ?? null,
  sessaoId: (l.sessao_id as string | null) ?? null,
  data: String(l.data),
  minuto: Number(l.minuto),
  duracaoMin: Number(l.duracao_min),
  situacao: l.situacao as SituacaoReserva,
  recebidaEm: String(l.recebida_em),
  canceladaEm: (l.cancelada_em as string | null) ?? null,
});

// ─── A conta do paciente ─────────────────────────────────────────────────────────────────────

/** Liga a conta ao paciente (ao confirmar o pedido feito com login). Não mexe se já existe. */
export function ligarConta(banco: Banco, pacienteId: string, codigo: string, agora = new Date()) {
  if (!CODIGO_CONTA.test(codigo)) return;
  // A área do paciente (ADR 0029), se já ligada por convite, passa a ter o endereço da caixa.
  gravarEnderecoDaArea(banco, pacienteId, codigo, agora);
  const iso = agora.toISOString();
  const atual = banco.all<Linha>('SELECT * FROM contas_agenda WHERE id = ?', [codigo])[0];
  if (atual && !atual.excluido_em) {
    if (atual.paciente_id !== pacienteId)
      banco.run('UPDATE contas_agenda SET paciente_id = ?, atualizado_em = ? WHERE id = ?', [
        pacienteId,
        iso,
        codigo,
      ]);
    return;
  }
  if (atual)
    banco.run(
      `UPDATE contas_agenda SET excluido_em = NULL, paciente_id = ?, situacao = 'ligada',
       liberada_em = NULL, revogada_em = NULL, atualizado_em = ? WHERE id = ?`,
      [pacienteId, iso, codigo],
    );
  else
    inserir(banco, schema.contas_agenda, {
      id: codigo,
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: pacienteId,
      situacao: 'ligada',
    });
}

export const contasDoPaciente = (banco: Banco, pacienteId: string): ContaAgenda[] =>
  banco
    .all<Linha>(
      'SELECT * FROM contas_agenda WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY criado_em',
      [pacienteId],
    )
    .map(contaDe);

/** "Liberar agora" (sem esperar o 1º atendimento) ou "Revogar", para todas as contas do paciente. */
export function mudarLiberacao(
  banco: Banco,
  pacienteId: string,
  liberar: boolean,
  agora = new Date(),
): ContaAgenda[] {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE contas_agenda SET situacao = ?, atualizado_em = ? WHERE paciente_id = ?
     AND excluido_em IS NULL AND situacao IN (${liberar ? "'ligada', 'revogar', 'revogada'" : "'ligada', 'liberar', 'liberada'"})`,
    [liberar ? 'liberar' : 'revogar', iso, pacienteId],
  );
  return contasDoPaciente(banco, pacienteId);
}

/**
 * O que o app precisa avisar ao servidor na próxima busca. Antes, aplica as regras: conta ligada
 * cujo paciente já teve um atendimento (presença marcada) passa a liberar; conta liberada de
 * paciente que saiu de "ativo" (alta, inativo) passa a revogar.
 */
export function contasParaAvisar(
  banco: Banco,
  agora = new Date(),
): { liberar: string[]; revogar: string[] } {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE contas_agenda SET situacao = 'liberar', atualizado_em = ?
     WHERE excluido_em IS NULL AND situacao = 'ligada' AND EXISTS (
       SELECT 1 FROM sessoes s WHERE s.paciente_id = contas_agenda.paciente_id
       AND s.excluido_em IS NULL AND s.presenca = 'presente')
     AND EXISTS (SELECT 1 FROM pacientes p WHERE p.id = contas_agenda.paciente_id
       AND p.excluido_em IS NULL AND p.status = 'ativo')`,
    [iso],
  );
  banco.run(
    `UPDATE contas_agenda SET situacao = 'revogar', atualizado_em = ?
     WHERE excluido_em IS NULL AND situacao IN ('liberar', 'liberada') AND NOT EXISTS (
       SELECT 1 FROM pacientes p WHERE p.id = contas_agenda.paciente_id
       AND p.excluido_em IS NULL AND p.status = 'ativo')`,
    [iso],
  );
  const de = (s: SituacaoConta) =>
    banco
      .all<{ id: string }>(
        'SELECT id FROM contas_agenda WHERE excluido_em IS NULL AND situacao = ? LIMIT 500',
        [s],
      )
      .map((l) => l.id);
  return { liberar: de('liberar'), revogar: de('revogar') };
}

/** O servidor recebeu o aviso: liberadas e revogadas valem. */
export function contasAvisadas(
  banco: Banco,
  a: { liberar: readonly string[]; revogar: readonly string[] },
  agora = new Date(),
) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const c of a.liberar)
      banco.run(
        `UPDATE contas_agenda SET situacao = 'liberada', liberada_em = ?, atualizado_em = ?
         WHERE id = ? AND situacao = 'liberar'`,
        [iso, iso, c],
      );
    for (const c of a.revogar)
      banco.run(
        `UPDATE contas_agenda SET situacao = 'revogada', revogada_em = ?, atualizado_em = ?
         WHERE id = ? AND situacao = 'revogar'`,
        [iso, iso, c],
      );
  });
}

// ─── As reservas ─────────────────────────────────────────────────────────────────────────────

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** A sessão marcada que cruza o horário (sem contar a da própria reserva). */
function conflitoCom(
  banco: Banco,
  data: string,
  minuto: number,
  duracao: number,
  semSessao: string,
): boolean {
  const sessoes = banco.all<{ hora_inicio: string | null; duracao_min: number | null }>(
    `SELECT hora_inicio, duracao_min FROM sessoes WHERE data = ? AND excluido_em IS NULL
     AND id <> ? AND hora_inicio IS NOT NULL AND (presenca IS NULL OR presenca <> 'falta_justificada')`,
    [data, semSessao],
  );
  return sessoes.some((s) => {
    const [h, m] = (s.hora_inicio as string).split(':').map(Number) as [number, number];
    const a = h * 60 + m;
    return a < minuto + duracao && minuto < a + (s.duracao_min ?? 50);
  });
}

/**
 * Recebe as reservas e cancelamentos que o servidor mandou: abre os selados, confere contra o que o
 * servidor diz (código, dia e hora), cria ou cancela a sessão. Devolve o que já foi tratado (o
 * servidor para de mandar) e o que mudou, para a tela avisar.
 */
export async function receberReservasAgenda(
  banco: Banco,
  reservas: readonly ReservaDoServidor[],
  agora = new Date(),
): Promise<{
  vistas: { id: string; ate: 1 | 2 }[];
  novas: number;
  conflitos: number;
  canceladas: number;
  /** As que viraram sessão agora (a tela confere contra as outras agendas dela). */
  criadas: { id: string; data: string; minuto: number; duracaoMin: number }[];
}> {
  const chaves = chavesDaCaixa(banco);
  if (!chaves) throw new Error('Agenda pública não criada.');
  await prontoCaixa();
  const abrir = (p: string | null): PacoteReserva | null => {
    if (!p) return null;
    try {
      return JSON.parse(
        new TextDecoder().decode(abrirSelado(chaves, deBase64(p))),
      ) as PacoteReserva;
    } catch {
      return null;
    }
  };
  const vistas: { id: string; ate: 1 | 2 }[] = [];
  let novas = 0;
  let conflitos = 0;
  let canceladas = 0;
  const criadas: { id: string; data: string; minuto: number; duracaoMin: number }[] = [];
  const iso = agora.toISOString();
  for (const r of reservas) {
    if (typeof r?.id !== 'string' || !/^[A-Za-z0-9_-]{16,44}$/.test(r.id)) continue;
    const ja = banco.all<Linha>('SELECT * FROM reservas_agenda WHERE id = ?', [r.id])[0];
    // A reserva: confere o selado contra o que o servidor diz.
    if (!ja) {
      const p = abrir(r.pacote);
      const ok =
        p?.tipo === 'reserva' &&
        p.envio === r.id &&
        DATA.test(r.data) &&
        p.horario?.data === r.data &&
        p.horario.min === r.min &&
        Number.isInteger(r.min) &&
        r.min >= 0 &&
        r.min < 1440 &&
        Number.isInteger(r.duracao) &&
        r.duracao >= 10 &&
        r.duracao <= 240 &&
        CODIGO_CONTA.test(String(r.codigo));
      if (!ok) {
        // Adulterada: o app não cria nada, e o servidor para de mandar.
        vistas.push({ id: r.id, ate: 2 });
        continue;
      }
      const conta = banco.all<Linha>(
        "SELECT * FROM contas_agenda WHERE id = ? AND excluido_em IS NULL AND situacao IN ('liberar', 'liberada')",
        [r.codigo],
      )[0];
      const pacienteId = (conta?.paciente_id as string | undefined) ?? null;
      let sessaoId: string | null = null;
      let situacao: SituacaoReserva = 'sem_paciente';
      emTransacao(banco, () => {
        if (pacienteId) {
          const conflito = conflitoCom(banco, r.data, r.min, r.duracao, r.id);
          sessaoId = criarSessao(
            banco,
            pacienteId,
            {
              data: r.data,
              hora_inicio: paraHora(r.min),
              duracao_min: r.duracao,
              presenca: null,
              paga: null,
              valor_centavos: null,
              objetivo: null,
              evolucao: null,
              observacoes: 'Reservada pelo paciente na agenda pública.',
            },
            agora,
            r.id,
          );
          situacao = conflito ? 'conflito' : 'marcada';
          if (conflito) conflitos++;
          else {
            novas++;
            criadas.push({ id: r.id, data: r.data, minuto: r.min, duracaoMin: r.duracao });
          }
        }
        inserir(banco, schema.reservas_agenda, {
          id: r.id,
          criado_em: iso,
          atualizado_em: iso,
          paciente_id: pacienteId,
          sessao_id: sessaoId,
          data: r.data,
          minuto: r.min,
          duracao_min: r.duracao,
          situacao,
          recebida_em: new Date(r.criada_em).toISOString(),
          visto_ate: 1,
        });
      });
    }
    // O cancelamento (pode chegar junto da reserva, ou depois).
    if (r.cancelada_em !== null && r.pacote_cancelamento) {
      const atual = banco.all<Linha>('SELECT * FROM reservas_agenda WHERE id = ?', [r.id])[0];
      const c = abrir(r.pacote_cancelamento);
      if (
        atual &&
        c?.tipo === 'cancelamento' &&
        c.reserva === r.id &&
        atual.situacao !== 'cancelada'
      ) {
        emTransacao(banco, () => {
          const sessao = atual.sessao_id as string | null;
          // Só manda para a lixeira se nada aconteceu na sessão ainda.
          if (
            sessao &&
            valor<number>(
              banco,
              `SELECT COUNT(*) FROM sessoes WHERE id = ? AND excluido_em IS NULL AND presenca IS NULL
               AND (evolucao IS NULL OR evolucao = '') AND (paga IS NULL OR paga = 0)`,
              [sessao],
            )
          )
            arquivarSessoes(banco, [sessao], agora);
          banco.run(
            `UPDATE reservas_agenda SET situacao = 'cancelada', cancelada_em = ?, visto_ate = 2,
             atualizado_em = ? WHERE id = ?`,
            [new Date(r.cancelada_em as number).toISOString(), iso, r.id],
          );
        });
        canceladas++;
      }
      vistas.push({ id: r.id, ate: 2 });
    } else vistas.push({ id: r.id, ate: 1 });
  }
  return { vistas, novas, conflitos, canceladas, criadas };
}

/** A reserva cruzou com um compromisso das outras agendas (o app confere depois de criar). */
export function marcarConflitoReserva(banco: Banco, id: string, agora = new Date()) {
  banco.run(
    `UPDATE reservas_agenda SET situacao = 'conflito', atualizado_em = ? WHERE id = ?
     AND situacao = 'marcada'`,
    [agora.toISOString(), id],
  );
}

/** Conflito resolvido por ela (manteve o horário ou combinou outro com o paciente). */
export function resolverConflitoReserva(banco: Banco, id: string, agora = new Date()) {
  banco.run(
    `UPDATE reservas_agenda SET situacao = 'marcada', atualizado_em = ? WHERE id = ?
     AND situacao = 'conflito'`,
    [agora.toISOString(), id],
  );
}

export const listarReservasAgenda = (banco: Banco, desde: string): ReservaAgenda[] =>
  banco
    .all<Linha>(
      `SELECT * FROM reservas_agenda WHERE excluido_em IS NULL AND (data >= ? OR situacao = 'conflito')
       ORDER BY data, minuto`,
      [desde],
    )
    .map(reservaDe);
