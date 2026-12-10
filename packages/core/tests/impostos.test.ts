import { describe, expect, it } from 'vitest';
import {
  aliquotaEfetivaSimples,
  cbsIbsDoMes,
  DEDUCAO_DEPENDENTE_MENSAL,
  DESCONTO_SIMPLIFICADO_MENSAL,
  dasDoMes,
  encargosDoProLabore,
  fatorR,
  impostoMensal,
  impostoPelaTabela,
  inssAutonoma,
  irSobreDividendos,
  presumidoDoMes,
  reducaoMensal,
  SIMPLES_ANEXO_III,
  SIMPLES_ANEXO_V,
  TABELAS_IRPF,
  tabelaDoMes,
  valoresInss,
} from '../src/impostos';

describe('tabela do IRPF', () => {
  it('as vigências estão em ordem e a de 2026 tem a redução', () => {
    const desde = TABELAS_IRPF.map((t) => t.desde);
    expect([...desde].sort()).toEqual(desde);
    expect(tabelaDoMes('2026-11').reducao).toBeDefined();
    expect(tabelaDoMes('2025-12').reducao).toBeUndefined();
    expect(tabelaDoMes('2025-04').desde).toBe('2024-02');
    // Antes da mais antiga, usa a mais antiga.
    expect(tabelaDoMes('2020-01').desde).toBe('2024-02');
  });

  it('calcula cada faixa da tabela mensal (sem a redução)', () => {
    const t = tabelaDoMes('2025-06');
    expect(impostoPelaTabela(242_880, t)).toBe(0);
    // R$ 2.800,00 × 7,5% − 182,16 = 27,84
    expect(impostoPelaTabela(280_000, t)).toBe(2_784);
    // R$ 3.500,00 × 15% − 394,16 = 130,84
    expect(impostoPelaTabela(350_000, t)).toBe(13_084);
    // R$ 4.000,00 × 22,5% − 675,49 = 224,51
    expect(impostoPelaTabela(400_000, t)).toBe(22_451);
    // R$ 10.000,00 × 27,5% − 908,73 = 1.841,27
    expect(impostoPelaTabela(1_000_000, t)).toBe(184_127);
    expect(impostoPelaTabela(-5, t)).toBe(0);
  });

  it('em 2026, até R$ 5.000,00 com o desconto simplificado o imposto zera', () => {
    // 5.000 − 607,20 = 4.392,80 → 4.392,80 × 22,5% − 675,49 = 312,89, todo reduzido.
    const r = impostoMensal(500_000 - DESCONTO_SIMPLIFICADO_MENSAL, '2026-03', 500_000);
    expect(r.pelaTabela).toBe(31_289);
    expect(r.imposto).toBe(0);
    expect(impostoMensal(300_000, '2026-03').imposto).toBe(0);
    // Sem dedução nenhuma, a redução (no máximo R$ 312,89) não zera: 466,27 − 312,89.
    expect(impostoMensal(500_000, '2026-03').imposto).toBe(46_627 - 31_289);
  });

  it('em 2026, de R$ 5.000,01 a R$ 7.350,00 a redução diminui aos poucos', () => {
    const t = tabelaDoMes('2026-01');
    // 978,62 − 0,133145 × 6.500 = 113,18
    expect(reducaoMensal(650_000, t)).toBe(11_318);
    const r = impostoMensal(650_000, '2026-01');
    // 6.500 × 27,5% − 908,73 = 878,77
    expect(r.imposto).toBe(87_877 - 11_318);
    expect(reducaoMensal(735_000, t)).toBe(0);
    expect(reducaoMensal(800_000, t)).toBe(0);
    expect(impostoMensal(800_000, '2026-01').imposto).toBe(129_127);
  });

  it('a redução usa o rendimento bruto do mês, não a base depois do livro-caixa', () => {
    // Recebeu R$ 9.000,00, deduziu R$ 4.500,00: base 4.500, sem redução (rendimento acima de 7.350).
    const r = impostoMensal(450_000, '2026-05', 900_000);
    expect(r.reducao).toBe(0);
    expect(r.imposto).toBe(Math.round(450_000 * 0.225 - 67_549));
  });
});

describe('Simples Nacional', () => {
  it('alíquota efetiva do Anexo III e do Anexo V', () => {
    expect(aliquotaEfetivaSimples(12_000_000, SIMPLES_ANEXO_III)).toBeCloseTo(0.06);
    expect(aliquotaEfetivaSimples(12_000_000, SIMPLES_ANEXO_V)).toBeCloseTo(0.155);
    // RBT12 de R$ 240.000: (240.000 × 11,2% − 9.360) / 240.000 = 7,3%
    expect(aliquotaEfetivaSimples(24_000_000, SIMPLES_ANEXO_III)).toBeCloseTo(0.073);
    // Anexo V: (240.000 × 18% − 4.500) / 240.000 = 16,125%
    expect(aliquotaEfetivaSimples(24_000_000, SIMPLES_ANEXO_V)).toBeCloseTo(0.16125);
    expect(aliquotaEfetivaSimples(500_000_000, SIMPLES_ANEXO_III)).toBeNull();
  });
});

describe('INSS, Simples, Lucro Presumido e reforma (revisão de 10/12/2026)', () => {
  it('INSS de autônoma: 20% do que recebe, do salário mínimo ao teto', () => {
    // Recebeu R$ 1.000,00: paga sobre o mínimo (R$ 1.621,00 × 20% = 324,20).
    expect(inssAutonoma(100_000, 'normal', 2026)).toBe(32_420);
    expect(inssAutonoma(500_000, 'normal', 2026)).toBe(100_000);
    // Acima do teto (R$ 8.475,55 × 20% = 1.695,11).
    expect(inssAutonoma(2_000_000, 'normal', 2026)).toBe(169_511);
    expect(inssAutonoma(0, 'normal', 2026)).toBe(0);
    expect(inssAutonoma(500_000, 'simplificado', 2026)).toBe(17_831);
    expect(inssAutonoma(500_000, 'nenhum', 2026)).toBe(0);
    // 2027 ainda sem os valores oficiais: usa os de 2026 e avisa.
    expect(valoresInss(2027)).toMatchObject({ ano: 2026, provisorio: true });
    expect(valoresInss(2026).provisorio).toBe(false);
  });

  it('pró-labore: 11% de INSS e IR com o desconto simplificado', () => {
    expect(encargosDoProLabore(162_100, '2026-06')).toEqual({ inss: 17_831, ir: 0 });
    // R$ 10.000: INSS 11% do teto = 932,31; base 9.067,69 × 27,5% − 908,73 = 1.584,88 (sem redução).
    expect(encargosDoProLabore(1_000_000, '2026-06')).toEqual({ inss: 93_231, ir: 158_488 });
  });

  it('Simples: o Fator R escolhe o anexo', () => {
    expect(fatorR(3_600_000, 12_000_000)).toBeCloseTo(0.3);
    // Pró-labore de R$ 3.000 sobre R$ 10.000 por mês: 30% → Anexo III, 6%.
    const iii = dasDoMes(1_000_000, 12_000_000, 3_600_000);
    expect(iii).toMatchObject({ anexo: 'III', das: 60_000 });
    // Pró-labore de um salário mínimo: Anexo V, 15,5%.
    const v = dasDoMes(1_000_000, 12_000_000, 162_100 * 12);
    expect(v).toMatchObject({ anexo: 'V', das: 155_000 });
    // Sem histórico, a receita do mês × 12.
    expect(dasDoMes(1_000_000, 0, 3_600_000).rbt12).toBe(12_000_000);
    expect(dasDoMes(50_000_000, 600_000_000, 0).aliquota).toBeNull();
  });

  it('Lucro Presumido: PIS/Cofins até 2026, IRPJ com adicional e CSLL', () => {
    // R$ 10.000: PIS/Cofins 365; IRPJ 10.000 × 32% × 15% = 480; CSLL 10.000 × 32% × 9% = 288.
    expect(presumidoDoMes(1_000_000, '2026-06')).toEqual({
      pisCofins: 36_500,
      irpj: 48_000,
      csll: 28_800,
    });
    // R$ 100.000: lucro presumido 32.000; IRPJ 4.800 + 10% × 12.000 = 6.000.
    expect(presumidoDoMes(10_000_000, '2026-06').irpj).toBe(600_000);
    // Em 2027, PIS e Cofins saem (entra a CBS).
    expect(presumidoDoMes(1_000_000, '2027-02').pisCofins).toBe(0);
    // LC 224/2025: acima de R$ 5 milhões por ano, a presunção sobe 10% (CSLL só desde abril).
    const grande = presumidoDoMes(50_000_000, '2026-02');
    const semMajorar = presumidoDoMes(50_000_000, '2025-12');
    expect(grande.irpj).toBeGreaterThan(semMajorar.irpj);
    expect(grande.csll).toBe(semMajorar.csll);
    expect(presumidoDoMes(50_000_000, '2026-04').csll).toBeGreaterThan(semMajorar.csll);
  });

  it('CBS e IBS: nada em 2026 (teste); em 2027, 10,4% + 0,1% com redução de 60%', () => {
    expect(cbsIbsDoMes(1_000_000, '2026-11')).toMatchObject({ cbs: 0, ibs: 0, cobrado: false });
    const r = cbsIbsDoMes(1_000_000, '2027-01');
    expect(r).toMatchObject({ cbs: 41_600, ibs: 400, cobrado: true });
    expect(r.aliquota).toBeCloseTo(0.042);
  });

  it('IR sobre lucros acima de R$ 50 mil no mês', () => {
    expect(irSobreDividendos(5_000_000, '2026-03')).toBe(0);
    expect(irSobreDividendos(6_000_000, '2026-03')).toBe(600_000);
    expect(irSobreDividendos(6_000_000, '2025-12')).toBe(0);
    expect(DEDUCAO_DEPENDENTE_MENSAL).toBe(18_959);
  });
});
