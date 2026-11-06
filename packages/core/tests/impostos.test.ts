import { describe, expect, it } from 'vitest';
import {
  aliquotaEfetivaSimples,
  DESCONTO_SIMPLIFICADO_MENSAL,
  impostoMensal,
  impostoPelaTabela,
  reducaoMensal,
  SIMPLES_ANEXO_III,
  SIMPLES_ANEXO_V,
  TABELAS_IRPF,
  tabelaDoMes,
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
