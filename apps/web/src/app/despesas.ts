// Despesas e impostos da psicóloga (grupo B, pedido do Bruno, 06/11/2026; revisto em 10/12/2026
// para cobrir pessoa física e CNPJ): categorias do livro-caixa, despesas recorrentes, a prévia do
// Carnê-Leão, os impostos da empresa (Simples ou Lucro Presumido), o custo da sala sublocada e o
// simulador PF x PJ. Só contas puras: rodam na tela, no worker do banco e nos testes. Os números da
// Receita ficam em @psixia/core › impostos. Tudo aqui é ESTIMATIVA: as telas dizem "confira com seu
// contador".
import {
  type ApuracaoSimples,
  cbsIbsDoMes,
  DARF_MINIMO,
  DEDUCAO_DEPENDENTE_MENSAL,
  DESCONTO_SIMPLIFICADO_MENSAL,
  dasDoMes,
  encargosDoProLabore,
  FATOR_R_MINIMO,
  type ImpostoMensal,
  INSS_2026,
  impostoMensal,
  inssAutonoma,
  irSobreDividendos,
  type PlanoInss,
  presumidoDoMes,
  situacaoFinanceira,
  valoresInss,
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

/** A categoria do INSS pago: no Carnê-Leão é "previdência oficial", não livro-caixa. */
export const CATEGORIA_INSS = 'inss';

/**
 * O livro-caixa dedutível de cada mês (`AAAA-MM` → centavos). O INSS fica de fora: no Carnê-Leão ele
 * entra como previdência oficial, que não passa para o mês seguinte (veja `previdenciaPorMes`).
 */
export function dedutivelPorMes(despesas: readonly Despesa[]): Map<string, number> {
  return somarPorMes(despesas.filter((d) => d.categoria !== CATEGORIA_INSS));
}

/** O INSS pago em cada mês (a previdência oficial do Carnê-Leão). */
export function previdenciaPorMes(despesas: readonly Despesa[]): Map<string, number> {
  return somarPorMes(despesas.filter((d) => d.categoria === CATEGORIA_INSS));
}

function somarPorMes(despesas: readonly Despesa[]): Map<string, number> {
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
  /** O livro-caixa usado no mês (até o que recebeu). */
  livroCaixaUsado: number;
  /** INSS pago no mês (previdência oficial). */
  previdencia: number;
  /** Dependentes × R$ 189,59. */
  dependentes: number;
  /** Quanto foi deduzido da receita (as deduções legais ou o desconto simplificado). */
  deducao: number;
  /** O desconto simplificado (R$ 607,20) rendeu mais que livro-caixa + INSS + dependentes. */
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

export type ExtrasCarneLeao = {
  /** INSS pago em cada mês (previdência oficial). */
  previdencia?: ReadonlyMap<string, number>;
  /** Quantos dependentes (R$ 189,59 cada, por mês). */
  dependentes?: number;
};

/**
 * O Carnê-Leão de cada mês do ano, de janeiro a dezembro. O livro-caixa vai até o que recebeu no
 * mês; o que passa vai para os meses seguintes, mas não para o ano seguinte. Depois vêm as outras
 * deduções (INSS pago e dependentes), que não passam de mês. Em cada mês fica o que for maior: essas
 * deduções todas ou o desconto simplificado mensal, que substitui todas elas.
 */
export function carneLeaoDoAno(
  ano: string,
  receitas: ReadonlyMap<string, number>,
  livroCaixa: ReadonlyMap<string, number>,
  extras: ExtrasCarneLeao = {},
): MesCarneLeao[] {
  const r: MesCarneLeao[] = [];
  let saldo = 0;
  let acumulado = 0;
  const porDependentes =
    Math.max(0, Math.floor(extras.dependentes ?? 0)) * DEDUCAO_DEPENDENTE_MENSAL;
  for (let i = 1; i <= 12; i++) {
    const mes = `${ano}-${String(i).padStart(2, '0')}`;
    const receita = receitas.get(mes) ?? 0;
    const doMes = livroCaixa.get(mes) ?? 0;
    const previdencia = extras.previdencia?.get(mes) ?? 0;
    const disponivel = saldo + doMes;
    const pelaCaixa = Math.min(disponivel, receita);
    const legais = Math.min(receita, pelaCaixa + previdencia + porDependentes);
    const pelaSimplificada = Math.min(DESCONTO_SIMPLIFICADO_MENSAL, receita);
    const simplificado = pelaSimplificada > legais;
    const deducao = simplificado ? pelaSimplificada : legais;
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
      livroCaixaUsado: simplificado ? 0 : pelaCaixa,
      previdencia,
      dependentes: porDependentes,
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

// ─── Impostos da empresa (CNPJ) ──────────────────────────────────────────────────────────────

export type Regime = 'pf' | 'simples' | 'presumido';

export const NOME_REGIME: Record<Regime, string> = {
  pf: 'Pessoa física (Carnê-Leão)',
  simples: 'Empresa no Simples Nacional',
  presumido: 'Empresa no Lucro Presumido',
};

export type LinhaImposto = { rotulo: string; valor: number; detalhe?: string };

export type ParametrosEmpresa = {
  /** Pró-labore mensal da sócia; `null` = um salário mínimo. */
  proLabore: number | null;
  /** ISS da prefeitura no Lucro Presumido (0,02 a 0,05). */
  issAliquota: number;
  contador: number;
  dependentes: number;
};

export type ImpostosEmpresa = {
  mes: string;
  receita: number;
  proLabore: number;
  linhas: LinhaImposto[];
  total: number;
  /** No Simples, o anexo, o Fator R e a alíquota. */
  simples?: ApuracaoSimples;
  aviso?: string;
};

const pct = (a: number, casas = 2) =>
  `${(a * 100).toLocaleString('pt-BR', { maximumFractionDigits: casas })}%`;

/** O Fator R para mostrar (acima de 100%, quando a receita é pequena perto do pró-labore). */
export const textoFatorR = (r: number) => (r > 1 ? 'acima de 100%' : pct(r, 1));

/**
 * A receita dos 12 meses antes de `mes` (RBT12 do Simples). Se a clínica tem menos de 12 meses de
 * história, a média dos meses desde a primeira receita × 12 (LC 123/2006, art. 18, § 2º).
 */
export function receita12Meses(receitas: ReadonlyMap<string, number>, mes: string): number {
  const antes = [...receitas.entries()].filter(([m, v]) => m < mes && v > 0).map(([m]) => m);
  if (!antes.length) return 0;
  const primeiro = antes.sort()[0] as string;
  let total = 0;
  let meses = 0;
  let [a, m] = [Number(mes.slice(0, 4)), Number(mes.slice(5, 7))];
  for (let i = 0; i < 12; i++) {
    m--;
    if (m === 0) {
      m = 12;
      a--;
    }
    const chave = `${a}-${String(m).padStart(2, '0')}`;
    if (chave < primeiro) break;
    total += receitas.get(chave) ?? 0;
    meses++;
  }
  return meses === 12 ? total : Math.round((total / meses) * 12);
}

/** Os parâmetros da empresa a partir da configuração fiscal. */
export const parametrosEmpresa = (c: {
  proLabore_centavos: number | null;
  issAliquota: number;
  contador_centavos: number | null;
  dependentes: number;
}): ParametrosEmpresa => ({
  proLabore: c.proLabore_centavos,
  issAliquota: c.issAliquota,
  contador: c.contador_centavos ?? 0,
  dependentes: c.dependentes,
});

/** O pró-labore usado: o configurado ou, sem ele, um salário mínimo. */
export const proLaboreDe = (p: Pick<ParametrosEmpresa, 'proLabore'>, mes: string) =>
  p.proLabore && p.proLabore > 0 ? p.proLabore : valoresInss(Number(mes.slice(0, 4))).salarioMinimo;

/**
 * Os impostos do mês de quem atende com CNPJ: no Simples, o DAS (anexo pelo Fator R, com a folha
 * = pró-labore × 12) mais INSS e IR do pró-labore; no Lucro Presumido, PIS/Cofins (ou CBS e IBS
 * desde 2027), ISS, IRPJ e CSLL (a parte do mês do trimestre), INSS patronal e o da sócia.
 */
export function impostosDaEmpresa(
  regime: Exclude<Regime, 'pf'>,
  mes: string,
  receita: number,
  rbt12: number,
  p: ParametrosEmpresa,
): ImpostosEmpresa {
  const proLabore = proLaboreDe(p, mes);
  const { inss, ir } = encargosDoProLabore(proLabore, mes, p.dependentes);
  const linhas: LinhaImposto[] = [];
  let simples: ApuracaoSimples | undefined;
  let aviso: string | undefined;
  if (regime === 'simples') {
    simples = dasDoMes(receita, rbt12, proLabore * 12);
    if (simples.aliquota === null) aviso = 'Receita acima do limite do Simples Nacional.';
    linhas.push({
      rotulo: `DAS do Simples, Anexo ${simples.anexo}`,
      valor: simples.das,
      detalhe: `${simples.aliquota === null ? '–' : pct(simples.aliquota)} da receita · Fator R ${textoFatorR(simples.fatorR)}`,
    });
  } else {
    const pr = presumidoDoMes(receita, mes);
    const ref = cbsIbsDoMes(receita, mes);
    if (ref.cobrado)
      linhas.push({
        rotulo: 'CBS e IBS (reforma)',
        valor: ref.cbs + ref.ibs,
        detalhe: `${pct(ref.aliquota)} da receita, com a redução de 60% da saúde`,
      });
    else linhas.push({ rotulo: 'PIS e Cofins', valor: pr.pisCofins, detalhe: '3,65% da receita' });
    linhas.push({
      rotulo: 'ISS da prefeitura',
      valor: Math.round(receita * p.issAliquota),
      detalhe: `${pct(p.issAliquota)} da receita`,
    });
    linhas.push({ rotulo: 'IRPJ (parte do mês)', valor: pr.irpj, detalhe: 'pago por trimestre' });
    linhas.push({ rotulo: 'CSLL (parte do mês)', valor: pr.csll, detalhe: 'paga por trimestre' });
    linhas.push({
      rotulo: 'INSS da empresa sobre o pró-labore',
      valor: Math.round(proLabore * INSS_2026.patronal),
      detalhe: '20%',
    });
  }
  linhas.push({
    rotulo: `INSS do pró-labore de ${reaisSimples(proLabore)}`,
    valor: inss,
    detalhe: '11%, descontado da sócia',
  });
  linhas.push({ rotulo: 'IR do pró-labore', valor: ir });
  if (p.contador > 0) linhas.push({ rotulo: 'Contador', valor: p.contador });
  const semDividendos = linhas.reduce((t, l) => t + l.valor, 0);
  // O que sobra vira lucro distribuído (isento até R$ 50.000,00 por mês).
  const dividendos = irSobreDividendos(receita - semDividendos - proLabore, mes);
  if (dividendos)
    linhas.push({
      rotulo: 'IR sobre lucros acima de R$ 50 mil no mês',
      valor: dividendos,
      detalhe: '10% retidos (Lei 15.270/2025)',
    });
  return {
    mes,
    receita,
    proLabore,
    linhas,
    total: semDividendos + dividendos,
    ...(simples ? { simples } : {}),
    ...(aviso ? { aviso } : {}),
  };
}

// ─── Simulador PF x PJ ───────────────────────────────────────────────────────────────────────

export type InssPf = PlanoInss;

export type EntradaSimulador = {
  /** Receita média por mês. */
  receita: number;
  /** Livro-caixa dedutível médio por mês (só vale como PF). */
  despesas: number;
  inssPf: InssPf;
  /** Contador por mês como PJ (como PF, quase sempre não precisa). */
  contadorPj: number;
  /** `AAAA-MM` para as tabelas (IR, INSS e, desde 2027, CBS e IBS). */
  mes: string;
  /** ISS fixo da autônoma por ano (cada prefeitura tem o seu). */
  issPfAnual?: number;
  /** ISS do Lucro Presumido (0,02 a 0,05). */
  issAliquota?: number;
  dependentes?: number;
};

export type LinhaSimulador = { rotulo: string; valor: number };

export type Cenario = {
  id: 'pf' | 'anexo3' | 'anexo5' | 'presumido';
  nome: string;
  linhas: LinhaSimulador[];
  total: number;
  /** Quanto sobra no mês, antes das despesas do consultório. */
  liquido: number;
  /** Por que o cenário não vale (acima do limite do Simples). */
  aviso?: string;
};

const reaisSimples = (c: number) =>
  (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** O Carnê-Leão de um mês "médio", com as mesmas regras da prévia. */
function carneLeaoDoMesMedio(
  receita: number,
  livroCaixa: number,
  previdencia: number,
  dependentes: number,
  mes: string,
): number {
  const legais = Math.min(
    receita,
    Math.min(livroCaixa, receita) + previdencia + dependentes * DEDUCAO_DEPENDENTE_MENSAL,
  );
  const deducao = Math.max(legais, Math.min(DESCONTO_SIMPLIFICADO_MENSAL, receita));
  return impostoMensal(receita - deducao, mes, receita).imposto;
}

/**
 * Quanto sai por mês em impostos em cada jeito de trabalhar. Como PF: Carnê-Leão (com livro-caixa,
 * INSS e dependentes), o INSS escolhido, o ISS fixo da prefeitura e, desde 2027, CBS e IBS. Como
 * empresa: Simples no Anexo III (pró-labore de 28% da receita, o Fator R, nunca abaixo do salário
 * mínimo) ou no Anexo V (um salário mínimo), e Lucro Presumido (um salário mínimo). Psicóloga não
 * pode ser MEI.
 */
export function simularPfPj(e: EntradaSimulador): Cenario[] {
  const ano = Number(e.mes.slice(0, 4));
  const dependentes = e.dependentes ?? 0;
  const inssPf = inssAutonoma(e.receita, e.inssPf, ano);
  const ir = carneLeaoDoMesMedio(e.receita, e.despesas, inssPf, dependentes, e.mes);
  const iss = Math.round((e.issPfAnual ?? 0) / 12);
  const ref = cbsIbsDoMes(e.receita, e.mes);
  const linhasPf: LinhaSimulador[] = [
    { rotulo: 'Carnê-Leão (DARF 0190)', valor: ir },
    { rotulo: 'INSS de autônoma', valor: inssPf },
  ];
  if (iss) linhasPf.push({ rotulo: 'ISS fixo da prefeitura (1/12)', valor: iss });
  if (ref.cobrado) linhasPf.push({ rotulo: 'CBS e IBS (reforma)', valor: ref.cbs + ref.ibs });
  const totalPf = linhasPf.reduce((t, l) => t + l.valor, 0);
  const pf: Cenario = {
    id: 'pf',
    nome: 'Pessoa física (Carnê-Leão)',
    linhas: linhasPf,
    total: totalPf,
    liquido: e.receita - totalPf,
  };
  const minimo = valoresInss(ano).salarioMinimo;
  const base = { issAliquota: e.issAliquota ?? 0.05, contador: e.contadorPj, dependentes };
  const pj = (
    id: Cenario['id'],
    nome: string,
    regime: 'simples' | 'presumido',
    proLabore: number,
  ): Cenario => {
    const x = impostosDaEmpresa(regime, e.mes, e.receita, e.receita * 12, { ...base, proLabore });
    return {
      id,
      nome,
      linhas: x.linhas.map((l) => ({ rotulo: l.rotulo, valor: l.valor })),
      total: x.total,
      liquido: e.receita - x.total,
      ...(x.aviso ? { aviso: x.aviso } : {}),
    };
  };
  const proLaboreIII = Math.max(minimo, Math.ceil(e.receita * FATOR_R_MINIMO));
  return [
    pf,
    pj('anexo3', 'Empresa no Simples, Anexo III (Fator R de 28%)', 'simples', proLaboreIII),
    pj('anexo5', 'Empresa no Simples, Anexo V', 'simples', minimo),
    pj('presumido', 'Empresa no Lucro Presumido', 'presumido', minimo),
  ];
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
