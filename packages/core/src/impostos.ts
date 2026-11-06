// Tabelas de impostos da psicóloga autônoma (grupo B, pedido do Bruno, 06/11/2026). Tudo em
// centavos. Este é o ÚNICO lugar com números da Receita: quando a tabela mudar, acrescente uma
// vigência nova em TABELAS_IRPF (a mais recente por último) e atualize os testes em
// tests/impostos.test.ts. As telas sempre mostram o resultado como estimativa.
//
// Fontes (conferidas em 06/11/2026):
// - Tabela progressiva mensal do IRPF a partir de maio de 2025 (Lei 15.191/2025), que segue em 2026.
// - Redução mensal de 2026 (Lei 15.270/2025): até R$ 5.000,00 de rendimento tributável no mês, a
//   redução é de até R$ 312,89 (zera o imposto de quem usa o desconto simplificado de R$ 607,20);
//   de R$ 5.000,01 a R$ 7.350,00, é R$ 978,62 − 0,133145 × rendimento; acima disso, nenhuma. Vale
//   também no Carnê-Leão.
// - DARF do Carnê-Leão: código 0190, vence no último dia útil do mês seguinte ao recebimento; abaixo
//   de R$ 10,00 não se paga, soma com o mês seguinte.
// - Simples Nacional, Anexos III e V (LC 123/2006, redação da LC 155/2016), Fator R de 28%.
// - INSS 2026: teto R$ 8.475,55; salário mínimo R$ 1.621,00.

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

/** Abaixo disso o DARF não é pago: o valor soma com o do mês seguinte. */
export const DARF_MINIMO = 1_000;
export const CODIGO_DARF_CARNE_LEAO = '0190';

// ─── INSS (2026) ─────────────────────────────────────────────────────────────────────────────

export const INSS_2026 = {
  teto: 847_555,
  salarioMinimo: 162_100,
  /** Contribuinte individual (autônoma), plano normal: 20% do que recebeu, até o teto. */
  autonomo: 0.2,
  /** Plano simplificado: 11% do salário mínimo (não conta para aposentadoria por tempo). */
  simplificado: 0.11,
  /** Sócia com pró-labore: 11% retidos, até o teto. */
  proLabore: 0.11,
} as const;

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
