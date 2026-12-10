// Tabelas de impostos da psicóloga, como pessoa física (Carnê-Leão) ou com CNPJ (Simples Nacional
// ou Lucro Presumido). Tudo em centavos. Este é o ÚNICO lugar com números da Receita: quando uma
// tabela mudar, acrescente uma vigência nova (a mais recente por último) e atualize os testes em
// tests/impostos.test.ts. As telas sempre mostram o resultado como estimativa.
//
// Fontes (revistas em 10/12/2026, pedido do Bruno):
// - Tabela progressiva mensal do IRPF desde maio de 2025 (Lei 15.191/2025). Segue igual em 2026 e,
//   até agora, em 2027: a tabela só muda por lei ou MP (os PL 5.397/2026 e 2.924/2026, que corrigem
//   a tabela, ainda não foram votados).
// - Redução mensal desde janeiro de 2026 (Lei 15.270/2025, art. 3º-A da Lei 9.250/1995): até
//   R$ 5.000,00 de rendimento tributável no mês, até R$ 312,89 (o imposto zera); de R$ 5.000,01 a
//   R$ 7.350,00, R$ 978,62 − 0,133145 × rendimento; acima disso, nenhuma. Limitada ao imposto da
//   tabela. Vale também no Carnê-Leão, sem prazo para acabar.
// - Desconto simplificado mensal: R$ 607,20 (25% da faixa isenta). Substitui TODAS as deduções do
//   mês (livro-caixa, previdência oficial, dependentes). Dependente: R$ 189,59 por mês.
// - DARF do Carnê-Leão: código 0190, vence no último dia útil do mês seguinte ao recebimento; abaixo
//   de R$ 10,00 não se paga, soma com o mês seguinte.
// - INSS 2026: salário mínimo R$ 1.621,00 (Decreto 12.797/2025); teto R$ 8.475,55 (Portaria
//   Interministerial MPS/MF 13/2026). Os de 2027 saem no fim de dezembro e em janeiro (o PLOA 2027
//   prevê salário mínimo de R$ 1.741,00); até lá, o Psixia usa os de 2026 e avisa.
// - Simples Nacional, Anexos III e V (LC 123/2006, redação da LC 155/2016). Psicologia é Anexo V,
//   ou Anexo III com o Fator R (folha de 12 meses ÷ receita de 12 meses) de 28% ou mais. Psicóloga
//   não pode ser MEI. O DAS já inclui o ISS, o INSS patronal (CPP) e, desde 2027, a CBS.
// - Lucro Presumido: presunção de 32% sobre serviços; IRPJ 15% + adicional de 10% sobre o lucro
//   presumido acima de R$ 20.000,00 por mês (R$ 60.000,00 por trimestre); CSLL 9%; PIS 0,65% e
//   Cofins 3% até dezembro de 2026. LC 224/2025: a presunção sobe 10% (32% → 35,2%) na parte da
//   receita acima de R$ 5 milhões por ano (IRPJ desde janeiro de 2026, CSLL desde abril de 2026).
//   INSS patronal de 20% sobre o pró-labore fora do DAS.
// - Reforma tributária (EC 132/2023, LC 214/2025): 2026 é ano de teste (CBS 0,9% e IBS 0,1% só
//   destacados, nada a pagar). Em 2027 a CBS substitui PIS e Cofins: o Senado fixou em 09/12/2026 a
//   alíquota de referência de 10,5%, que em 2027 e 2028 é reduzida em 0,1 ponto (10,4%), e o IBS
//   de teste é 0,1%. Serviços de saúde, entre eles a psicologia, têm redução de 60% (LC 214/2025,
//   art. 130 e Anexo III). Quem atende como pessoa física, de forma profissional, também passa a
//   ser contribuinte; o nanoempreendedor (até R$ 40.500,00 por ano) só vale para atividades
//   permitidas ao MEI, o que não inclui a psicologia.
// - Dividendos (Lei 15.270/2025): 10% retidos sobre o que uma empresa paga à mesma pessoa acima de
//   R$ 50.000,00 no mês.

export type FaixaIrpf = {
  /** Até quanto vai a faixa (centavos); `null` = sem limite. */
  ate: number | null;
  /** Alíquota (0,075 = 7,5%). */
  aliquota: number;
  /** Parcela a deduzir (centavos). */
  deduzir: number;
};

export type ReducaoMensal = {
  /** Até este rendimento (centavos), o imposto é zerado. */
  zeraAte: number;
  /** Teto da redução nessa faixa (centavos). */
  maxima: number;
  /** Na faixa de transição: redução = constante − fator × rendimento (centavos). */
  constante: number;
  fator: number;
  /** A partir daqui (centavos), sem redução. */
  semReducaoAcima: number;
};

export type TabelaIrpf = {
  /** `AAAA-MM`: primeiro mês em que vale. */
  desde: string;
  faixas: readonly FaixaIrpf[];
  reducao?: ReducaoMensal;
  /** De onde veio (aparece no ⓘ). */
  fonte: string;
};

const FAIXAS_2025: readonly FaixaIrpf[] = [
  { ate: 242_880, aliquota: 0, deduzir: 0 },
  { ate: 282_665, aliquota: 0.075, deduzir: 18_216 },
  { ate: 375_105, aliquota: 0.15, deduzir: 39_416 },
  { ate: 466_468, aliquota: 0.225, deduzir: 67_549 },
  { ate: null, aliquota: 0.275, deduzir: 90_873 },
];

/** Vigências, da mais antiga para a mais nova. */
export const TABELAS_IRPF: readonly TabelaIrpf[] = [
  {
    desde: '2024-02',
    faixas: [
      { ate: 225_920, aliquota: 0, deduzir: 0 },
      { ate: 282_665, aliquota: 0.075, deduzir: 16_944 },
      { ate: 375_105, aliquota: 0.15, deduzir: 38_144 },
      { ate: 466_468, aliquota: 0.225, deduzir: 66_277 },
      { ate: null, aliquota: 0.275, deduzir: 89_600 },
    ],
    fonte: 'Tabela mensal de fevereiro de 2024 a abril de 2025 (Lei 14.848/2024).',
  },
  {
    desde: '2025-05',
    faixas: FAIXAS_2025,
    fonte: 'Tabela mensal desde maio de 2025 (Lei 15.191/2025).',
  },
  {
    desde: '2026-01',
    faixas: FAIXAS_2025,
    reducao: {
      zeraAte: 500_000,
      maxima: 31_289,
      constante: 97_862,
      fator: 0.133145,
      semReducaoAcima: 735_000,
    },
    fonte:
      'Tabela mensal de 2026 com a redução da Lei 15.270/2025 (até R$ 312,89 para quem recebe até R$ 5.000,00 no mês, diminuindo até R$ 7.350,00).',
  },
];

/** A tabela que vale no mês `AAAA-MM` (antes da mais antiga, a mais antiga). */
export function tabelaDoMes(mes: string): TabelaIrpf {
  let escolhida = TABELAS_IRPF[0] as TabelaIrpf;
  for (const t of TABELAS_IRPF) if (t.desde <= mes) escolhida = t;
  return escolhida;
}

/** Imposto pela tabela progressiva, sem a redução. */
export function impostoPelaTabela(baseCentavos: number, tabela: TabelaIrpf): number {
  if (baseCentavos <= 0) return 0;
  const faixa =
    tabela.faixas.find((f) => f.ate === null || baseCentavos <= f.ate) ??
    (tabela.faixas[tabela.faixas.length - 1] as FaixaIrpf);
  return Math.max(0, Math.round(baseCentavos * faixa.aliquota - faixa.deduzir));
}

/** A redução de 2026 para quem teve `rendimentoCentavos` tributáveis no mês (sem o teto do imposto). */
export function reducaoMensal(rendimentoCentavos: number, tabela: TabelaIrpf): number {
  const r = tabela.reducao;
  if (!r || rendimentoCentavos > r.semReducaoAcima) return 0;
  if (rendimentoCentavos <= r.zeraAte) return r.maxima;
  return Math.max(0, Math.round(r.constante - r.fator * rendimentoCentavos));
}

export type ImpostoMensal = {
  tabela: TabelaIrpf;
  /** Alíquota da faixa em que a base caiu. */
  aliquota: number;
  pelaTabela: number;
  reducao: number;
  imposto: number;
};

/**
 * Imposto do mês: tabela progressiva sobre a `base` menos a redução de 2026, calculada sobre o
 * `rendimento` tributável do mês (o bruto, antes do livro-caixa: é a leitura literal da lei e dá o
 * valor mais alto, o lado seguro de uma estimativa). Sem `rendimento`, usa a própria base.
 */
export function impostoMensal(
  baseCentavos: number,
  mes: string,
  rendimentoCentavos = baseCentavos,
): ImpostoMensal {
  const tabela = tabelaDoMes(mes);
  const pelaTabela = impostoPelaTabela(baseCentavos, tabela);
  const reducao = Math.min(pelaTabela, reducaoMensal(rendimentoCentavos, tabela));
  const faixa = tabela.faixas.find((f) => f.ate === null || baseCentavos <= f.ate);
  return {
    tabela,
    aliquota: baseCentavos > 0 ? (faixa?.aliquota ?? 0) : 0,
    pelaTabela,
    reducao,
    imposto: pelaTabela - reducao,
  };
}

/** Dedução mensal por dependente no Carnê-Leão e na fonte. */
export const DEDUCAO_DEPENDENTE_MENSAL = 18_959;

/** Abaixo disso o DARF não é pago: o valor soma com o do mês seguinte. */
export const DARF_MINIMO = 1_000;
export const CODIGO_DARF_CARNE_LEAO = '0190';

// ─── INSS ────────────────────────────────────────────────────────────────────────────────────

export type ValoresInss = {
  ano: number;
  salarioMinimo: number;
  teto: number;
  fonte: string;
};

/** Salário mínimo e teto do INSS de cada ano (o mais novo por último). */
export const VALORES_INSS: readonly ValoresInss[] = [
  {
    ano: 2026,
    salarioMinimo: 162_100,
    teto: 847_555,
    fonte:
      'Salário mínimo de 2026 (Decreto 12.797/2025) e teto do INSS de 2026 (Portaria Interministerial MPS/MF 13/2026).',
  },
];

/** Os valores do ano; `provisorio` = o ano ainda não tem os oficiais e usa os do último publicado. */
export function valoresInss(ano: number): ValoresInss & { provisorio: boolean } {
  let v = VALORES_INSS[0] as ValoresInss;
  for (const x of VALORES_INSS) if (x.ano <= ano) v = x;
  return { ...v, provisorio: v.ano < ano };
}

export const INSS_2026 = {
  teto: 847_555,
  salarioMinimo: 162_100,
  /** Contribuinte individual (autônoma), plano normal: 20% do que recebeu, do mínimo ao teto. */
  autonomo: 0.2,
  /** Plano simplificado: 11% do salário mínimo (não conta para aposentadoria por tempo). */
  simplificado: 0.11,
  /** Sócia com pró-labore: 11% retidos, até o teto. */
  proLabore: 0.11,
  /** A empresa fora do Simples (Lucro Presumido) paga 20% sobre o pró-labore. */
  patronal: 0.2,
} as const;

export type PlanoInss = 'normal' | 'simplificado' | 'nenhum';

/**
 * O INSS da autônoma no mês. No plano normal, 20% do que recebeu, nunca sobre menos que um salário
 * mínimo nem mais que o teto. No mês sem receita, nada (a contribuinte individual só contribui
 * quando trabalha).
 */
export function inssAutonoma(receitaCentavos: number, plano: PlanoInss, ano: number): number {
  if (plano === 'nenhum' || receitaCentavos <= 0) return 0;
  const v = valoresInss(ano);
  if (plano === 'simplificado') return Math.round(v.salarioMinimo * INSS_2026.simplificado);
  const base = Math.min(Math.max(receitaCentavos, v.salarioMinimo), v.teto);
  return Math.round(base * INSS_2026.autonomo);
}

/** INSS e IR retidos do pró-labore da sócia (tratada como assalariada). */
export function encargosDoProLabore(
  proLaboreCentavos: number,
  mes: string,
  dependentes = 0,
): { inss: number; ir: number } {
  if (proLaboreCentavos <= 0) return { inss: 0, ir: 0 };
  const v = valoresInss(Number(mes.slice(0, 4)));
  const inss = Math.round(Math.min(proLaboreCentavos, v.teto) * INSS_2026.proLabore);
  const deducao = Math.max(
    inss + dependentes * DEDUCAO_DEPENDENTE_MENSAL,
    DESCONTO_SIMPLIFICADO_MENSAL,
  );
  const ir = impostoMensal(
    Math.max(0, proLaboreCentavos - deducao),
    mes,
    proLaboreCentavos,
  ).imposto;
  return { inss, ir };
}

/** Desconto simplificado mensal (25% da faixa isenta), usado no IR do pró-labore. */
export const DESCONTO_SIMPLIFICADO_MENSAL = 60_720;

// ─── Simples Nacional ────────────────────────────────────────────────────────────────────────

export type FaixaSimples = { ate: number; aliquota: number; deduzir: number };

/** Receita bruta dos últimos 12 meses (RBT12), em centavos. */
export const SIMPLES_ANEXO_III: readonly FaixaSimples[] = [
  { ate: 18_000_000, aliquota: 0.06, deduzir: 0 },
  { ate: 36_000_000, aliquota: 0.112, deduzir: 936_000 },
  { ate: 72_000_000, aliquota: 0.135, deduzir: 1_764_000 },
  { ate: 180_000_000, aliquota: 0.16, deduzir: 3_564_000 },
  { ate: 360_000_000, aliquota: 0.21, deduzir: 12_564_000 },
  { ate: 480_000_000, aliquota: 0.33, deduzir: 64_800_000 },
];

export const SIMPLES_ANEXO_V: readonly FaixaSimples[] = [
  { ate: 18_000_000, aliquota: 0.155, deduzir: 0 },
  { ate: 36_000_000, aliquota: 0.18, deduzir: 450_000 },
  { ate: 72_000_000, aliquota: 0.195, deduzir: 990_000 },
  { ate: 180_000_000, aliquota: 0.205, deduzir: 1_710_000 },
  { ate: 360_000_000, aliquota: 0.23, deduzir: 6_210_000 },
  { ate: 480_000_000, aliquota: 0.305, deduzir: 54_000_000 },
];

/** Com folha (pró-labore) de pelo menos 28% da receita, a psicóloga fica no Anexo III. */
export const FATOR_R_MINIMO = 0.28;

/** Folha dos últimos 12 meses ÷ receita dos últimos 12 meses. */
export const fatorR = (folha12Centavos: number, rbt12Centavos: number): number =>
  rbt12Centavos > 0 ? folha12Centavos / rbt12Centavos : 0;

export type ApuracaoSimples = {
  anexo: 'III' | 'V';
  fatorR: number;
  /** Receita dos 12 meses usada (na falta de histórico, a do mês × 12). */
  rbt12: number;
  /** `null` = acima do limite do Simples (R$ 4,8 milhões). */
  aliquota: number | null;
  das: number;
};

/**
 * O DAS do mês da psicóloga no Simples: o anexo sai do Fator R, a alíquota efetiva da receita dos
 * 12 meses anteriores (no começo da empresa, sem 12 meses de história, a receita do mês × 12, como
 * manda a LC 123/2006, art. 18, § 2º, para o primeiro mês).
 */
export function dasDoMes(
  receitaMesCentavos: number,
  rbt12Centavos: number,
  folha12Centavos: number,
): ApuracaoSimples {
  const rbt12 = rbt12Centavos > 0 ? rbt12Centavos : receitaMesCentavos * 12;
  const r = fatorR(folha12Centavos, rbt12);
  const anexo = r >= FATOR_R_MINIMO ? 'III' : 'V';
  const aliquota = aliquotaEfetivaSimples(
    rbt12,
    anexo === 'III' ? SIMPLES_ANEXO_III : SIMPLES_ANEXO_V,
  );
  return {
    anexo,
    fatorR: r,
    rbt12,
    aliquota,
    das: aliquota === null ? 0 : Math.round(receitaMesCentavos * aliquota),
  };
}

/** Alíquota efetiva do Simples para a receita dos últimos 12 meses; `null` acima do limite. */
export function aliquotaEfetivaSimples(
  rbt12Centavos: number,
  anexo: readonly FaixaSimples[],
): number | null {
  if (rbt12Centavos <= 0) return (anexo[0] as FaixaSimples).aliquota;
  const f = anexo.find((x) => rbt12Centavos <= x.ate);
  if (!f) return null;
  return (rbt12Centavos * f.aliquota - f.deduzir) / rbt12Centavos;
}

// ─── Lucro Presumido ─────────────────────────────────────────────────────────────────────────

export const LUCRO_PRESUMIDO = {
  /** Presunção do lucro para serviços (IRPJ e CSLL). */
  presuncao: 0.32,
  irpj: 0.15,
  /** Adicional do IRPJ sobre o lucro presumido acima de R$ 20.000,00 por mês. */
  adicional: 0.1,
  limiteAdicionalMes: 2_000_000,
  csll: 0.09,
  pis: 0.0065,
  cofins: 0.03,
  /** LC 224/2025: +10% na presunção sobre a receita acima de R$ 5 milhões por ano. */
  majoracao: 0.1,
  limiteMajoracaoAno: 500_000_000,
  /** Primeiro mês da majoração: IRPJ e CSLL (noventena). */
  majoracaoIrpjDesde: '2026-01',
  majoracaoCsllDesde: '2026-04',
} as const;

export type ApuracaoPresumido = {
  /** PIS e Cofins (até 2026). */
  pisCofins: number;
  irpj: number;
  csll: number;
};

/**
 * IRPJ, CSLL, PIS e Cofins do mês no Lucro Presumido. IRPJ e CSLL são trimestrais: aqui, a parte
 * do mês (o trimestre dividido por três), para comparar e reservar todo mês.
 */
export function presumidoDoMes(receitaMesCentavos: number, mes: string): ApuracaoPresumido {
  const L = LUCRO_PRESUMIDO;
  const r = Math.max(0, receitaMesCentavos);
  const acima = Math.max(0, r - L.limiteMajoracaoAno / 12);
  const extra = L.presuncao * L.majoracao * acima;
  const baseIrpj = r * L.presuncao + (mes >= L.majoracaoIrpjDesde ? extra : 0);
  const baseCsll = r * L.presuncao + (mes >= L.majoracaoCsllDesde ? extra : 0);
  const irpj = baseIrpj * L.irpj + Math.max(0, baseIrpj - L.limiteAdicionalMes) * L.adicional;
  return {
    pisCofins: cbsIbsDoMes(r, mes).cobrado ? 0 : Math.round(r * (L.pis + L.cofins)),
    irpj: Math.round(irpj),
    csll: Math.round(baseCsll * L.csll),
  };
}

// ─── Reforma tributária (CBS e IBS) ──────────────────────────────────────────────────────────

export type VigenciaReforma = {
  /** `AAAA-MM`. */
  desde: string;
  cbs: number;
  ibs: number;
  /** `false` = só destacado na nota (teste), nada a pagar. */
  cobrado: boolean;
  fonte: string;
};

export const VIGENCIAS_REFORMA: readonly VigenciaReforma[] = [
  {
    desde: '2026-01',
    cbs: 0.009,
    ibs: 0.001,
    cobrado: false,
    fonte: '2026 é ano de teste: CBS de 0,9% e IBS de 0,1% só aparecem na nota, sem pagar.',
  },
  {
    desde: '2027-01',
    cbs: 0.104,
    ibs: 0.001,
    cobrado: true,
    fonte:
      'CBS de 10,5% (alíquota de referência de 2027 fixada pelo Senado em 09/12/2026) menos 0,1 ponto em 2027, e IBS de teste de 0,1%, com a redução de 60% dos serviços de saúde (LC 214/2025, art. 130).',
  },
];

/** Redução das alíquotas para serviços de saúde, entre eles a psicologia. */
export const REDUCAO_SAUDE = 0.6;

export function vigenciaReforma(mes: string): VigenciaReforma | null {
  let v: VigenciaReforma | null = null;
  for (const x of VIGENCIAS_REFORMA) if (x.desde <= mes) v = x;
  return v;
}

/**
 * CBS e IBS do mês de quem está no regime regular (pessoa física ou Lucro Presumido), já com a
 * redução de 60% da saúde e sem créditos (a psicóloga quase não compra com imposto destacado). No
 * Simples, a CBS vai dentro do DAS.
 */
export function cbsIbsDoMes(
  receitaMesCentavos: number,
  mes: string,
): { cbs: number; ibs: number; aliquota: number; cobrado: boolean } {
  const v = vigenciaReforma(mes);
  if (!v?.cobrado) return { cbs: 0, ibs: 0, aliquota: 0, cobrado: false };
  const fator = 1 - REDUCAO_SAUDE;
  const r = Math.max(0, receitaMesCentavos);
  return {
    cbs: Math.round(r * v.cbs * fator),
    ibs: Math.round(r * v.ibs * fator),
    aliquota: (v.cbs + v.ibs) * fator,
    cobrado: true,
  };
}

// ─── Dividendos ──────────────────────────────────────────────────────────────────────────────

export const RETENCAO_DIVIDENDOS = { limiteMes: 5_000_000, aliquota: 0.1 } as const;

/** IR retido sobre os lucros pagos no mês pela mesma empresa (Lei 15.270/2025), desde 2026. */
export const irSobreDividendos = (lucroCentavos: number, mes: string): number =>
  mes >= '2026-01' && lucroCentavos > RETENCAO_DIVIDENDOS.limiteMes
    ? Math.round(lucroCentavos * RETENCAO_DIVIDENDOS.aliquota)
    : 0;
