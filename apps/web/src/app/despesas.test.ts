// Dados INVENTADOS.
import { DESCONTO_SIMPLIFICADO_MENSAL } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  CATEGORIAS,
  carneLeaoDoAno,
  custoSalaNoMes,
  type Despesa,
  dedutivelPorMes,
  impostosDaEmpresa,
  mediaUltimos12,
  mesmoDiaEm,
  previdenciaPorMes,
  receita12Meses,
  receitasPorMes,
  recorrentesPendentes,
  simularPfPj,
  textoRateio,
  valorDedutivel,
} from './despesas';

const despesa = (d: Partial<Despesa>): Despesa => ({
  id: 'd1',
  data: '2026-03-10',
  valor_centavos: 100_000,
  categoria: 'aluguel',
  descricao: null,
  dedutivel: true,
  rateio: null,
  recorrente: false,
  origem_id: null,
  origem: null,
  comprovante_id: null,
  ...d,
});

let n = 0;
const sessao = (s: Partial<SessaoResumo>): SessaoResumo => ({
  id: `s${++n}`,
  data: '2026-03-02',
  hora_inicio: '09:00',
  duracao_min: 50,
  presenca: 'presente',
  paga: true,
  valor_centavos: 20_000,
  ...s,
});
const paciente = (sessoes: SessaoResumo[], tipo: string | null = null): PacienteLista => ({
  id: `p${++n}`,
  codigo: 'P000001',
  nome: 'Paciente Inventado',
  cpf: null,
  status: 'ativo',
  tipo,
  nascimento: null,
  alertas: [],
  sessoes,
});

describe('categorias e rateio', () => {
  it('as não dedutíveis vêm desmarcadas e supervisão pede para conferir', () => {
    const nao = CATEGORIAS.filter((c) => !c.dedutivel).map((c) => c.id);
    expect(nao).toEqual(['equipamentos', 'carro', 'pessoal']);
    expect(CATEGORIAS.find((c) => c.id === 'supervisao')?.aviso).toMatch(/contador/);
  });

  it('só a parte do consultório entra, e só se dedutível', () => {
    expect(valorDedutivel(despesa({ rateio: 0.2 }))).toBe(20_000);
    expect(valorDedutivel(despesa({ dedutivel: false }))).toBe(0);
    expect(textoRateio(0.2)).toBe('1/5');
    expect(textoRateio(null)).toBe('tudo');
    expect(textoRateio(0.15)).toBe('15%');
    const m = dedutivelPorMes([
      despesa({ id: 'a', rateio: 0.5 }),
      despesa({ id: 'b', data: '2026-03-20' }),
      despesa({ id: 'c', data: '2026-04-01', dedutivel: false }),
    ]);
    expect([...m]).toEqual([['2026-03', 150_000]]);
  });
});

describe('recorrentes', () => {
  it('oferece a do mês seguinte só uma vez e para quando desmarca', () => {
    const base = despesa({ id: 'r1', data: '2026-01-31', recorrente: true });
    expect(recorrentesPendentes([base], '2026-02').map((d) => d.id)).toEqual(['r1']);
    expect(mesmoDiaEm('2026-01-31', '2026-02')).toBe('2026-02-28');
    const copia = despesa({ id: 'r2', data: '2026-02-28', recorrente: true, origem_id: 'r1' });
    expect(recorrentesPendentes([base, copia], '2026-02')).toEqual([]);
    expect(recorrentesPendentes([base, copia], '2026-03').map((d) => d.id)).toEqual(['r2']);
    const encerrada = { ...copia, recorrente: false };
    expect(recorrentesPendentes([base, encerrada], '2026-03')).toEqual([]);
    // Não volta para trás.
    expect(recorrentesPendentes([base], '2025-12')).toEqual([]);
  });
});

describe('receitas', () => {
  it('só sessões pagas, pela data, e sem convênio quando pedido', () => {
    const ps = [
      paciente([
        sessao({}),
        sessao({ paga: false }),
        sessao({ data: '2026-04-01' }),
        sessao({ tipo: 'convenio' }),
      ]),
      paciente([sessao({ valor_centavos: 15_000 })], 'plataforma'),
    ];
    expect([...receitasPorMes(ps)].sort()).toEqual([
      ['2026-03', 55_000],
      ['2026-04', 20_000],
    ]);
    expect([...receitasPorMes(ps, new Set(['convenio', 'plataforma']))].sort()).toEqual([
      ['2026-03', 20_000],
      ['2026-04', 20_000],
    ]);
  });

  it('usa o dia do pagamento e conta as parcelas de pacote no lugar das sessões do pacote', () => {
    const p = paciente([
      sessao({ data: '2026-03-30', pago_em: '2026-04-02' }),
      sessao({ data: '2026-03-10', pacote_id: 'pc1' }),
    ]);
    p.parcelas = [
      {
        id: 'x1',
        pacote_id: 'pc1',
        numero: 1,
        vencimento: '2026-03-05',
        valor_centavos: 80_000,
        paga: true,
        pago_em: '2026-03-06',
        receita_saude_em: null,
        paciente_id: p.id,
        pacote_nome: 'Pacote de 4 sessões',
        de: 2,
      },
      {
        id: 'x2',
        pacote_id: 'pc1',
        numero: 2,
        vencimento: '2026-04-05',
        valor_centavos: 80_000,
        paga: false,
        pago_em: null,
        receita_saude_em: null,
        paciente_id: p.id,
        pacote_nome: 'Pacote de 4 sessões',
        de: 2,
      },
    ];
    expect([...receitasPorMes([p])].sort()).toEqual([
      ['2026-03', 80_000],
      ['2026-04', 20_000],
    ]);
  });
});

describe('prévia do Carnê-Leão', () => {
  it('o livro-caixa que sobra passa para os meses seguintes, só dentro do ano', () => {
    const receitas = new Map([
      ['2026-01', 300_000],
      ['2026-02', 800_000],
    ]);
    const caixa = new Map([['2026-01', 500_000]]);
    const [jan, fev, mar] = carneLeaoDoAno('2026', receitas, caixa);
    expect(jan).toMatchObject({ base: 0, saldoSeguinte: 200_000, darf: 0, simplificado: false });
    expect(fev).toMatchObject({ saldoAnterior: 200_000, deducao: 200_000, base: 600_000 });
    // 6.000 × 27,5% − 908,73 = 741,27; rendimento de 8.000 > 7.350: sem redução.
    expect(fev?.imposto.imposto).toBe(74_127);
    expect(fev?.darf).toBe(74_127);
    expect(fev?.vencimento).toBe('2026-03-31');
    expect(mar?.saldoAnterior).toBe(0);
    // Dezembro vence no último dia útil de janeiro do ano seguinte.
    expect(carneLeaoDoAno('2026', receitas, caixa)[11]?.vencimento).toBe('2027-01-29');
  });

  it('o saldo não passa de um ano para o outro', () => {
    const r = carneLeaoDoAno(
      '2027',
      new Map([['2027-01', 700_000]]),
      new Map([['2026-12', 999_999]]),
    );
    expect(r[0]?.saldoAnterior).toBe(0);
  });

  it('sem livro-caixa, usa o desconto simplificado (e zera até R$ 5.000)', () => {
    const [jan] = carneLeaoDoAno('2026', new Map([['2026-01', 500_000]]), new Map());
    expect(jan?.simplificado).toBe(true);
    expect(jan?.deducao).toBe(DESCONTO_SIMPLIFICADO_MENSAL);
    expect(jan?.darf).toBe(0);
  });

  it('DARF abaixo de R$ 10,00 soma com o mês seguinte', () => {
    // Em 2025 (sem a redução): base de 2.560 → 2.560 × 7,5% − 182,16 = 9,84.
    const receitas = new Map([
      ['2025-06', 256_000 + DESCONTO_SIMPLIFICADO_MENSAL],
      ['2025-07', 256_000 + DESCONTO_SIMPLIFICADO_MENSAL],
    ]);
    const r = carneLeaoDoAno('2025', receitas, new Map());
    expect(r[5]?.imposto.imposto).toBe(984);
    expect(r[5]?.darf).toBe(0);
    expect(r[6]?.acumulado).toBe(984);
    expect(r[6]?.darf).toBe(1_968);
  });
});

describe('Carnê-Leão: INSS e dependentes (revisão de 10/12/2026)', () => {
  it('INSS pago e dependentes somam com o livro-caixa; não passam de mês', () => {
    const receitas = new Map([
      ['2026-03', 1_000_000],
      ['2026-04', 50_000],
      ['2026-05', 1_000_000],
    ]);
    const caixa = new Map([['2026-03', 200_000]]);
    const previdencia = new Map([
      ['2026-03', 100_000],
      ['2026-04', 100_000],
    ]);
    const [, , mar, abr, mai] = carneLeaoDoAno('2026', receitas, caixa, {
      previdencia,
      dependentes: 1,
    });
    // 10.000 − 2.000 − 1.000 − 189,59 = 6.810,41 → × 27,5% − 908,73 = 964,13 (sem redução).
    expect(mar).toMatchObject({
      livroCaixaUsado: 200_000,
      previdencia: 100_000,
      dependentes: 18_959,
    });
    expect(mar?.base).toBe(681_041);
    expect(mar?.darf).toBe(96_413);
    // Abril: o INSS de R$ 1.000 passa da receita de R$ 500, mas não sobra para maio.
    expect(abr?.base).toBe(0);
    expect(abr?.saldoSeguinte).toBe(0);
    expect(mai?.saldoAnterior).toBe(0);
    // Maio: só o dependente (189,59), menos que o desconto simplificado.
    expect(mai?.deducao).toBe(DESCONTO_SIMPLIFICADO_MENSAL);
  });

  it('o INSS lançado sai do livro-caixa e vira previdência', () => {
    const ds = [
      despesa({ data: '2026-03-10', valor_centavos: 100_000, categoria: 'luz' }),
      despesa({ data: '2026-03-15', valor_centavos: 50_000, categoria: 'inss' }),
    ];
    expect(dedutivelPorMes(ds).get('2026-03')).toBe(100_000);
    expect(previdenciaPorMes(ds).get('2026-03')).toBe(50_000);
  });
});

describe('impostos da empresa (CNPJ)', () => {
  const base = { proLabore: null, issAliquota: 0.05, contador: 0, dependentes: 0 };

  it('Simples: Fator R pelo pró-labore, DAS, INSS e IR do pró-labore', () => {
    const iii = impostosDaEmpresa('simples', '2026-06', 1_000_000, 12_000_000, {
      ...base,
      proLabore: 300_000,
    });
    expect(iii.simples).toMatchObject({ anexo: 'III', das: 60_000 });
    // INSS 11% de 3.000 = 330; IR: 3.000 − 607,20 = 2.392,80, isento.
    expect(iii.total).toBe(60_000 + 33_000);
    const v = impostosDaEmpresa('simples', '2026-06', 1_000_000, 12_000_000, base);
    expect(v.simples?.anexo).toBe('V');
    expect(v.proLabore).toBe(162_100);
  });

  it('Lucro Presumido: PIS/Cofins em 2026, CBS e IBS em 2027', () => {
    const p26 = impostosDaEmpresa('presumido', '2026-06', 1_000_000, 0, base);
    const rot26 = p26.linhas.map((l) => l.rotulo);
    expect(rot26).toContain('PIS e Cofins');
    expect(p26.linhas.find((l) => l.rotulo === 'ISS da prefeitura')?.valor).toBe(50_000);
    expect(p26.linhas.find((l) => l.rotulo.startsWith('INSS da empresa'))?.valor).toBe(32_420);
    const p27 = impostosDaEmpresa('presumido', '2027-06', 1_000_000, 0, base);
    expect(p27.linhas.map((l) => l.rotulo)).toContain('CBS e IBS (reforma)');
    expect(p27.linhas.find((l) => l.rotulo === 'CBS e IBS (reforma)')?.valor).toBe(42_000);
  });

  it('lucro acima de R$ 50 mil no mês: 10% de IR retido', () => {
    const r = impostosDaEmpresa('simples', '2026-06', 10_000_000, 120_000_000, base);
    expect(r.linhas.at(-1)?.rotulo).toContain('R$ 50 mil');
  });

  it('receita de 12 meses: soma, ou média × 12 no começo', () => {
    const cheia = new Map(
      Array.from({ length: 14 }, (_, i) => {
        const d = new Date(Date.UTC(2025, i, 1));
        return [d.toISOString().slice(0, 7), 100_000] as const;
      }),
    );
    expect(receita12Meses(cheia, '2026-03')).toBe(1_200_000);
    const nova = new Map([
      ['2026-01', 100_000],
      ['2026-02', 300_000],
    ]);
    expect(receita12Meses(nova, '2026-03')).toBe(2_400_000);
    expect(receita12Meses(new Map(), '2026-03')).toBe(0);
  });
});

describe('sala sublocada', () => {
  const ps = [
    paciente([
      sessao({ data: '2026-03-02', hora_inicio: '09:00', duracao_min: 50 }),
      sessao({ data: '2026-03-02', hora_inicio: '10:00', duracao_min: 90 }),
      sessao({ data: '2026-03-02', hora_inicio: '14:00' }),
      sessao({ data: '2026-03-03', hora_inicio: '19:00', online: true }),
      sessao({ data: '2026-03-04', hora_inicio: '19:00', presenca: 'falta_justificada' }),
      sessao({ data: '2026-03-05', hora_inicio: '19:00', presenca: 'falta' }),
    ]),
  ];
  it('por hora, por turno e mensal', () => {
    const hora = custoSalaNoMes(ps, '2026-03', {
      modo: 'hora',
      valor_centavos: 3_000,
      descricao: '',
    });
    expect(hora).toMatchObject({ sessoes: 4, horas: 5, custo: 15_000 });
    const turno = custoSalaNoMes(ps, '2026-03', {
      modo: 'turno',
      valor_centavos: 8_000,
      descricao: '',
    });
    // 02 manhã, 02 tarde, 05 noite.
    expect(turno).toMatchObject({ turnos: 3, custo: 24_000 });
    const mes = custoSalaNoMes(ps, '2026-03', {
      modo: 'mensal',
      valor_centavos: 90_000,
      descricao: '',
    });
    expect(mes.custo).toBe(90_000);
  });
});

describe('simulador PF x PJ', () => {
  it('quatro cenários; em 2027, CBS e IBS para a pessoa física e o Presumido', () => {
    const c26 = simularPfPj({
      receita: 1_000_000,
      despesas: 0,
      inssPf: 'normal',
      contadorPj: 0,
      mes: '2026-06',
      issPfAnual: 120_000,
    });
    expect(c26.map((c) => c.id)).toEqual(['pf', 'anexo3', 'anexo5', 'presumido']);
    expect(c26[0]?.linhas.find((l) => l.rotulo.startsWith('ISS'))?.valor).toBe(10_000);
    expect(c26[0]?.linhas.some((l) => l.rotulo.startsWith('CBS'))).toBe(false);
    const c27 = simularPfPj({
      receita: 1_000_000,
      despesas: 0,
      inssPf: 'normal',
      contadorPj: 0,
      mes: '2027-01',
    });
    expect(c27[0]?.linhas.find((l) => l.rotulo.startsWith('CBS'))?.valor).toBe(42_000);
    // No Simples, a CBS vai dentro do DAS: o DAS não muda.
    expect(c27[1]?.linhas[0]?.valor).toBe(c26[1]?.linhas[0]?.valor);
  });

  it('três cenários; no Anexo III o pró-labore é 28% da receita', () => {
    const [pf, iii, v] = simularPfPj({
      receita: 1_000_000,
      despesas: 200_000,
      inssPf: 'normal',
      contadorPj: 30_000,
      mes: '2026-06',
    });
    expect(pf?.id).toBe('pf');
    // INSS 20% de 8.475,55 (teto) = 1.695,11; base = 10.000 − 2.000 − 1.695,11 = 6.304,89.
    expect(pf?.linhas[1]?.valor).toBe(169_511);
    expect(iii?.linhas[1]?.rotulo).toContain('2.800,00');
    // DAS do Anexo III com RBT12 de 120.000: 6%.
    expect(iii?.linhas[0]?.valor).toBe(60_000);
    expect(v?.linhas[0]?.valor).toBe(155_000);
    for (const c of [pf, iii, v]) expect(c?.liquido).toBe(1_000_000 - (c?.total ?? 0));
  });

  it('média dos últimos 12 meses fechados', () => {
    const m = new Map([
      ['2026-10', 120_000],
      ['2025-11', 120_000],
      ['2025-10', 999_999],
      ['2026-11', 999_999],
    ]);
    expect(mediaUltimos12(m, '2026-11')).toBe(20_000);
  });
});
