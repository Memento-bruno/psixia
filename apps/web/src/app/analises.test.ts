import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  acumuladoNoAno,
  aniversariosProximos,
  comparacao,
  concentracao,
  dataDeSaida,
  diasEntre,
  dividas,
  explicarPrevisao,
  faixasEtarias,
  faltasPorMes,
  faturadoPorDiaDaSemana,
  faturadoPorTipo,
  fluxoMensal,
  historicoMensal,
  indicadores,
  mapaDeHorarios,
  mesCorrenteSomado,
  prever,
  riscoDeAbandono,
  ritmoDoPaciente,
  somarDias,
  somarMeses,
  taxaDeSaida,
  variacao,
} from './analises';

let n = 0;
const sessao = (data: string | null, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: `s${n++}`,
  data,
  hora_inicio: null,
  presenca: 'presente',
  paga: true,
  valor_centavos: 15000,
  ...extra,
});
const paciente = (
  id: string,
  sessoes: SessaoResumo[],
  extra: Partial<PacienteLista> = {},
): PacienteLista => ({
  id,
  codigo: `P${id}`,
  nome: `Paciente ${id}`,
  cpf: null,
  status: 'ativo',
  nascimento: null,
  alertas: [],
  sessoes,
  ...extra,
});
/** Uma sessão a cada `passo` dias, de `de` até `ate`. Pacientes INVENTADOS. */
const semanal = (de: string, ate: string, passo = 7, extra: Partial<SessaoResumo> = {}) => {
  const r: SessaoResumo[] = [];
  for (let d = de; d <= ate; d = somarDias(d, passo)) r.push(sessao(d, extra));
  return r;
};

describe('datas', () => {
  it('soma meses sem passar do último dia', () => {
    expect(somarMeses('2026-03-31', -1)).toBe('2026-02-28');
    expect(somarMeses('2024-03-31', -1)).toBe('2024-02-29');
    expect(somarMeses('2026-01-15', -1)).toBe('2025-12-15');
    expect(somarMeses('2026-10-23', -12)).toBe('2025-10-23');
  });
});

describe('comparação de períodos', () => {
  const hoje = '2026-10-23';
  it('ano x ano acumulado até o mesmo dia', () => {
    const c = comparacao('2026', null, 'anterior', hoje);
    expect(c?.atual).toEqual({ de: '2026-01-01', ate: '2026-10-23' });
    expect(c?.anterior).toEqual({ de: '2025-01-01', ate: '2025-10-23' });
    expect(c?.cortado).toBe(true);
    expect(c?.rotulo).toBe('2025 até 23/10');
  });
  it('mês x mês anterior, até o mesmo dia quando o mês é o atual', () => {
    expect(comparacao('2026', '10', 'anterior', hoje)?.anterior).toEqual({
      de: '2026-09-01',
      ate: '2026-09-23',
    });
    const jan = comparacao('2026', '01', 'anterior', hoje);
    expect(jan?.anterior).toEqual({ de: '2025-12-01', ate: '2025-12-31' });
    expect(jan?.rotulo).toBe('dez/2025');
    expect(comparacao('2026', '03', 'ano_anterior', hoje)?.anterior).toEqual({
      de: '2025-03-01',
      ate: '2025-03-31',
    });
  });
  it('trimestre e semestre', () => {
    const t = comparacao('2026', 'T3', 'anterior', hoje);
    expect(t?.anterior).toEqual({ de: '2026-04-01', ate: '2026-06-30' });
    expect(t?.rotulo).toBe('2º tri/2026');
    const s = comparacao('2026', 'S2', 'anterior', hoje);
    expect(s?.atual).toEqual({ de: '2026-07-01', ate: '2026-10-23' });
    // Os mesmos 114 dias já passados no semestre atual (o 1º tem 3 dias a menos que o 2º).
    expect(s?.anterior).toEqual({ de: '2026-01-01', ate: '2026-04-25' });
    expect(comparacao('2026', 'S1', 'ano_anterior', hoje)?.rotulo).toBe('1º sem/2025');
  });
  it('trimestre em andamento: o anterior cobre os mesmos dias, sem passar do seu fim', () => {
    // 1º tri até 30/03 (89 dias) contra os mesmos 89 dias do 4º tri/2025 (que tem 92).
    const t = comparacao('2026', 'T1', 'anterior', '2026-03-30');
    expect(t?.atual).toEqual({ de: '2026-01-01', ate: '2026-03-30' });
    expect(t?.anterior.de).toBe('2025-10-01');
    expect(t?.anterior.ate).toBe('2025-12-28');
    // Contra um trimestre mais curto, o anterior nunca passa do seu fim.
    const q = comparacao('2026', 'T2', 'anterior', '2026-06-29');
    expect(q?.anterior).toEqual({ de: '2026-01-01', ate: '2026-03-31' });
    // Dia a dia, os dois lados têm o mesmo número de dias quando o anterior comporta.
    const dias = (i: { de: string; ate: string }) => diasEntre(i.de, i.ate);
    for (let d = 1; d <= 28; d++) {
      const hojeX = `2026-05-${String(d).padStart(2, '0')}`;
      const c = comparacao('2026', 'T2', 'anterior', hojeX);
      if (c?.cortado) expect(dias(c.anterior)).toBe(dias(c.atual));
    }
  });
  it('sem ano, sem comparação ou período futuro: nada a comparar', () => {
    expect(comparacao(null, '03', 'anterior', hoje)).toBeNull();
    expect(comparacao('2026', null, null, hoje)).toBeNull();
    expect(comparacao('2026', '11', 'anterior', hoje)).toBeNull();
  });
  it('variação em % para valores e em pontos para taxas', () => {
    expect(variacao(115, 100, 'quantidade')).toBeCloseTo(0.15);
    expect(variacao(5, 0, 'quantidade')).toBeNull();
    expect(variacao(0.87, 0.88, 'taxa')).toBeCloseTo(-0.01);
  });
});

describe('indicadores', () => {
  it('faturado = recebido + a receber; novos = primeira sessão no período', () => {
    const ps = [
      paciente('1', [
        sessao('2025-12-10'),
        sessao('2026-03-02'),
        sessao('2026-03-09', { paga: false }),
        sessao('2026-03-16', { presenca: 'falta_justificada', paga: false }),
      ]),
      paciente('2', [sessao('2026-03-05', { valor_centavos: 20000 })]),
    ];
    const i = indicadores(ps, null, (d) => !!d && d.startsWith('2026-03'));
    expect(i.sessoes).toBe(4);
    expect(i.recebidoCentavos).toBe(35000);
    expect(i.aReceberCentavos).toBe(15000);
    expect(i.faturadoCentavos).toBe(50000);
    expect(i.faltas).toBe(1);
    expect(i.novos).toBe(1);
    expect(i.sessoesPorPaciente).toBe(2);
    expect(i.inadimplencia).toBeCloseTo(0.3);
  });
});

describe('previsão', () => {
  it('prevê os 12 meses seguintes, do mês de hoje em diante, com pior ≤ médio ≤ melhor', () => {
    const serie = [
      ['2026-01', 100],
      ['2026-02', 110],
      ['2026-03', 90],
      ['2026-04', 120],
      ['2026-05', 100],
      ['2026-06', 80],
      ['2026-07', 110],
      ['2026-08', 100],
      ['2026-09', 110],
      ['2026-10', 30],
    ].map(([chave, valor]) => ({ chave: chave as string, valor: valor as number }));
    const p = prever(serie, '2026-10-23');
    expect(p?.sazonal).toBe(false);
    const chaves = [...(p?.meses.keys() ?? [])];
    expect(chaves).toHaveLength(12);
    expect(chaves[0]).toBe('2026-10');
    expect(chaves.at(-1)).toBe('2027-09');
    // O mês corrente (incompleto, 30) fica fora: a previsão fica perto do patamar de ~100.
    const nov = p?.meses.get('2026-11');
    expect(nov?.medio).toBeGreaterThan(85);
    expect(nov?.medio).toBeLessThan(115);
    for (const c of p?.meses.values() ?? []) {
      expect(c.pior).toBeLessThan(c.medio);
      expect(c.melhor).toBeGreaterThan(c.medio);
    }
  });

  it('com 3 anos de dezembro fraco, dezembro sai mais fraco na previsão', () => {
    const serie: { chave: string; valor: number }[] = [];
    for (const a of ['2023', '2024', '2025'])
      for (let m = 1; m <= 12; m++)
        serie.push({
          chave: `${a}-${String(m).padStart(2, '0')}`,
          valor: (m === 12 ? 50 : 100) * (1 + 0.03 * Math.sin(m * 7)),
        });
    for (let m = 1; m <= 9; m++) serie.push({ chave: `2026-0${m}`, valor: 100 });
    const p = prever(serie, '2026-10-05');
    expect(p?.sazonal).toBe(true);
    expect(p?.modelo).toBe('sazonal');
    expect(p?.meses.get('2026-12')?.medio).toBeLessThan(
      (p?.meses.get('2026-11')?.medio ?? 0) * 0.7,
    );
    expect(explicarPrevisao(p as NonNullable<typeof p>)).toContain('peso de cada mês do ano');
  });

  it('taxas não passam de 100% e pouco histórico não prevê', () => {
    const serie = ['2026-06', '2026-07', '2026-08', '2026-09'].map((chave) => ({
      chave,
      valor: 0.98,
    }));
    const p = prever(serie, '2026-10-01', 1);
    expect(p?.meses.get('2026-11')?.melhor).toBeLessThanOrEqual(1);
    expect(prever(serie.slice(0, 2), '2026-10-01')).toBeNull();
  });

  it('mês corrente da receita = o já faturado + a previsão dos dias que faltam', () => {
    const c = mesCorrenteSomado({ pior: 300, medio: 310, melhor: 310 }, 100, '2026-10-21');
    expect(c.medio).toBeCloseTo(100 + 310 * (10 / 31));
  });

  it('histórico mensal vai do primeiro mês até hoje, com meses vazios', () => {
    const h = historicoMensal(
      [
        paciente('1', [
          sessao('2026-07-01'),
          sessao('2026-09-01', { paga: false }),
          sessao('2026-12-01'),
        ]),
      ],
      null,
      '2026-10-23',
    );
    expect(h.map((m) => m.chave)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10']);
    expect(h[2]?.faturadoCentavos).toBe(15000);
    expect(h[2]?.recebidoCentavos).toBe(0);
  });
});

describe('risco de abandono', () => {
  const hoje = '2026-10-23';
  it('ritmo é a mediana dos intervalos', () => {
    expect(ritmoDoPaciente(['2026-01-01', '2026-01-08', '2026-01-15', '2026-01-29'])).toBe(7);
    expect(ritmoDoPaciente(['2026-01-01', '2026-01-08'])).toBeNull();
  });

  it('semanal sumido há 18 dias: risco médio, com o motivo; com faltas antes, alto', () => {
    const p = paciente('1', semanal('2026-06-01', '2026-10-06'));
    const [r] = riscoDeAbandono([p], hoje);
    expect(r?.nivel).toBe('medio');
    expect(r?.sinais[0]).toBe('18 dias sem vir (costuma vir toda semana)');
    p.sessoes.push(
      sessao('2026-10-13', { presenca: 'falta' }),
      sessao('2026-10-20', { presenca: 'falta' }),
    );
    expect(riscoDeAbandono([p], hoje)[0]?.nivel).toBe('alto');
  });

  it('passou de 3x o ritmo (ou 60 dias): saiu', () => {
    const semanalSumido = paciente('1', semanal('2026-03-01', '2026-09-20'));
    expect(riscoDeAbandono([semanalSumido], hoje)[0]?.nivel).toBe('saiu');
    expect(dataDeSaida(semanalSumido, hoje)).toBe(semanalSumido.sessoes.at(-1)?.data);
    const mensal = paciente('2', semanal('2025-06-01', '2026-09-10', 30));
    expect(dataDeSaida(mensal, hoje)).toBeNull();
    const mensalSumido = paciente('3', semanal('2025-06-01', '2026-08-01', 30));
    expect(dataDeSaida(mensalSumido, hoje)).not.toBeNull();
  });

  it('em dia e sem faltas: sem risco; inativo não entra', () => {
    const emDia = paciente('1', semanal('2026-06-01', '2026-10-20'));
    expect(riscoDeAbandono([emDia], hoje)).toEqual([]);
    const inativo = paciente('2', semanal('2026-01-01', '2026-03-01'), { status: 'inativo' });
    expect(riscoDeAbandono([inativo], hoje)).toEqual([]);
    expect(dataDeSaida(inativo, hoje)).toBe(inativo.sessoes.at(-1)?.data);
  });

  it('faltas seguidas e dívida contam', () => {
    const p = paciente('1', [
      ...semanal('2026-07-01', '2026-10-07', 7, { paga: false }),
      sessao('2026-10-14', { presenca: 'falta', paga: false }),
      sessao('2026-10-21', { presenca: 'falta', paga: false }),
    ]);
    const [r] = riscoDeAbandono([p], hoje);
    expect(r?.sinais).toContain('2 faltas seguidas');
    expect(r?.sinais.some((s) => s.endsWith('em aberto'))).toBe(true);
  });

  it('entradas e saídas por mês', () => {
    const ps = [
      paciente('1', semanal('2026-03-02', '2026-05-25'), { status: 'alta' }),
      paciente('2', semanal('2026-05-04', '2026-10-19')),
    ];
    const f = fluxoMensal(ps, ['2026-03', '2026-05', '2026-06'], hoje);
    expect(f[0]).toMatchObject({ novos: 1, saidas: 0, ativosNoInicio: 0 });
    expect(f[1]).toMatchObject({ novos: 1, saidas: 1, ativosNoInicio: 1 });
    expect(f[2]).toMatchObject({ novos: 0, saidas: 0, ativosNoInicio: 1 });
  });

  it('quem entra e sai no mesmo mês não faz a taxa de saída passar de 100%', () => {
    // Três pacientes de uma sessão só, cada um num mês (inativos): entram e saem no mesmo mês.
    const ps = ['2026-07-10', '2026-09-10', '2026-10-01'].map((d, i) =>
      paciente(String(i), [sessao(d)], { status: 'inativo' }),
    );
    ps.push(paciente('9', semanal('2026-08-03', '2026-10-19')));
    const f = fluxoMensal(ps, ['2026-07', '2026-08', '2026-09', '2026-10'], hoje);
    const t = taxaDeSaida(f) ?? 0;
    expect(t).toBeGreaterThan(0);
    expect(t).toBeLessThanOrEqual(1);
    // 3 saídas sobre 4 novos + 2 ativos no começo dos meses (antes: 3 ÷ 2 = 150%).
    expect(t).toBeCloseTo(3 / 6);
    expect(taxaDeSaida([])).toBeNull();
  });
});

describe('aniversários, perfil, horários', () => {
  it('próximos 15 dias, virando o ano, ativos e inativos com nascimento (alta fica de fora)', () => {
    const ps = [
      paciente('1', [], { nascimento: '1990-12-30' }),
      paciente('2', [], { nascimento: '1985-01-05' }),
      paciente('3', [], { nascimento: '1985-02-05' }),
      paciente('4', [], { nascimento: '1985-12-25', status: 'inativo' }),
      paciente('5', [], { nascimento: '1985-12-26', status: 'alta' }),
    ];
    const a = aniversariosProximos(ps, '2026-12-24');
    expect(a.map((x) => [x.id, x.emDias, x.idade, x.inativo])).toEqual([
      ['4', 1, 41, true],
      ['1', 6, 36, false],
      ['2', 12, 42, false],
    ]);
  });

  it('faixa etária pela idade de hoje', () => {
    const ps = [
      paciente('1', [], { nascimento: '2000-10-24' }),
      paciente('2', [], { nascimento: '1960-01-01' }),
    ];
    const f = faixasEtarias(ps, new Set(['1', '2']), '2026-10-23');
    expect(f.find((x) => x.faixa === '18–25')?.pacientes).toBe(1);
    expect(f.find((x) => x.faixa === '60+')?.pacientes).toBe(1);
  });

  it('mapa de horários por dia da semana e hora', () => {
    const m = mapaDeHorarios([
      sessao('2026-10-19', { hora_inicio: '08:00' }),
      sessao('2026-10-26', { hora_inicio: '08:30', presenca: 'falta' }),
      sessao('2026-10-20', { hora_inicio: null }),
    ]);
    expect(m).toEqual([{ dia: 1, hora: 8, sessoes: 2, faltas: 1 }]);
  });

  it('concentração da receita nos maiores pacientes', () => {
    const ps = [
      paciente('1', [sessao('2026-01-01', { valor_centavos: 30000 })]),
      paciente('2', [sessao('2026-01-01', { valor_centavos: 10000 })]),
    ];
    const c = concentracao(ps, () => true, 1);
    expect(c.parte).toBeCloseTo(0.75);
    expect(c.maiores[0]?.id).toBe('1');
  });
});

describe('dividas', () => {
  it('separa o que está em aberto pela idade e lista quem deve, do maior para o menor', () => {
    const hoje = '2026-10-23';
    const r = dividas(
      [
        paciente('a', [
          sessao('2026-10-20', { paga: false }),
          sessao('2026-07-01', { paga: false }),
          sessao('2026-10-01'),
        ]),
        paciente('b', [
          sessao('2025-01-10', { paga: false, valor_centavos: 50000 }),
          sessao('2026-10-22', { paga: false, presenca: 'falta_justificada' }),
          sessao('2026-10-22', { paga: false, presenca: null }),
        ]),
        paciente('c', [sessao('2026-09-01')]),
      ],
      hoje,
    );
    expect(r.faixas.map((f) => [f.centavos, f.sessoes])).toEqual([
      [15000, 1],
      [0, 0],
      [0, 0],
      [15000, 1],
      [50000, 1],
      [0, 0],
    ]);
    expect(r.devedores.map((d) => [d.id, d.centavos, d.sessoes, d.desde])).toEqual([
      ['b', 50000, 1, '2025-01-10'],
      ['a', 30000, 2, '2026-07-01'],
    ]);
  });
});

describe('dividas: sessão sem data e sessão futura', () => {
  it('sessão sem data entra na faixa "sem data" e no devedor; a futura fica de fora', () => {
    const hoje = '2026-10-23';
    const r = dividas(
      [
        paciente('a', [sessao(null, { paga: false }), sessao('2026-10-20', { paga: false })]),
        paciente('b', [sessao(null, { paga: false, valor_centavos: 20000 })]),
        paciente('c', [sessao('2026-11-10', { paga: false })]),
      ],
      hoje,
    );
    expect(r.faixas.at(-1)).toEqual({ nome: 'sem data', centavos: 35000, sessoes: 2 });
    expect(r.devedores.map((d) => [d.id, d.centavos, d.desde])).toEqual([
      ['a', 30000, '2026-10-20'],
      ['b', 20000, ''],
    ]);
    // O total da tela bate com o "Devendo" do Painel (devedoresPainel).
    expect(r.devedores.reduce((t, d) => t + d.centavos, 0)).toBe(50000);
  });
});

describe('gráficos novos do financeiro', () => {
  it('soma o faturado do ano mês a mês', () => {
    const meses = [
      {
        chave: '2025-12',
        faturadoCentavos: 999,
        recebidoCentavos: 0,
        ticketMedioCentavos: null,
        presenca: null,
        sessoes: 1,
      },
      {
        chave: '2026-01',
        faturadoCentavos: 100,
        recebidoCentavos: 0,
        ticketMedioCentavos: null,
        presenca: null,
        sessoes: 1,
      },
      {
        chave: '2026-03',
        faturadoCentavos: 50,
        recebidoCentavos: 0,
        ticketMedioCentavos: null,
        presenca: null,
        sessoes: 1,
      },
    ];
    const a = acumuladoNoAno(meses, '2026');
    expect(a.slice(0, 4)).toEqual([100, 100, 150, 150]);
    expect(a[11]).toBe(150);
  });

  it('separa as faltas cobradas das que deixaram de entrar', () => {
    const f = faltasPorMes(
      [
        paciente('1', [
          sessao('2026-02-03', { presenca: 'falta', paga: false }),
          sessao('2026-02-10', {
            presenca: 'falta_justificada',
            paga: false,
            valor_centavos: 20000,
          }),
          sessao('2026-02-17'),
          sessao('2025-02-17', { presenca: 'falta' }),
        ]),
      ],
      '2026',
    );
    expect(f[1]).toEqual({ cobradasCentavos: 15000, naoCobradasCentavos: 20000, faltas: 2 });
    expect(f[0]?.faltas).toBe(0);
  });

  it('soma o faturado por dia da semana e por tipo de paciente', () => {
    const ps = [
      // 2026-10-26 é segunda; 2026-10-27, terça.
      paciente('1', [sessao('2026-10-26'), sessao('2026-10-27', { paga: false })]),
      paciente('2', [sessao('2026-10-26', { presenca: 'falta_justificada', paga: false })], {
        tipo: 'convenio',
      }),
      paciente('3', [sessao('2026-10-26', { tipo: 'plataforma' })], { tipo: 'convenio' }),
    ];
    const d = faturadoPorDiaDaSemana(ps, () => true);
    expect(d[1]).toEqual({ dia: 1, centavos: 30000, sessoes: 2 });
    expect(d[2]).toEqual({ dia: 2, centavos: 15000, sessoes: 1 });
    expect(faturadoPorTipo(ps, () => true)).toEqual([
      { tipo: 'particular', centavos: 30000, sessoes: 2 },
      { tipo: 'plataforma', centavos: 15000, sessoes: 1 },
    ]);
  });
});
