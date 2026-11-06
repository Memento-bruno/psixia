// Clínico com IA no aparelho (06/11): metas do plano terapêutico com nota de progresso por sessão,
// a medida curta de aliança no fim da sessão, horas de supervisão recebida e o modelo de evolução
// escolhido em Configurações. Tudo no banco cifrado; sincroniza como o resto.
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';
import { generateKeyBetween } from 'fractional-indexing';
import { ITENS_ALIANCA, mediaAlianca } from '../app/alianca';
import type { EscolhaModelo, PreferenciasEvolucao } from '../app/evolucao';
import { ErroValidacao } from './pacientes';

export type StatusMeta = (typeof schema.STATUS_META)[number];

export type DadosMeta = {
  texto: string;
  prazo: string | null;
  indicador: string | null;
  status: StatusMeta;
};

export type PontoProgresso = { sessaoId: string; data: string; nota: number };

export type Meta = DadosMeta & {
  id: string;
  origem: string | null;
  /** Notas das sessões, da mais antiga para a mais recente (sem as sessões da lixeira). */
  progresso: PontoProgresso[];
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const t = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);

function conferirMeta(d: DadosMeta): DadosMeta {
  const erros: Record<string, string> = {};
  if (!d.texto.trim()) erros.texto = 'Escreva a meta.';
  if (d.prazo && !DATA.test(d.prazo)) erros.prazo = 'Data inválida.';
  if (!schema.STATUS_META.includes(d.status)) erros.status = 'Situação inválida.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return { texto: d.texto.trim(), prazo: t(d.prazo), indicador: t(d.indicador), status: d.status };
}

export function listarMetas(banco: Banco, pacienteId: string): Meta[] {
  const metas = banco.all<{
    id: string;
    texto: string;
    prazo: string | null;
    indicador: string | null;
    status: StatusMeta;
    origem: string | null;
  }>(
    `SELECT id, texto, prazo, indicador, status, origem FROM metas_terapeuticas
      WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY ordem, criado_em`,
    [pacienteId],
  );
  const pontos = banco.all<{ meta_id: string; sessao_id: string; data: string; nota: number }>(
    `SELECT p.meta_id, p.sessao_id, COALESCE(s.data, p.data) AS data, p.nota
       FROM progresso_metas p
       JOIN metas_terapeuticas m ON m.id = p.meta_id
       JOIN sessoes s ON s.id = p.sessao_id AND s.excluido_em IS NULL
      WHERE m.paciente_id = ? AND p.excluido_em IS NULL
      ORDER BY data, s.hora_inicio`,
    [pacienteId],
  );
  return metas.map((m) => ({
    ...m,
    progresso: pontos
      .filter((p) => p.meta_id === m.id)
      .map((p) => ({ sessaoId: p.sessao_id, data: p.data, nota: Number(p.nota) })),
  }));
}

function ultimaOrdem(banco: Banco, pacienteId: string): string | null {
  return (
    valor<string>(
      banco,
      'SELECT max(ordem) FROM metas_terapeuticas WHERE paciente_id = ? AND excluido_em IS NULL',
      [pacienteId],
    ) ?? null
  );
}

/** Cria (sem `id`) ou edita uma meta. Devolve o id. */
export function salvarMeta(
  banco: Banco,
  pedido: { id: string | null; pacienteId: string; dados: DadosMeta; origem?: string },
  agora = new Date(),
): string {
  const d = conferirMeta(pedido.dados);
  const iso = agora.toISOString();
  if (pedido.id) {
    banco.run(
      `UPDATE metas_terapeuticas SET texto = ?, prazo = ?, indicador = ?, status = ?, atualizado_em = ?
        WHERE id = ? AND excluido_em IS NULL`,
      [d.texto, d.prazo, d.indicador, d.status, iso, pedido.id],
    );
    return pedido.id;
  }
  const id = uuidv7();
  inserir(banco, schema.metas_terapeuticas, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    paciente_id: pedido.pacienteId,
    ...d,
    ordem: generateKeyBetween(ultimaOrdem(banco, pedido.pacienteId), null),
    origem: pedido.origem ?? 'manual',
  });
  return id;
}

/** Várias metas de uma vez (as sugeridas pela IA, ou as linhas do plano em texto). */
export function criarMetas(
  banco: Banco,
  pacienteId: string,
  metas: readonly DadosMeta[],
  origem: string,
  agora = new Date(),
): string[] {
  return emTransacao(banco, () =>
    metas.map((dados) => salvarMeta(banco, { id: null, pacienteId, dados, origem }, agora)),
  );
}

export function excluirMeta(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE metas_terapeuticas SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}

// ─── Na sessão: nota das metas e aliança ────────────────────────────────────────────────────

export type QuemRespondeu = (typeof schema.QUEM_RESPONDEU_ALIANCA)[number];
export type DadosAlianca = { respostas: number[]; respondidoPor: QuemRespondeu };

export type Acompanhamento = {
  /** Nota de 0 a 10 por meta (só as que receberam nota). */
  notas: Record<string, number>;
  alianca: DadosAlianca | null;
};

export function acompanhamentoDaSessao(banco: Banco, sessaoId: string): Acompanhamento {
  const notas = Object.fromEntries(
    banco
      .all<{ meta_id: string; nota: number }>(
        'SELECT meta_id, nota FROM progresso_metas WHERE sessao_id = ? AND excluido_em IS NULL',
        [sessaoId],
      )
      .map((r) => [r.meta_id, Number(r.nota)]),
  );
  const a = banco.all<{ respostas: string; respondido_por: QuemRespondeu }>(
    'SELECT respostas, respondido_por FROM aliancas_sessao WHERE sessao_id = ? AND excluido_em IS NULL',
    [sessaoId],
  )[0];
  return {
    notas,
    alianca: a ? { respostas: JSON.parse(a.respostas), respondidoPor: a.respondido_por } : null,
  };
}

const notaValida = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10;

/**
 * Grava as notas das metas e a aliança de uma sessão. Nota `null` tira a nota; `alianca: null`
 * tira a medida; `alianca` ausente não mexe nela.
 */
export function salvarAcompanhamento(
  banco: Banco,
  pedido: {
    sessaoId: string;
    notas: Record<string, number | null>;
    alianca?: DadosAlianca | null;
  },
  agora = new Date(),
) {
  const sessao = banco.all<{ paciente_id: string; data: string | null }>(
    'SELECT paciente_id, data FROM sessoes WHERE id = ? AND excluido_em IS NULL',
    [pedido.sessaoId],
  )[0];
  if (!sessao) throw new Error('Sessão não encontrada.');
  const data = sessao.data ?? agora.toISOString().slice(0, 10);
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const [metaId, nota] of Object.entries(pedido.notas)) {
      const daPaciente = valor<string>(
        banco,
        'SELECT paciente_id FROM metas_terapeuticas WHERE id = ?',
        [metaId],
      );
      if (daPaciente !== sessao.paciente_id) continue;
      if (nota === null) {
        banco.run(
          `UPDATE progresso_metas SET excluido_em = ?, atualizado_em = ?
            WHERE meta_id = ? AND sessao_id = ? AND excluido_em IS NULL`,
          [iso, iso, metaId, pedido.sessaoId],
        );
        continue;
      }
      if (!notaValida(nota)) throw new ErroValidacao({ [metaId]: 'Nota de 0 a 10.' });
      banco.run(
        `INSERT INTO progresso_metas (id, criado_em, atualizado_em, meta_id, sessao_id, data, nota)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(meta_id, sessao_id) DO UPDATE SET nota = excluded.nota, data = excluded.data,
           atualizado_em = excluded.atualizado_em, excluido_em = NULL`,
        [uuidv7(), iso, iso, metaId, pedido.sessaoId, data, nota],
      );
    }
    if (pedido.alianca === undefined) return;
    if (pedido.alianca === null) {
      banco.run(
        `UPDATE aliancas_sessao SET excluido_em = ?, atualizado_em = ?
          WHERE sessao_id = ? AND excluido_em IS NULL`,
        [iso, iso, pedido.sessaoId],
      );
      return;
    }
    const { respostas, respondidoPor } = pedido.alianca;
    if (respostas.length !== ITENS_ALIANCA.length || !respostas.every(notaValida))
      throw new ErroValidacao({ alianca: 'Responda os itens de 0 a 10.' });
    if (!schema.QUEM_RESPONDEU_ALIANCA.includes(respondidoPor))
      throw new ErroValidacao({ alianca: 'Quem respondeu?' });
    banco.run(
      `INSERT INTO aliancas_sessao
         (id, criado_em, atualizado_em, paciente_id, sessao_id, data, versao, respostas, media, respondido_por)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(sessao_id) DO UPDATE SET respostas = excluded.respostas, media = excluded.media,
         respondido_por = excluded.respondido_por, data = excluded.data,
         atualizado_em = excluded.atualizado_em, excluido_em = NULL`,
      [
        uuidv7(),
        iso,
        iso,
        sessao.paciente_id,
        pedido.sessaoId,
        data,
        JSON.stringify(respostas),
        mediaAlianca(respostas),
        respondidoPor,
      ],
    );
  });
}

export type PontoAlianca = {
  sessaoId: string;
  data: string;
  media: number;
  respostas: number[];
  respondidoPor: QuemRespondeu;
};

export function listarAliancas(banco: Banco, pacienteId: string): PontoAlianca[] {
  return banco
    .all<{
      sessao_id: string;
      data: string;
      media: number;
      respostas: string;
      respondido_por: QuemRespondeu;
    }>(
      `SELECT a.sessao_id, COALESCE(s.data, a.data) AS data, a.media, a.respostas, a.respondido_por
         FROM aliancas_sessao a JOIN sessoes s ON s.id = a.sessao_id AND s.excluido_em IS NULL
        WHERE a.paciente_id = ? AND a.excluido_em IS NULL
        ORDER BY data, s.hora_inicio`,
      [pacienteId],
    )
    .map((a) => ({
      sessaoId: a.sessao_id,
      data: a.data,
      media: Number(a.media),
      respostas: JSON.parse(a.respostas),
      respondidoPor: a.respondido_por,
    }));
}

// ─── Horas de supervisão recebida ───────────────────────────────────────────────────────────

export type DadosHoraSupervisao = {
  data: string;
  duracaoMin: number;
  supervisora: string | null;
  modalidade: 'individual' | 'grupo' | null;
  temas: string | null;
};
export type HoraSupervisao = DadosHoraSupervisao & { id: string };

export function listarHorasSupervisao(banco: Banco): HoraSupervisao[] {
  return banco
    .all<{
      id: string;
      data: string;
      duracao_min: number;
      supervisora: string | null;
      modalidade: 'individual' | 'grupo' | null;
      temas: string | null;
    }>(
      `SELECT id, data, duracao_min, supervisora, modalidade, temas FROM horas_supervisao
        WHERE excluido_em IS NULL ORDER BY data DESC, criado_em DESC`,
    )
    .map((h) => ({
      id: h.id,
      data: h.data,
      duracaoMin: Number(h.duracao_min),
      supervisora: h.supervisora,
      modalidade: h.modalidade,
      temas: h.temas,
    }));
}

export function salvarHoraSupervisao(
  banco: Banco,
  id: string | null,
  d: DadosHoraSupervisao,
  agora = new Date(),
): string {
  const erros: Record<string, string> = {};
  if (!DATA.test(d.data)) erros.data = 'Escolha a data.';
  if (!(Number.isInteger(d.duracaoMin) && d.duracaoMin > 0 && d.duracaoMin <= 24 * 60))
    erros.duracao = 'Duração em minutos.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  const modalidade =
    d.modalidade === 'grupo' || d.modalidade === 'individual' ? d.modalidade : null;
  if (id) {
    banco.run(
      `UPDATE horas_supervisao SET data = ?, duracao_min = ?, supervisora = ?, modalidade = ?,
         temas = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL`,
      [d.data, d.duracaoMin, t(d.supervisora), modalidade, t(d.temas), iso, id],
    );
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.horas_supervisao, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    data: d.data,
    duracao_min: d.duracaoMin,
    supervisora: t(d.supervisora),
    modalidade,
    temas: t(d.temas),
  });
  return novo;
}

export function excluirHoraSupervisao(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE horas_supervisao SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}

// ─── Modelo de evolução (Configurações › Transcrição e IA) ─────────────────────────────────

export const CHAVE_EVOLUCAO = 'evolucao.modelo';
// Os ids de app/evolucao.ts (que não entra aqui: o worker não carrega o que é da tela).
const MODELOS: readonly EscolhaModelo[] = ['cfp', 'soap', 'dap', 'birp', 'proprio'];

export function preferenciasEvolucao(banco: Banco): PreferenciasEvolucao {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_EVOLUCAO],
  );
  try {
    const p = v ? (JSON.parse(v) as Partial<PreferenciasEvolucao>) : {};
    const proprio =
      p.proprio && Array.isArray(p.proprio.secoes)
        ? {
            nome: String(p.proprio.nome ?? '').trim() || 'Meu modelo',
            secoes: p.proprio.secoes.map(String).filter((s) => s.trim()),
          }
        : null;
    const padrao = p.padrao === 'proprio' ? (proprio?.secoes.length ? 'proprio' : 'cfp') : p.padrao;
    return {
      padrao: padrao && MODELOS.includes(padrao) ? padrao : 'cfp',
      proprio,
    };
  } catch {
    return { padrao: 'cfp', proprio: null };
  }
}

export function salvarPreferenciasEvolucao(
  banco: Banco,
  p: PreferenciasEvolucao,
  agora = new Date(),
) {
  const secoes = p.proprio?.secoes.map((s) => s.trim()).filter(Boolean) ?? [];
  if (!MODELOS.includes(p.padrao)) throw new ErroValidacao({ padrao: 'Modelo desconhecido.' });
  if (p.padrao === 'proprio' && !secoes.length)
    throw new ErroValidacao({ secoes: 'Escreva ao menos uma parte do seu modelo.' });
  const limpo: PreferenciasEvolucao = {
    padrao: p.padrao,
    proprio: secoes.length
      ? { nome: p.proprio?.nome.trim() || 'Meu modelo', secoes: secoes.slice(0, 12) }
      : null,
  };
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_EVOLUCAO, JSON.stringify(limpo)],
  );
}
