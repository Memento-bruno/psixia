// Planilhas (CSV) para abrir no Excel: pacientes, sessões, anamnese e histórico. No formato que o
// Excel brasileiro abre direto (";" entre colunas, UTF-8 com BOM, datas DD/MM/AAAA, reais com
// vírgula). O filtro de paciente vale para todas; o de ano, para as sessões (como diz a tela).
import { dataBr, formatarCpf } from '@psieasy/core';
import type { Banco } from '@psieasy/db';
import { obterFormulario, type TipoFormulario } from './formularios';

export type TipoPlanilha = 'pacientes' | 'sessoes' | 'anamnese' | 'historico';
export type FiltroPlanilha = { ano?: string; pacienteId?: string };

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
      ORDER BY nome COLLATE NOCASE`,
    filtro.pacienteId ? [filtro.pacienteId] : [],
  );
}

export function exportarPlanilha(
  banco: Banco,
  tipo: TipoPlanilha,
  filtro: FiltroPlanilha = {},
): { nome: string; csv: string; linhas: number } {
  const sufixo = [filtro.ano, filtro.pacienteId ? 'paciente' : null].filter(Boolean).join(' ');
  const nome = `PsiEasy ${tipo}${sufixo ? ` ${sufixo}` : ''}.csv`;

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
    if (filtro.ano) {
      onde.push('s.data LIKE ?');
      params.push(`${filtro.ano}-%`);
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
    const linhas = ss.map((s) => [
      s.codigo,
      s.nome,
      data(s.data as string | null),
      s.hora_inicio,
      s.duracao_min,
      s.presenca ? NOME_PRESENCA[String(s.presenca)] : 'A marcar',
      s.paga === null ? '' : Number(s.paga) === 1 ? 'Paga' : 'Não paga',
      reais(s.valor_centavos === null ? null : Number(s.valor_centavos)),
      s.objetivo,
      s.evolucao,
      s.observacoes,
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
      'Objetivo',
      'Evolução',
      'Observações',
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
