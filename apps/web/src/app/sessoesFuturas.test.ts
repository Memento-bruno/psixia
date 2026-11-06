// Sessão marcada para depois de hoje: uma regra só para todas as contas (app/analises.ts,
// `jaAconteceu`). Os testes usam dados no tamanho do consultório real (750 pacientes) e conferem
// que a soma dos meses dá o Total e que o Painel, o Financeiro e a ficha contam o mesmo.
import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  ateHoje,
  dividas,
  faturadoPorTipo,
  historicoMensal,
  indicadores,
  recebidoAdiantado,
} from './analises';
import { type ConvenioCusto, custoAquisicao, custoPorMes } from './custoAquisicao';
import { devedoresPainel, numerosPainel, seriePainel } from './painel';

const HOJE = '2026-11-06';

/** Gerador pseudoaleatório fixo: o teste dá sempre o mesmo resultado. */
function sorteio(semente: number) {
  let s = semente;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** 750 pacientes inventados, 3 anos de sessões semanais ou quinzenais, algumas marcadas para depois de hoje. */
function volume(): PacienteLista[] {
  const r = sorteio(42);
  const inicio = Date.UTC(2024, 0, 1);
  const fim = Date.UTC(2027, 2, 31);
  const lista: PacienteLista[] = [];
  let n = 0;
  for (let i = 0; i < 750; i++) {
    const passo = (r() < 0.6 ? 7 : 14) * 86_400_000;
    let t = inicio + Math.floor(r() * 900) * 86_400_000;
    const ate = t + Math.floor(5 + r() * 60) * passo;
    const sessoes: SessaoResumo[] = [];
    for (; t <= Math.min(ate, fim); t += passo) {
      const data = iso(t);
      const futura = data > HOJE;
      sessoes.push({
        id: `s${n++}`,
        data,
        hora_inicio: '10:00',
        // Sessão futura: sem presença; algumas pagas adiantado.
        presenca: futura
          ? null
          : r() < 0.9
            ? 'presente'
            : r() < 0.5
              ? 'falta'
              : 'falta_justificada',
        paga: futura ? r() < 0.1 : r() < 0.85,
        valor_centavos: 15000 + Math.floor(r() * 4) * 1000,
      });
    }
    lista.push({
      id: `p${i}`,
      codigo: `P${i}`,
      nome: `Paciente ${i}`,
      cpf: null,
      status: 'ativo',
      tipo: null,
      convenio_id: null,
      nascimento: null,
      alertas: [],
      sessoes,
    });
  }
  return lista;
}

const um = (ps: PacienteLista[], i: number) => ps[i] as PacienteLista;

describe('sessões futuras: uma regra só', () => {
  const ps = volume();
  const futuras = ps.flatMap((p) => p.sessoes).filter((s) => (s.data ?? '') > HOJE);

  it('os dados têm sessões futuras, algumas pagas adiantado', () => {
    expect(ps.length).toBe(750);
    expect(futuras.length).toBeGreaterThan(100);
    expect(futuras.some((s) => s.paga)).toBe(true);
  });

  it('a soma dos meses é o Total do ano (sessões, faturado, recebido), em cada ano', () => {
    const meses = historicoMensal(ps, null, HOJE);
    for (const ano of ['2024', '2025', '2026']) {
      const total = indicadores(ps, null, (d) => !!d?.startsWith(ano), HOJE);
      const doAno = meses.filter((m) => m.chave.startsWith(ano));
      const soma = (f: (m: (typeof doAno)[number]) => number) =>
        doAno.reduce((t, m) => t + f(m), 0);
      expect(soma((m) => m.sessoes)).toBe(total.sessoes);
      expect(soma((m) => m.faturadoCentavos)).toBe(total.faturadoCentavos);
      expect(soma((m) => m.recebidoCentavos)).toBe(total.recebidoCentavos);
    }
  });

  it('o Total geral ignora as futuras e o pago adiantado aparece à parte', () => {
    const tudo = indicadores(ps, null, () => true, HOJE);
    const passadas = ps.flatMap((p) => ateHoje(p.sessoes, HOJE));
    expect(tudo.sessoes).toBe(passadas.length);
    const adiantadas = futuras.filter((s) => s.paga);
    expect(tudo.sessoesAdiantadas).toBe(adiantadas.length);
    expect(tudo.adiantadoCentavos).toBe(
      adiantadas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0),
    );
    const todas = ps.flatMap((p) => p.sessoes);
    expect(recebidoAdiantado(todas, HOJE).centavos).toBe(tudo.adiantadoCentavos);
    const semFuturas = indicadores(
      ps.map((p) => ({ ...p, sessoes: ateHoje(p.sessoes, HOJE) })),
      null,
      () => true,
      HOJE,
    );
    expect(tudo.recebidoCentavos).toBe(semFuturas.recebidoCentavos);
    expect(tudo.faturadoCentavos).toBe(semFuturas.faturadoCentavos);
  });

  it('o Painel (cards e gráfico) e o mês de hoje batem com o Financeiro', () => {
    const f = { ano: '2026', mes: null, pacienteId: null };
    const n = numerosPainel(ps, f, HOJE);
    const i = indicadores(ps, null, (d) => !!d?.startsWith('2026'), HOJE);
    expect(n.sessoes).toBe(i.sessoes);
    expect(n.recebidoCentavos).toBe(i.recebidoCentavos);
    expect(n.atendidos).toBe(i.atendidos);
    const serie = seriePainel(ps, f, HOJE);
    expect(serie.reduce((t, p) => t + p.sessoes, 0)).toBe(i.sessoes);
    expect(serie.reduce((t, p) => t + p.recebidoCentavos, 0)).toBe(i.recebidoCentavos);
    const mesHoje = historicoMensal(ps, null, HOJE).at(-1);
    expect(mesHoje?.sessoes).toBe(
      indicadores(ps, null, (d) => !!d?.startsWith('2026-11'), HOJE).sessoes,
    );
  });

  it('paciente só com sessão marcada não é atendido nem novo', () => {
    const novo: PacienteLista = {
      ...um(ps, 0),
      id: 'novo',
      sessoes: [
        {
          id: 'x',
          data: '2026-11-20',
          hora_inicio: '09:00',
          presenca: null,
          paga: null,
          valor_centavos: 15000,
        },
      ],
    };
    const i = indicadores([novo], null, (d) => !!d?.startsWith('2026-11'), HOJE);
    expect(i.atendidos).toBe(0);
    expect(i.novos).toBe(0);
    expect(i.sessoes).toBe(0);
  });

  it('a ficha e o Painel contam igual para o mesmo paciente (adiantado fora do recebido)', () => {
    const p = ps.find((x) => x.sessoes.some((s) => (s.data ?? '') > HOJE && s.paga));
    expect(p).toBeDefined();
    const f = { ano: '2026', mes: null, pacienteId: p?.id ?? null };
    const painel = numerosPainel(ps, f, HOJE);
    const ficha = indicadores([p as PacienteLista], null, (d) => !!d?.startsWith('2026'), HOJE);
    expect(painel.recebidoCentavos).toBe(ficha.recebidoCentavos);
    expect(ficha.adiantadoCentavos).toBeGreaterThan(0);
  });

  it('custo: o desconto de sessão futura não entra, e novos/faturado por tipo também não', () => {
    const conv: ConvenioCusto = {
      id: 'c1',
      nome: 'Convênio',
      tipo: 'convenio',
      mensalidade_centavos: null,
      desconto_percentual: 20,
      inicio: '2024-01-01',
      fim: null,
    };
    const p: PacienteLista = {
      ...um(ps, 0),
      id: 'conv',
      tipo: 'convenio',
      convenio_id: 'c1',
      sessoes: [
        {
          id: 'f',
          data: '2026-11-20',
          hora_inicio: null,
          presenca: null,
          paga: true,
          valor_centavos: 30000,
          tipo: 'convenio',
          convenio_id: 'c1',
        },
      ],
    };
    expect(custoPorMes([p], [conv], HOJE).get('2026-11')?.descontosCentavos ?? 0).toBe(0);
    const c = custoAquisicao([p], [conv], (d) => !!d?.startsWith('2026'), HOJE);
    expect(c.custoCentavos).toBe(0);
    expect(c.porConvenio[0]?.novos).toBe(0);
    expect(faturadoPorTipo([p], () => true, HOJE)).toEqual([]);
  });

  it('dívida: sem data entra, futura não; o total do Financeiro é o "Devendo" do Painel', () => {
    const sem: PacienteLista = {
      ...um(ps, 1),
      id: 'sem',
      sessoes: [
        {
          id: 'sd',
          data: null,
          hora_inicio: null,
          presenca: 'presente',
          paga: false,
          valor_centavos: 12000,
        },
      ],
    };
    const todos = [...ps, sem];
    const fin = dividas(todos, HOJE).devedores.reduce((t, d) => t + d.centavos, 0);
    const painel = devedoresPainel(todos, { ano: null, mes: null, pacienteId: null }, HOJE).reduce(
      (t, d) => t + d.centavos,
      0,
    );
    expect(fin).toBe(painel);
    expect(dividas(todos, HOJE).devedores.find((d) => d.id === 'sem')?.centavos).toBe(12000);
  });
});
