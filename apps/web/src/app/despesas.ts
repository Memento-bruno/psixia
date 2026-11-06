// Despesas e impostos da psicóloga autônoma (grupo B, pedido do Bruno, 06/11/2026): categorias do
// livro-caixa, despesas recorrentes, a prévia do Carnê-Leão, o custo da sala sublocada e o simulador
// PF x PJ. Só contas puras: rodam na tela, no worker do banco e nos testes. Os números da Receita
// ficam em @psixia/core › impostos. Tudo aqui é ESTIMATIVA: as telas dizem "confira com seu contador".
import {
  aliquotaEfetivaSimples,
  DARF_MINIMO,
  DESCONTO_SIMPLIFICADO_MENSAL,
  FATOR_R_MINIMO,
  type ImpostoMensal,
  INSS_2026,
  impostoMensal,
  SIMPLES_ANEXO_III,
  SIMPLES_ANEXO_V,
  situacaoFinanceira,
} from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { DURACAO_PADRAO } from './agenda';
import { ultimoDiaUtil } from './obrigacoes';

// ─── Categorias ──────────────────────────────────────────────────────────────────────────────

export type Categoria = {
  id: string;
  nome: string;
  /** Sugestão para o "dedutível" ao escolher a categoria. */
  dedutivel: boolean;
  /** Aviso ao lado (ex.: "confira com seu contador"). */
  aviso?: string;
};

export const CATEGORIAS: readonly Categoria[] = [
  { id: 'aluguel', nome: 'Aluguel ou sublocação da sala', dedutivel: true },
  { id: 'condominio', nome: 'Condomínio', dedutivel: true },
  { id: 'iptu', nome: 'IPTU', dedutivel: true },
  { id: 'luz', nome: 'Luz', dedutivel: true },
  { id: 'agua', nome: 'Água', dedutivel: true },
  { id: 'internet', nome: 'Internet', dedutivel: true },
  { id: 'telefone', nome: 'Telefone', dedutivel: true },
  { id: 'material', nome: 'Material de consumo', dedutivel: true },
  { id: 'crp', nome: 'Anuidade do CRP', dedutivel: true },
  { id: 'cursos', nome: 'Cursos e congressos', dedutivel: true },
  {
    id: 'supervisao',
    nome: 'Supervisão',
    dedutivel: true,
    aviso: 'Nem todo contador aceita supervisão no livro-caixa: confira com o seu.',
  },
  {
    id: 'inss',
    nome: 'INSS (carnê de autônoma)',
    dedutivel: true,
    aviso: 'Entra como previdência oficial, que também se deduz no Carnê-Leão.',
  },
  {
    id: 'outros',
    nome: 'Outros',
    dedutivel: true,
    aviso: 'Só entra se for gasto necessário para atender: confira com seu contador.',
  },
  {
    id: 'equipamentos',
    nome: 'Equipamentos e móveis',
    dedutivel: false,
    aviso: 'Computador, móveis e outros bens não entram no livro-caixa.',
  },
  { id: 'carro', nome: 'Carro', dedutivel: false, aviso: 'Gastos com carro não entram.' },
  { id: 'pessoal', nome: 'Pessoal', dedutivel: false, aviso: 'Gasto pessoal não entra.' },
];

export const categoriaDe = (id: string): Categoria =>
  CATEGORIAS.find((c) => c.id === id) ?? { id, nome: id, dedutivel: false };

/** Tipos de formação e a categoria do livro-caixa em que o gasto entra. */
export const TIPOS_FORMACAO = [
  { id: 'supervisao', nome: 'Supervisão', categoria: 'supervisao' },
  { id: 'curso', nome: 'Curso', categoria: 'cursos' },
  { id: 'congresso', nome: 'Congresso ou evento', categoria: 'cursos' },
  { id: 'outro', nome: 'Outro', categoria: 'cursos' },
] as const;

/** Rateios prontos (sala em casa): a parte da casa que é do consultório. */
export const RATEIOS = [
  { valor: 1, rotulo: 'Tudo' },
  { valor: 1 / 2, rotulo: '1/2' },
  { valor: 1 / 3, rotulo: '1/3' },
  { valor: 1 / 4, rotulo: '1/4' },
  { valor: 1 / 5, rotulo: '1/5' },
] as const;

export function textoRateio(r: number | null): string {
  if (r === null || r >= 1) return 'tudo';
  const pronto = RATEIOS.find((x) => Math.abs(x.valor - r) < 0.0005);
  if (pronto) return pronto.rotulo;
  return `${(r * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}

// ─── Despesas ────────────────────────────────────────────────────────────────────────────────

export type Despesa = {
  id: string;
  /** `AAAA-MM-DD`, quando foi paga. */
  data: string;
  valor_centavos: number;
  categoria: string;
  descricao: string | null;
  dedutivel: boolean;
  /** De 0 a 1; `null` = tudo. */
  rateio: number | null;
  recorrente: boolean;
  origem_id: string | null;
  origem: string | null;
  comprovante_id: string | null;
  /** Do comprovante: o tipo do arquivo (para o ícone e a extensão no pacote do contador). */
  comprovante_mime?: string | null;
};

/** Quanto da despesa vai para o livro-caixa (a parte do consultório, só se dedutível). */
export const valorDedutivel = (d: Pick<Despesa, 'valor_centavos' | 'dedutivel' | 'rateio'>) =>
  d.dedutivel ? Math.round(d.valor_centavos * (d.rateio ?? 1)) : 0;

/** O livro-caixa dedutível de cada mês (`AAAA-MM` → centavos). */
export function dedutivelPorMes(despesas: readonly Despesa[]): Map<string, number> {
  const r = new Map<string, number>();
  for (const d of despesas) {
    const v = valorDedutivel(d);
    if (!v) continue;
    const m = d.data.slice(0, 7);
    r.set(m, (r.get(m) ?? 0) + v);
  }
  return r;
}

const diasNoMes = (mes: string) =>
  new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0).getDate();

/** O mesmo dia em outro mês (31 de janeiro → 28 de fevereiro). */
export function mesmoDiaEm(data: string, mes: string): string {
  const dia = Math.min(Number(data.slice(8, 10)), diasNoMes(mes));
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

/**
 * As recorrentes que ainda não foram lançadas em `mes`: de cada série (a primeira e as cópias dela),
 * a última lançada antes do mês, se ainda está marcada como recorrente. Desmarcar encerra a série.
 */
export function recorrentesPendentes(despesas: readonly Despesa[], mes: string): Despesa[] {
  const ultimas = new Map<string, Despesa>();
  const noMes = new Set<string>();
  for (const d of despesas) {
    const serie = d.origem_id ?? d.id;
    if (d.data.startsWith(mes)) {
      noMes.add(serie);
      continue;
    }
    if (d.data.slice(0, 7) > mes) continue;
    const u = ultimas.get(serie);
    if (!u || d.data > u.data) ultimas.set(serie, d);
  }
  return [...ultimas.entries()]
    .filter(([serie, d]) => d.recorrente && !noMes.has(serie))
    .map(([, d]) => d)
    .sort((a, b) => a.data.localeCompare(b.data));
}

// ─── Receitas ────────────────────────────────────────────────────────────────────────────────

/**
 * A data em que a receita entrou. ÚNICO ponto que decide isso: o dia do pagamento (`pago_em`) e,
 * nas sessões pagas antes de o app guardar esse dia, a data da própria sessão (como no Receita
 * Saúde).
 */
export const dataDaReceita = (s: SessaoResumo): string | null => s.pago_em ?? s.data;

/** Tipo de atendimento que vale para a sessão (o dela ou, vazio, o do paciente). */
const tipoDaSessao = (p: PacienteLista, s: SessaoResumo) => s.tipo ?? p.tipo ?? 'particular';

/**
 * Recebido em cada mês (`AAAA-MM` → centavos), pela data da receita. `excluirTipos`: tipos de
 * atendimento que não entram (convênios e plataformas costumam pagar como empresa, fora do
 * Carnê-Leão).
 */
export function receitasPorMes(
  pacientes: readonly PacienteLista[],
  excluirTipos: ReadonlySet<string> = new Set(),
): Map<string, number> {
  const r = new Map<string, number>();
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (situacaoFinanceira(s) !== 'recebido' || !s.valor_centavos) continue;
      // Sessão de pacote: o dinheiro é a parcela, contada abaixo.
      if (s.pacote_id || excluirTipos.has(tipoDaSessao(p, s))) continue;
      const d = dataDaReceita(s);
      if (!d) continue;
      const m = d.slice(0, 7);
      r.set(m, (r.get(m) ?? 0) + s.valor_centavos);
    }
  for (const p of pacientes) {
    if (excluirTipos.has(p.tipo ?? 'particular')) continue;
    for (const x of p.parcelas ?? []) {
      if (!x.paga || !x.valor_centavos) continue;
      const m = (x.pago_em ?? x.vencimento).slice(0, 7);
      r.set(m, (r.get(m) ?? 0) + x.valor_centavos);
    }
  }
  return r;
}

// ─── Prévia do Carnê-Leão ────────────────────────────────────────────────────────────────────

export type MesCarneLeao = {
  /** `AAAA-MM`. */
  mes: string;
  receita: number;
  /** Livro-caixa dedutível lançado no mês. */
  livroCaixa: number;
  /** O que sobrou dos meses anteriores do mesmo ano. */
  saldoAnterior: number;
  /** Quanto foi deduzido da receita (livro-caixa ou desconto simplificado). */
  deducao: number;
  /** O desconto simplificado (R$ 607,20) rendeu mais que o livro-caixa. */
  simplificado: boolean;
  /** Livro-caixa que passa para o mês seguinte (só dentro do ano). */
  saldoSeguinte: number;
  base: number;
  imposto: ImpostoMensal;
  /** DARF abaixo de R$ 10,00 de meses anteriores, que soma com este. */
  acumulado: number;
  /** O DARF 0190 a pagar (0 se ficou abaixo do mínimo e passou para o mês seguinte). */
  darf: number;
  /** `AAAA-MM-DD`: último dia útil do mês seguinte. */
  vencimento: string;
};

/**
 * O Carnê-Leão de cada mês do ano, de janeiro a dezembro. O livro-caixa que passa da receita de um
 * mês vai para os meses seguintes, mas não para o ano seguinte. Em cada mês fica o que for maior: o
 * livro-caixa ou o desconto simplificado mensal (um substitui o outro).
 */
export function carneLeaoDoAno(
  ano: string,
  receitas: ReadonlyMap<string, number>,
  livroCaixa: ReadonlyMap<string, number>,
): MesCarneLeao[] {
  const r: MesCarneLeao[] = [];
  let saldo = 0;
  let acumulado = 0;
  for (let i = 1; i <= 12; i++) {
    const mes = `${ano}-${String(i).padStart(2, '0')}`;
    const receita = receitas.get(mes) ?? 0;
    const doMes = livroCaixa.get(mes) ?? 0;
    const disponivel = saldo + doMes;
    const pelaCaixa = Math.min(disponivel, receita);
    const pelaSimplificada = Math.min(DESCONTO_SIMPLIFICADO_MENSAL, receita);
    const simplificado = pelaSimplificada > pelaCaixa;
    const deducao = simplificado ? pelaSimplificada : pelaCaixa;
    const saldoSeguinte = simplificado ? 0 : disponivel - pelaCaixa;
    const base = receita - deducao;
    const imposto = impostoMensal(base, mes, receita);
    const devido = imposto.imposto + acumulado;
    const darf = devido >= DARF_MINIMO ? devido : 0;
    const [a, m] = i === 12 ? [Number(ano) + 1, 1] : [Number(ano), i + 1];
    r.push({
      mes,
      receita,
      livroCaixa: doMes,
      saldoAnterior: saldo,
      deducao,
      simplificado,
      saldoSeguinte,
      base,
      imposto,
      acumulado,
      darf,
      vencimento: ultimoDiaUtil(`${a}-${String(m).padStart(2, '0')}`),
    });
    acumulado = darf ? 0 : devido;
    saldo = saldoSeguinte;
  }
  return r;
}

// ─── Sala sublocada ──────────────────────────────────────────────────────────────────────────

export type ModoSala = 'hora' | 'turno' | 'mensal';

export type ConfigSala = {
  modo: ModoSala;
  valor_centavos: number;
  /** Nome da sala ou do lugar, para a descrição da despesa. */
  descricao: string;
};

export type CustoSala = {
  sessoes: number;
  /** Horas cobradas (por hora: cada sessão arredonda para cima). */
  horas: number;
  /** Turnos usados (manhã, tarde, noite de cada dia). */
  turnos: number;
  custo: number;
};

const turnoDe = (hora: string | null) => {
  const h = Number(hora?.slice(0, 2) ?? 8);
  return h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite';
};

/**
 * Quanto a sala custou no mês. Contam as sessões presenciais (sem vídeo) que não foram canceladas
 * com falta justificada: a sala ficou reservada mesmo se o paciente faltou sem avisar.
 */
export function custoSalaNoMes(
  pacientes: readonly PacienteLista[],
  mes: string,
  sala: ConfigSala,
): CustoSala {
  let sessoes = 0;
  let horas = 0;
  const turnos = new Set<string>();
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data?.startsWith(mes) || s.online || s.presenca === 'falta_justificada') continue;
      sessoes++;
      horas += Math.ceil((s.duracao_min ?? DURACAO_PADRAO) / 60);
      turnos.add(`${s.data}|${turnoDe(s.hora_inicio)}`);
    }
  const custo =
    sala.modo === 'mensal'
      ? sala.valor_centavos
      : sala.modo === 'hora'
        ? horas * sala.valor_centavos
        : turnos.size * sala.valor_centavos;
  return { sessoes, horas, turnos: turnos.size, custo };
}

/** A marca da despesa da sala do mês, para não lançar duas vezes. */
export const origemSala = (mes: string) => `sala:${mes}`;

// ─── Simulador PF x PJ ───────────────────────────────────────────────────────────────────────

export type InssPf = 'normal' | 'simplificado' | 'nenhum';

export type EntradaSimulador = {
  /** Receita média por mês. */
  receita: number;
  /** Livro-caixa dedutível médio por mês (só vale como PF). */
  despesas: number;
  inssPf: InssPf;
  /** Contador por mês como PJ (como PF, quase sempre não precisa). */
  contadorPj: number;
  /** `AAAA-MM` para a tabela do IR. */
  mes: string;
};

export type LinhaSimulador = { rotulo: string; valor: number };

export type Cenario = {
  id: 'pf' | 'anexo3' | 'anexo5';
  nome: string;
  linhas: LinhaSimulador[];
  total: number;
  /** Quanto sobra no mês, antes das despesas do consultório. */
  liquido: number;
  /** Por que o cenário não vale (acima do limite do Simples). */
  aviso?: string;
};

const inssDoAutonomo = (receita: number, inss: InssPf) =>
  inss === 'normal'
    ? Math.round(Math.min(receita, INSS_2026.teto) * INSS_2026.autonomo)
    : inss === 'simplificado'
      ? Math.round(INSS_2026.salarioMinimo * INSS_2026.simplificado)
      : 0;

/** INSS e IR do pró-labore (a sócia é tratada como assalariada). */
function encargosDoProLabore(proLabore: number, mes: string) {
  const inss = Math.round(Math.min(proLabore, INSS_2026.teto) * INSS_2026.proLabore);
  const deducao = Math.max(inss, DESCONTO_SIMPLIFICADO_MENSAL);
  const ir = impostoMensal(Math.max(0, proLabore - deducao), mes, proLabore).imposto;
  return { inss, ir };
}

function cenarioPj(id: 'anexo3' | 'anexo5', e: EntradaSimulador, proLabore: number): Cenario {
  const anexo = id === 'anexo3' ? SIMPLES_ANEXO_III : SIMPLES_ANEXO_V;
  const efetiva = aliquotaEfetivaSimples(e.receita * 12, anexo);
  const das = efetiva === null ? 0 : Math.round(e.receita * efetiva);
  const { inss, ir } = encargosDoProLabore(proLabore, e.mes);
  const linhas = [
    {
      rotulo: `DAS do Simples (${efetiva === null ? '–' : `${(efetiva * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`})`,
      valor: das,
    },
    { rotulo: `INSS do pró-labore de ${reaisSimples(proLabore)}`, valor: inss },
    { rotulo: 'IR do pró-labore', valor: ir },
    { rotulo: 'Contador', valor: e.contadorPj },
  ];
  const total = linhas.reduce((t, l) => t + l.valor, 0);
  return {
    id,
    nome:
      id === 'anexo3'
        ? 'Empresa no Simples, Anexo III (Fator R de 28%)'
        : 'Empresa no Simples, Anexo V',
    linhas,
    total,
    liquido: e.receita - total,
    ...(efetiva === null ? { aviso: 'Receita acima do limite do Simples Nacional.' } : {}),
  };
}

const reaisSimples = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Quanto sai por mês em impostos em cada jeito de trabalhar. Como PF: Carnê-Leão (com o
 * livro-caixa) e o INSS escolhido. Como empresa: o DAS do Simples, o INSS e o IR do pró-labore e o
 * contador. No Anexo III o pró-labore é 28% da receita (o Fator R), nunca abaixo do salário mínimo;
 * no Anexo V, um salário mínimo. Psicóloga não pode ser MEI.
 */
export function simularPfPj(e: EntradaSimulador): Cenario[] {
  const inssPf = inssDoAutonomo(e.receita, e.inssPf);
  // INSS pago é dedução (previdência oficial) junto com o livro-caixa; vale o maior contra o
  // desconto simplificado.
  const deducao = Math.min(e.receita, Math.max(e.despesas + inssPf, DESCONTO_SIMPLIFICADO_MENSAL));
  const ir = impostoMensal(e.receita - deducao, e.mes, e.receita).imposto;
  const linhasPf = [
    { rotulo: 'Carnê-Leão (DARF 0190)', valor: ir },
    { rotulo: 'INSS de autônoma', valor: inssPf },
  ];
  const totalPf = ir + inssPf;
  const pf: Cenario = {
    id: 'pf',
    nome: 'Pessoa física (Carnê-Leão)',
    linhas: linhasPf,
    total: totalPf,
    liquido: e.receita - totalPf,
  };
  const minimo = INSS_2026.salarioMinimo;
  const proLaboreIII = Math.max(minimo, Math.ceil(e.receita * FATOR_R_MINIMO));
  return [pf, cenarioPj('anexo3', e, proLaboreIII), cenarioPj('anexo5', e, minimo)];
}

/** Média por mês dos últimos 12 meses fechados antes de `mesAtual` (para o simulador começar). */
export function mediaUltimos12(valores: ReadonlyMap<string, number>, mesAtual: string): number {
  let total = 0;
  let [a, m] = [Number(mesAtual.slice(0, 4)), Number(mesAtual.slice(5, 7))];
  for (let i = 0; i < 12; i++) {
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
    total += valores.get(`${a}-${String(m).padStart(2, '0')}`) ?? 0;
  }
  return Math.round(total / 12);
}
