// Pacotes e mensalidades do paciente (grupo fiscal, 06/11): criar, encerrar, apagar, as parcelas
// (cada uma um pagamento) e qual sessão consome qual pacote. A regra de quem consome o quê está em
// @psixia/core › pacotes (vincularSessoes); aqui ela é aplicada e gravada só onde mudou.
import {
  dividirParcelas,
  fimDoMes,
  hojeLocal,
  type PacoteRegra,
  type Presenca,
  type SessaoDoPacote,
  somarMesesData,
  type TipoPacote,
  vincularSessoes,
} from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7 } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export type Parcela = {
  id: string;
  pacote_id: string;
  numero: number;
  vencimento: string;
  valor_centavos: number;
  paga: boolean;
  pago_em: string | null;
  receita_saude_em: string | null;
  /** NFS-e emitida para esta parcela: o número e o dia em que marcou (vazios = falta emitir). */
  nfse_numero?: string | null;
  nfse_em?: string | null;
};

export type Pacote = {
  id: string;
  tipo: TipoPacote;
  descricao: string | null;
  sessoes_total: number | null;
  inicio: string;
  fim: string | null;
  valor_total_centavos: number;
  encerrado_em: string | null;
  parcelas: Parcela[];
  /** As sessões que consomem o pacote, por data. */
  sessoes: { id: string; data: string | null; presenca: Presenca | null }[];
};

/** Uma parcela com o paciente e o pacote, para o Financeiro e o Receita Saúde. */
export type ParcelaResumo = Parcela & {
  paciente_id: string;
  /** "Pacote de 10 sessões", "Mensalidade"… */
  pacote_nome: string;
  /** Quantas parcelas o pacote tem. */
  de: number;
};

export type NovoPacote = {
  tipo: TipoPacote;
  descricao: string | null;
  /** Tipo `sessoes`: quantas sessões. */
  sessoes_total: number | null;
  /** Tipo `mensal`: quantos meses. */
  meses: number | null;
  /** `AAAA-MM-DD`. */
  inicio: string;
  valor_total_centavos: number;
  parcelas: number;
  /** `AAAA-MM-DD`; vazio = o início. */
  primeiro_vencimento: string | null;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** O nome curto do pacote nas listas. */
export function nomePacote(p: {
  tipo: TipoPacote;
  descricao: string | null;
  sessoes_total: number | null;
}): string {
  if (p.descricao?.trim()) return p.descricao.trim();
  return p.tipo === 'mensal' ? 'Mensalidade' : `Pacote de ${p.sessoes_total ?? 0} sessões`;
}

function pacotesRegra(banco: Banco, pacienteId: string): PacoteRegra[] {
  return banco.all<PacoteRegra>(
    `SELECT id, tipo, sessoes_total, inicio, fim, encerrado_em, criado_em
       FROM pacotes WHERE paciente_id = ? AND excluido_em IS NULL`,
    [pacienteId],
  );
}

/**
 * Refaz qual sessão consome qual pacote para um paciente e grava só as que mudaram (a
 * sincronização leva pouca coisa). Não abre transação: quem chama decide.
 */
export function revincularPacotes(banco: Banco, pacienteId: string, agora = new Date()): void {
  const pacotes = pacotesRegra(banco, pacienteId);
  const sessoes = banco
    .all<{
      id: string;
      data: string | null;
      hora_inicio: string | null;
      presenca: Presenca | null;
      paga: number | null;
      pacote_id: string | null;
    }>(
      `SELECT id, data, hora_inicio, presenca, paga, pacote_id FROM sessoes
        WHERE paciente_id = ? AND excluido_em IS NULL`,
      [pacienteId],
    )
    .map(
      (s): SessaoDoPacote => ({
        ...s,
        paga: s.paga === null ? null : Number(s.paga) === 1,
      }),
    );
  // Sem pacote e nenhuma sessão presa a um: nada a fazer (o caso de quase todo paciente).
  if (!pacotes.length && !sessoes.some((s) => s.pacote_id)) return;
  const novo = vincularSessoes(pacotes, sessoes);
  const iso = agora.toISOString();
  for (const s of sessoes) {
    const p = novo.get(s.id) ?? null;
    if (p !== s.pacote_id)
      banco.run('UPDATE sessoes SET pacote_id = ?, atualizado_em = ? WHERE id = ?', [p, iso, s.id]);
  }
}

/** O mesmo, para os pacientes destas sessões. */
export function revincularPacotesDasSessoes(
  banco: Banco,
  ids: readonly string[],
  agora = new Date(),
): void {
  if (!ids.length) return;
  const pacientes = new Set<string>();
  for (const id of ids) {
    const [r] = banco.all<{ paciente_id: string }>('SELECT paciente_id FROM sessoes WHERE id = ?', [
      id,
    ]);
    if (r) pacientes.add(r.paciente_id);
  }
  for (const p of pacientes) revincularPacotes(banco, p, agora);
}

const lerParcela = (r: Record<string, string | number | null>): Parcela => ({
  id: String(r.id),
  pacote_id: String(r.pacote_id),
  numero: Number(r.numero),
  vencimento: String(r.vencimento),
  valor_centavos: Number(r.valor_centavos),
  paga: Number(r.paga) === 1,
  pago_em: (r.pago_em as string | null) ?? null,
  receita_saude_em: (r.receita_saude_em as string | null) ?? null,
  ...(r.nfse_numero
    ? { nfse_numero: String(r.nfse_numero), nfse_em: (r.nfse_em as string) ?? null }
    : {}),
});

const COLUNAS_PARCELA =
  'id, pacote_id, numero, vencimento, valor_centavos, paga, pago_em, receita_saude_em, nfse_numero, nfse_em';

/** Os pacotes de um paciente, do mais novo para o mais antigo, com parcelas e sessões. */
export function listarPacotes(banco: Banco, pacienteId: string): Pacote[] {
  const pacotes = banco.all<Record<string, string | number | null>>(
    `SELECT id, tipo, descricao, sessoes_total, inicio, fim, valor_total_centavos, encerrado_em
       FROM pacotes WHERE paciente_id = ? AND excluido_em IS NULL
      ORDER BY inicio DESC, criado_em DESC`,
    [pacienteId],
  );
  return pacotes.map((p) => ({
    id: String(p.id),
    tipo: p.tipo as TipoPacote,
    descricao: (p.descricao as string | null) ?? null,
    sessoes_total: p.sessoes_total === null ? null : Number(p.sessoes_total),
    inicio: String(p.inicio),
    fim: (p.fim as string | null) ?? null,
    valor_total_centavos: Number(p.valor_total_centavos),
    encerrado_em: (p.encerrado_em as string | null) ?? null,
    parcelas: banco
      .all<Record<string, string | number | null>>(
        `SELECT ${COLUNAS_PARCELA} FROM parcelas_pacote
          WHERE pacote_id = ? AND excluido_em IS NULL ORDER BY numero`,
        [p.id as string],
      )
      .map(lerParcela),
    sessoes: banco.all<{ id: string; data: string | null; presenca: Presenca | null }>(
      `SELECT id, data, presenca FROM sessoes
        WHERE pacote_id = ? AND excluido_em IS NULL ORDER BY data, hora_inicio`,
      [p.id as string],
    ),
  }));
}

/** Todas as parcelas (de pacotes não apagados), para as contas do Financeiro. */
export function todasAsParcelas(banco: Banco): ParcelaResumo[] {
  return banco
    .all<Record<string, string | number | null>>(
      `SELECT x.id, x.pacote_id, x.numero, x.vencimento, x.valor_centavos, x.paga, x.pago_em,
              x.receita_saude_em, x.nfse_numero, x.nfse_em, p.paciente_id, p.tipo, p.descricao, p.sessoes_total,
              (SELECT count(*) FROM parcelas_pacote y
                WHERE y.pacote_id = x.pacote_id AND y.excluido_em IS NULL) AS de
         FROM parcelas_pacote x
         JOIN pacotes p ON p.id = x.pacote_id AND p.excluido_em IS NULL
        WHERE x.excluido_em IS NULL
        ORDER BY x.vencimento, x.numero`,
    )
    .map((r) => ({
      ...lerParcela(r),
      paciente_id: String(r.paciente_id),
      pacote_nome: nomePacote({
        tipo: r.tipo as TipoPacote,
        descricao: (r.descricao as string | null) ?? null,
        sessoes_total: r.sessoes_total === null ? null : Number(r.sessoes_total),
      }),
      de: Number(r.de),
    }));
}

export function criarPacote(
  banco: Banco,
  pacienteId: string,
  d: NovoPacote,
  agora = new Date(),
): string {
  const erros: Record<string, string> = {};
  if (!DATA.test(d.inicio)) erros.inicio = 'Escolha a data de início.';
  if (d.tipo === 'sessoes' && !(Number.isInteger(d.sessoes_total) && (d.sessoes_total ?? 0) >= 1))
    erros.sessoes_total = 'Quantas sessões? (pelo menos 1)';
  if (
    d.tipo === 'mensal' &&
    !(Number.isInteger(d.meses) && (d.meses ?? 0) >= 1 && (d.meses ?? 0) <= 36)
  )
    erros.meses = 'Quantos meses? (de 1 a 36)';
  if (!(Number.isSafeInteger(d.valor_total_centavos) && d.valor_total_centavos > 0))
    erros.valor = 'Digite o valor total. Ex.: 1.200,00';
  if (!(Number.isInteger(d.parcelas) && d.parcelas >= 1 && d.parcelas <= 36))
    erros.parcelas = 'Parcelas: de 1 a 36.';
  if (d.primeiro_vencimento && !DATA.test(d.primeiro_vencimento))
    erros.primeiro_vencimento = 'Data inválida.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  const id = uuidv7();
  const fim = d.tipo === 'mensal' ? fimDoMes(somarMesesData(d.inicio, (d.meses ?? 1) - 1)) : null;
  const parcelas = dividirParcelas(
    d.valor_total_centavos,
    d.parcelas,
    d.primeiro_vencimento || d.inicio,
  );
  emTransacao(banco, () => {
    inserir(banco, schema.pacotes, {
      id,
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: pacienteId,
      tipo: d.tipo,
      descricao: d.descricao?.trim() || null,
      sessoes_total: d.tipo === 'sessoes' ? d.sessoes_total : null,
      inicio: d.inicio,
      fim,
      valor_total_centavos: d.valor_total_centavos,
    });
    for (const p of parcelas)
      inserir(banco, schema.parcelas_pacote, {
        id: uuidv7(),
        criado_em: iso,
        atualizado_em: iso,
        pacote_id: id,
        ...p,
        paga: false,
      });
    revincularPacotes(banco, pacienteId, agora);
  });
  return id;
}

const pacienteDoPacote = (banco: Banco, id: string) =>
  banco.all<{ paciente_id: string }>('SELECT paciente_id FROM pacotes WHERE id = ?', [id])[0]
    ?.paciente_id;

/** Encerrar: o pacote fica com as sessões que já tinha e não pega mais nenhuma. */
export function encerrarPacote(banco: Banco, id: string, encerrado: boolean, agora = new Date()) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    banco.run('UPDATE pacotes SET encerrado_em = ?, atualizado_em = ? WHERE id = ?', [
      encerrado ? hojeLocal(agora) : null,
      iso,
      id,
    ]);
    const p = pacienteDoPacote(banco, id);
    if (p) revincularPacotes(banco, p, agora);
  });
}

/** Apagar (lápide): as sessões voltam a valer sozinhas e as parcelas saem das contas. */
export function apagarPacote(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    banco.run('UPDATE pacotes SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [iso, iso, id]);
    banco.run(
      'UPDATE parcelas_pacote SET excluido_em = ?, atualizado_em = ? WHERE pacote_id = ? AND excluido_em IS NULL',
      [iso, iso, id],
    );
    const p = pacienteDoPacote(banco, id);
    if (p) revincularPacotes(banco, p, agora);
  });
}

/** Parcelas pagas (com a data do pagamento: a escolhida, a que já tinha, ou hoje) ou não pagas. */
export function marcarParcelas(
  banco: Banco,
  ids: readonly string[],
  paga: boolean,
  agora = new Date(),
  pagoEm?: string | null,
) {
  if (pagoEm && !DATA.test(pagoEm)) throw new Error('Data do pagamento inválida.');
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids)
      banco.run(
        `UPDATE parcelas_pacote SET paga = ?, pago_em = CASE WHEN ? = 1 THEN coalesce(?, pago_em, ?) END,
           atualizado_em = ?
         WHERE id = ? AND excluido_em IS NULL`,
        [paga ? 1 : 0, paga ? 1 : 0, pagoEm || null, hojeLocal(agora), iso, id],
      );
  });
}

/** Parcelas de um pacote, para o recibo de cada uma. */
export function obterParcela(banco: Banco, id: string): Parcela | null {
  const [r] = banco.all<Record<string, string | number | null>>(
    `SELECT ${COLUNAS_PARCELA} FROM parcelas_pacote WHERE id = ? AND excluido_em IS NULL`,
    [id],
  );
  return r ? lerParcela(r) : null;
}
