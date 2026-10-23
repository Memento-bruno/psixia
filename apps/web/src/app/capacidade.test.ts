import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { Mes } from './analises';
import { somarDias } from './analises';
import {
  agendaDoConsultorio,
  carteiraAtual,
  diasDeAtendimento,
  feriados,
  nomeDosDias,
  pascoa,
  preverReceita,
} from './capacidade';

describe('feriados', () => {
  it('Páscoa e os feriados que dependem dela', () => {
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2025)).toBe('2025-04-20');
    const f = feriados(2026);
    expect(f.get('2026-04-03')).toBe('Sexta-feira Santa');
    expect(f.get('2026-02-16')).toBe('Carnaval');
    expect(f.get('2026-02-17')).toBe('Carnaval');
    expect(f.get('2026-06-04')).toBe('Corpus Christi');
    expect(f.get('2026-11-20')).toBe('Consciência Negra');
    expect(feriados(2023).has('2023-11-20')).toBe(false);
  });

  it('dias de atendimento tiram fins de semana e feriados', () => {
    const semana = new Set([1, 2, 3, 4, 5]);
    // Novembro de 2026: 21 dias úteis, menos Finados (seg 2), Consciência Negra (sex 20); 15 cai no domingo.
    expect(diasDeAtendimento('2026-11', semana)).toHaveLength(19);
    expect(diasDeAtendimento('2026-11', semana, '2026-11-20')).toHaveLength(6);
    expect(nomeDosDias(semana)).toBe('seg a sex');
    expect(nomeDosDias(new Set([1, 3, 5]))).toBe('seg, qua e sex');
  });
});

const sessao = (data: string, valor = 20_000): SessaoResumo => ({
  id: data + Math.random(),
  data,
  hora_inicio: '10:00',
  presenca: 'presente',
  paga: true,
  valor_centavos: valor,
});

describe('agenda e previsão da receita', () => {
  // Um ano de atendimento de segunda a quinta, 4 sessões por dia (num dia por semana, 6).
  const hoje = '2026-10-23';
  const sessoes: SessaoResumo[] = [];
  for (let d = '2025-10-01'; d < hoje; d = somarDias(d, 1)) {
    const dia = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (dia < 1 || dia > 4) continue;
    for (let i = 0; i < (dia === 2 ? 6 : 4); i++) sessoes.push(sessao(d));
  }
  const pacientes = [{ id: 'p', sessoes } as unknown as PacienteLista];

  it('lê os dias de atendimento e o dia cheio do último ano', () => {
    const a = agendaDoConsultorio(pacientes, hoje);
    expect([...(a?.dias ?? [])].sort()).toEqual([1, 2, 3, 4]);
    expect(a?.sessoesPorDia).toBe(6);
    expect(a?.faturadoPorDia).toBe(120_000);
  });

  it('nenhum cenário passa da agenda cheia e os meses seguem os dias de atendimento', () => {
    const agenda = agendaDoConsultorio(pacientes, hoje);
    // Histórico que cresce 30% por mês: sem teto, o melhor cenário explodiria.
    const historico: Mes[] = [];
    let v = 100_000;
    for (let m = 1; m <= 10; m++) {
      historico.push({
        chave: `2026-${String(m).padStart(2, '0')}`,
        faturadoCentavos: Math.round(v),
        recebidoCentavos: Math.round(v),
        ticketMedioCentavos: 20_000,
        presenca: 1,
        sessoes: 0,
      });
      v *= 1.3;
    }
    const p = preverReceita(historico, agenda, hoje);
    expect(p).not.toBeNull();
    for (const [k, c] of p?.meses ?? []) {
      const dias = diasDeAtendimento(k, agenda?.dias ?? new Set()).length;
      expect(c.melhor).toBeLessThanOrEqual(120_000 * dias + 1);
      expect(c.pior).toBeLessThanOrEqual(c.medio);
      expect(c.medio).toBeLessThanOrEqual(c.melhor);
    }
    // Dezembro tem o Natal numa sexta (fora da agenda): só os dias de seg a qui contam.
    expect(p?.teto?.get('2026-12')).toBe(
      120_000 * diasDeAtendimento('2026-12', new Set([1, 2, 3, 4])).length,
    );
    expect(p?.faltaNoMes).toBeGreaterThan(0);
    expect(p?.faltaNoMes).toBeLessThan(1);
  });

  it('sem agenda (pouco histórico), prevê por dia útil de seg a sex, sem teto', () => {
    expect(agendaDoConsultorio([], hoje)).toBeNull();
    const historico: Mes[] = ['2026-07', '2026-08', '2026-09'].map((chave) => ({
      chave,
      faturadoCentavos: 400_000,
      recebidoCentavos: 400_000,
      ticketMedioCentavos: 20_000,
      presenca: 1,
      sessoes: 20,
    }));
    const p = preverReceita(historico, null, hoje);
    expect(p?.teto).toBeNull();
    // Mais dias úteis, mais receita: dezembro (22 úteis, menos o Natal) contra novembro (19).
    const nov = p?.meses.get('2026-11')?.medio ?? 0;
    const dez = p?.meses.get('2026-12')?.medio ?? 0;
    expect(dez).toBeGreaterThan(nov);
  });

  it('o pior cenário vem da carteira de hoje e nunca é zero, mesmo com meses parados', () => {
    // Histórico com férias (meses zerados): pela oscilação, o pior cairia a zero.
    const historico: Mes[] = [];
    for (let m = 1; m <= 9; m++)
      historico.push({
        chave: `2026-${String(m).padStart(2, '0')}`,
        faturadoCentavos: m % 3 === 1 ? 0 : 400_000,
        recebidoCentavos: 0,
        ticketMedioCentavos: 20_000,
        presenca: 1,
        sessoes: 0,
      });
    const agenda = agendaDoConsultorio(pacientes, hoje);
    const carteira = carteiraAtual(
      [{ id: 'p', status: 'ativo', sessoes } as unknown as PacienteLista],
      agenda,
      hoje,
    );
    expect(carteira?.pacientes).toBe(1);
    expect(carteira?.porDia).toBeGreaterThan(0);
    const p = preverReceita(historico, agenda, hoje, carteira);
    expect(p?.carteira).toBe(carteira);
    const meses = [...(p?.meses.values() ?? [])];
    for (const c of meses) {
      expect(c.pior).toBeGreaterThan(0);
      expect(c.pior).toBeLessThanOrEqual(c.medio);
    }
    // A carteira encolhe mês a mês (saem pacientes e não entra ninguém), por dia de atendimento.
    const porDia = (k: string) =>
      (p?.meses.get(k)?.pior ?? 0) / diasDeAtendimento(k, agenda?.dias ?? new Set()).length;
    expect(porDia('2026-12')).toBeLessThanOrEqual(porDia('2026-11'));
  });

  it('sem paciente em atendimento não há carteira', () => {
    expect(carteiraAtual([], null, hoje)).toBeNull();
    const parado = { id: 'q', status: 'ativo', sessoes: [sessao('2026-01-05')] };
    expect(carteiraAtual([parado as unknown as PacienteLista], null, hoje)).toBeNull();
  });
});
