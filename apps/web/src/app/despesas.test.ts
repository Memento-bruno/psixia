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
  mediaUltimos12,
  mesmoDiaEm,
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
