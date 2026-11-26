// Planilhas (CSV) para abrir no Excel: pacientes, sessões, anamnese e histórico. No formato que o
// Excel brasileiro abre direto (";" entre colunas, UTF-8 com BOM, datas DD/MM/AAAA, reais com
// vírgula). O filtro de paciente vale para todas; o de ano, para as sessões (como diz a tela).
import { dataBr, formatarCpf, hojeLocal, type Presenca, situacaoFinanceira } from '@psixia/core';
import type { Banco } from '@psixia/db';
import { obterFormulario, type TipoFormulario } from './formularios';

export type TipoPlanilha = 'pacientes' | 'sessoes' | 'anamnese' | 'historico' | 'contabilidade';
export type FiltroPlanilha = {
  ano?: string;
  /** `01` a `12`; vale para as sessões, com ou sem ano. */
  mes?: string;
  /** Com `mes`: até este mês (trimestre ou semestre do painel). */
  mesAte?: string;
  pacienteId?: string;
  /** Só sessões pagas (`recebido`) ou só as que faltam receber (`a_receber`), como nos cards. */
  situacao?: 'recebido' | 'a_receber';
  /** Pacientes: só os ativos (card "Pacientes ativos"). */
  status?: 'ativo';
  /** Sessões sem objetivo, evolução e observações: a planilha não leva texto clínico. */
  semClinico?: boolean;
};

/** A planilha leva texto clínico (evolução, anamnese…)? A tela avisa antes de baixar. */
export const levaTextoClinico = (tipo: TipoPlanilha, filtro: FiltroPlanilha = {}) =>
  tipo === 'anamnese' || tipo === 'historico' || (tipo === 'sessoes' && !filtro.semClinico);

const NOME_STATUS: Record<string, string> = { ativo: 'Ativo', inativo: 'Inativo', alta: 'Alta' };
const NOME_PRESENCA: Record<string, string> = {
  presente: 'Presente',
  falta: 'Faltou',
  falta_justificada: 'Falta justificada',
};

/**
 * Texto que começa com `=`, `+`, `-` ou `@` o Excel lê como fórmula: um nome ou uma evolução
 * começando assim viraria conta (ou um link perigoso) ao abrir a planilha. O apóstrofo na frente
 * faz o Excel mostrar o texto como está. Números (valores em reais) ficam como vieram.
 */
const pareceFormula = (t: string) => /^[=+@\t\r]/.test(t) || /^-(?!\d[\d.,]*%?$)/.test(t);

function celula(v: unknown): string {
  if (v === null || v === undefined) return '';
  const bruto = String(v);
  const t = typeof v === 'string' && pareceFormula(bruto) ? `'${bruto}` : bruto;
  return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t;
}

export function montarCsv(cabecalho: readonly string[], linhas: readonly unknown[][]): string {
  return `﻿${[cabecalho, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n')}\r\n`;
}

const reais = (c: number | null) =>
  c === null
    ? ''
    : (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const data = (d: string | null) => (d ? dataBr(d) : '');

function pacientesFiltrados(banco: Banco, filtro: FiltroPlanilha) {
  return banco.all<Record<string, string | number | null>>(
    `SELECT * FROM pacientes WHERE excluido_em IS NULL ${filtro.pacienteId ? 'AND id = ?' : ''}
      ${filtro.status ? 'AND status = ?' : ''}
      ORDER BY nome COLLATE NOCASE`,
    [...(filtro.pacienteId ? [filtro.pacienteId] : []), ...(filtro.status ? [filtro.status] : [])],
  );
}

export function exportarPlanilha(
  banco: Banco,
  tipo: TipoPlanilha,
  filtro: FiltroPlanilha = {},
  hoje: string = hojeLocal(),
): { nome: string; csv: string; linhas: number } {
  const sufixo = [
    filtro.status === 'ativo' ? 'ativos' : null,
    filtro.situacao === 'recebido' ? 'pagas' : filtro.situacao === 'a_receber' ? 'a receber' : null,
    filtro.ano && filtro.mes
      ? `${filtro.ano}-${filtro.mes}${filtro.mesAte ? ` a ${filtro.mesAte}` : ''}`
      : (filtro.ano ?? (filtro.mes ? `mes ${filtro.mes}` : null)),
    filtro.pacienteId ? 'paciente' : null,
    filtro.semClinico ? 'sem texto clinico' : null,
  ]
    .filter(Boolean)
    .join(' ');
  const nome = `Psixia ${tipo}${sufixo ? ` ${sufixo}` : ''}.csv`;

  if (tipo === 'pacientes') {
    const ps = pacientesFiltrados(banco, filtro);
    const linhas = ps.map((p) => [
      p.codigo,
      p.nome,
      Number(p.nascimento_confirmado) === 1 ? data(p.nascimento as string | null) : '',
      p.cpf ? formatarCpf(String(p.cpf)) : '',
      p.celular,
      p.email,
      p.sexo,
      p.escolaridade,
      p.formacao,
      p.profissao,
      p.nacionalidade,
      p.naturalidade,
      NOME_STATUS[String(p.status)] ?? p.status,
      reais(p.valor_sessao_centavos === null ? null : Number(p.valor_sessao_centavos)),
      data(p.cadastrado_em as string | null),
    ]);
    const cab = [
      'Código',
      'Nome',
      'Nascimento',
      'CPF',
      'Celular',
      'E-mail',
      'Sexo',
      'Escolaridade',
      'Formação',
      'Profissão',
      'Nacionalidade',
      'Naturalidade',
      'Situação',
      'Valor da sessão (R$)',
      'Cadastro',
    ];
    return { nome, csv: montarCsv(cab, linhas), linhas: linhas.length };
  }

  if (tipo === 'contabilidade') return contabilidade(banco, filtro, nome, hoje);

  if (tipo === 'sessoes') {
    const onde = ['s.excluido_em IS NULL', 'p.excluido_em IS NULL'];
    const params: string[] = [];
    if (filtro.mesAte && filtro.mes) {
      onde.push('substr(s.data, 6, 2) BETWEEN ? AND ?');
      params.push(filtro.mes, filtro.mesAte);
      if (filtro.ano) {
        onde.push('s.data LIKE ?');
        params.push(`${filtro.ano}-%`);
      }
    } else if (filtro.ano || filtro.mes) {
      onde.push('s.data LIKE ?');
      params.push(`${filtro.ano ?? '____'}-${filtro.mes ?? '__'}-%`);
    }
    if (filtro.pacienteId) {
      onde.push('s.paciente_id = ?');
      params.push(filtro.pacienteId);
    }
    const ss = banco.all<Record<string, string | number | null>>(
      `SELECT p.codigo, p.nome, s.data, s.hora_inicio, s.duracao_min, s.presenca, s.paga,
              s.valor_centavos, s.pacote_id, s.objetivo, s.evolucao, s.observacoes
         FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
        WHERE ${onde.join(' AND ')}
        ORDER BY s.data, s.hora_inicio, p.nome COLLATE NOCASE`,
      params,
    );
    // Como nos cards: sessão marcada para depois de hoje não conta, e a de pacote não soma.
    const escolhidas = filtro.situacao
      ? ss.filter(
          (s) =>
            (s.data === null || String(s.data) <= hoje) &&
            situacaoFinanceira({
              presenca: (s.presenca as Presenca | null) ?? null,
              paga: s.paga === null ? null : Number(s.paga) === 1,
              valor_centavos: s.valor_centavos === null ? null : Number(s.valor_centavos),
              pacote_id: (s.pacote_id as string | null) ?? null,
            }) === filtro.situacao,
        )
      : ss;
    const clinico = !filtro.semClinico;
    const linhas = escolhidas.map((s) => [
      s.codigo,
      s.nome,
      data(s.data as string | null),
      s.hora_inicio,
      s.duracao_min,
      s.presenca ? NOME_PRESENCA[String(s.presenca)] : 'A marcar',
      s.paga === null ? '' : Number(s.paga) === 1 ? 'Paga' : 'Não paga',
      reais(s.valor_centavos === null ? null : Number(s.valor_centavos)),
      ...(clinico ? [s.objetivo, s.evolucao, s.observacoes] : []),
    ]);
    const cab = [
      'Código',
      'Paciente',
      'Data',
      'Hora',
      'Minutos',
      'Presença',
      'Pagamento',
      'Valor (R$)',
      ...(clinico ? ['Objetivo', 'Evolução', 'Observações'] : []),
    ];
    return { nome, csv: montarCsv(cab, linhas), linhas: linhas.length };
  }

  // Anamnese ou histórico: uma linha por paciente que tem o formulário preenchido.
  const tipoForm: TipoFormulario = tipo;
  const ps = pacientesFiltrados(banco, filtro);
  let cab: string[] = [];
  const linhas: unknown[][] = [];
  for (const p of ps) {
    const f = obterFormulario(banco, String(p.id), tipoForm);
    const campos = f.secoes.flatMap((s) => s.campos);
    if (cab.length === 0)
      cab = ['Código', 'Paciente', 'Atualizado em', ...campos.map((c) => c.rotulo)];
    if (Object.keys(f.valores).length === 0) continue;
    linhas.push([
      p.codigo,
      p.nome,
      data(f.preenchidoEm),
      ...campos.map((c) => {
        const v = f.valores[c.id];
        if (!v) return '';
        const sim = v.sim === null ? '' : v.sim ? 'Sim' : 'Não';
        return [sim, v.texto].filter(Boolean).join('. ');
      }),
    ]);
  }
  return { nome, csv: montarCsv(cab, linhas), linhas: linhas.length };
}

const NOME_SITUACAO: Record<string, string> = {
  recebido: 'Paga',
  a_receber: 'A receber',
  nao_cobrada: 'Não cobrada',
  a_marcar: 'Presença a marcar',
  pacote: 'No pacote',
};

/**
 * Para a contabilidade (pedido do Bruno, 2026-10-23): as sessões de um mês, só com o que o
 * contador usa (data, paciente, CPF, situação e valor) e os totais no fim. Nunca leva texto
 * clínico. Sem mês no filtro, sai vazia: a planilha é sempre de um mês. As contas são as da linha
 * do mês no Financeiro: sessão marcada para depois de hoje fica de fora, sessão de pacote não soma
 * (o dinheiro está nas parcelas) e as parcelas que vencem no mês entram como linhas próprias.
 */
function contabilidade(
  banco: Banco,
  filtro: FiltroPlanilha,
  nome: string,
  hoje: string,
): { nome: string; csv: string; linhas: number } {
  const cab = ['Data', 'Paciente', 'CPF do paciente', 'Presença', 'Situação', 'Valor (R$)'];
  if (!filtro.ano || !filtro.mes) return { nome, csv: montarCsv(cab, []), linhas: 0 };
  const ss = banco.all<Record<string, string | number | null>>(
    `SELECT p.nome, p.cpf, s.data, s.presenca, s.paga, s.valor_centavos, s.pacote_id
       FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
      WHERE s.excluido_em IS NULL AND p.excluido_em IS NULL AND s.data LIKE ? AND s.data <= ?
      ORDER BY s.data, s.hora_inicio, p.nome COLLATE NOCASE`,
    [`${filtro.ano}-${filtro.mes}-%`, hoje],
  );
  const total: Record<string, number> = { recebido: 0, a_receber: 0 };
  const linhas: { data: string; linha: unknown[] }[] = ss.map((s) => {
    const valor = s.valor_centavos === null ? null : Number(s.valor_centavos);
    const situacao = situacaoFinanceira({
      presenca: (s.presenca as Presenca | null) ?? null,
      paga: s.paga === null ? null : Number(s.paga) === 1,
      valor_centavos: valor,
      pacote_id: (s.pacote_id as string | null) ?? null,
    });
    if (situacao in total) total[situacao] = (total[situacao] ?? 0) + (valor ?? 0);
    return {
      data: String(s.data),
      linha: [
        data(s.data as string | null),
        s.nome,
        s.cpf ? formatarCpf(String(s.cpf)) : '',
        s.presenca ? NOME_PRESENCA[String(s.presenca)] : 'A marcar',
        NOME_SITUACAO[situacao],
        // Sessão não cobrada (ou paga pelo pacote) não soma: o valor fica em branco.
        situacao === 'nao_cobrada' || situacao === 'pacote' ? '' : reais(valor),
      ],
    };
  });
  // Parcelas de pacote do mês, pela data de vencimento (como no Financeiro): paga = recebido,
  // vencida e não paga = a receber; a que ainda vai vencer fica de fora.
  const parcelas = banco.all<Record<string, string | number | null>>(
    `SELECT pa.nome, pa.cpf, x.vencimento, x.numero, x.valor_centavos, x.paga,
            (SELECT count(*) FROM parcelas_pacote y
              WHERE y.pacote_id = x.pacote_id AND y.excluido_em IS NULL) AS de
       FROM parcelas_pacote x
       JOIN pacotes pc ON pc.id = x.pacote_id AND pc.excluido_em IS NULL
       JOIN pacientes pa ON pa.id = pc.paciente_id AND pa.excluido_em IS NULL
      WHERE x.excluido_em IS NULL AND x.vencimento LIKE ? AND x.vencimento <= ?`,
    [`${filtro.ano}-${filtro.mes}-%`, hoje],
  );
  for (const x of parcelas) {
    const valor = Number(x.valor_centavos);
    const situacao = Number(x.paga) === 1 ? 'recebido' : 'a_receber';
    total[situacao] = (total[situacao] ?? 0) + valor;
    linhas.push({
      data: String(x.vencimento),
      linha: [
        data(x.vencimento as string),
        x.nome,
        x.cpf ? formatarCpf(String(x.cpf)) : '',
        `Parcela ${Number(x.numero)}/${Number(x.de)} do pacote`,
        NOME_SITUACAO[situacao],
        reais(valor),
      ],
    });
  }
  // Por data (estável: as sessões do mesmo dia ficam na ordem da consulta).
  linhas.sort((a, b) => a.data.localeCompare(b.data));
  const rodape = [
    [],
    ['Total recebido', '', '', '', '', reais(total.recebido ?? 0)],
    ['Total a receber', '', '', '', '', reais(total.a_receber ?? 0)],
  ];
  return {
    nome,
    csv: montarCsv(cab, [...linhas.map((l) => l.linha), ...rodape]),
    linhas: linhas.length,
  };
}
