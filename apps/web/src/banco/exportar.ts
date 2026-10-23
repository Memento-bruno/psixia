// Planilhas (CSV) para abrir no Excel: pacientes, sessões, anamnese e histórico. No formato que o
// Excel brasileiro abre direto (";" entre colunas, UTF-8 com BOM, datas DD/MM/AAAA, reais com
// vírgula). O filtro de paciente vale para todas; o de ano, para as sessões (como diz a tela).
import { dataBr, formatarCpf, type Presenca, situacaoFinanceira } from '@psieasy/core';
import type { Banco } from '@psieasy/db';
import { obterFormulario, type TipoFormulario } from './formularios';

export type TipoPlanilha = 'pacientes' | 'sessoes' | 'anamnese' | 'historico';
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

function celula(v: unknown): string {
  if (v === null || v === undefined) return '';
  const t = String(v);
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
              s.valor_centavos, s.objetivo, s.evolucao, s.observacoes
         FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
        WHERE ${onde.join(' AND ')}
        ORDER BY s.data, s.hora_inicio, p.nome COLLATE NOCASE`,
      params,
    );
    const escolhidas = filtro.situacao
      ? ss.filter(
          (s) =>
            situacaoFinanceira({
              presenca: (s.presenca as Presenca | null) ?? null,
              paga: s.paga === null ? null : Number(s.paga) === 1,
              valor_centavos: s.valor_centavos === null ? null : Number(s.valor_centavos),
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
