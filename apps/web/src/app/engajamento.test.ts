import { describe, expect, it } from 'vitest';
import type { SessaoResumo } from '../banco/consultas';
import { costumaVir, engajamento } from './engajamento';

let n = 0;
const s = (data: string, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: String(++n),
  data,
  hora_inicio: '14:00',
  presenca: 'presente',
  paga: true,
  valor_centavos: 15000,
  ...extra,
});

// Sextas-feiras seguidas a partir de 04/09/2026.
const sextas = (k: number) =>
  Array.from({ length: k }, (_, i) => {
    const d = new Date(Date.UTC(2026, 8, 4 + 7 * i));
    return d.toISOString().slice(0, 10);
  });

describe('engajamento', () => {
  it('conta presença, sequência, faltas recentes e pagamentos', () => {
    const datas = sextas(8);
    const sessoes = datas.map((d, i) =>
      s(d, {
        presenca: i === 4 ? 'falta' : 'presente',
        paga: i === 7 ? false : true,
      }),
    );
    const e = engajamento(sessoes, '2026-10-24');
    expect(e.total).toBe(8);
    expect(e.presenca).toBeCloseTo(7 / 8);
    expect(e.frequencia).toBe('semanal');
    expect(e.maiorSequencia).toBe(4);
    expect(e.faltasRecentes).toBe(1);
    // A falta é cobrada por padrão: 8 cobradas, 7 recebidas (só a última em aberto).
    expect(e.pagamentosEmDia).toBeCloseTo(7 / 8);
    expect(e.ultimas).toHaveLength(8);
    expect(e.ultimas[4]).toBe('falta');
  });

  it('ignora sessões futuras e sem data', () => {
    const e = engajamento(
      [s('2026-11-01'), s('2026-10-01'), { ...s('x'), data: null }],
      '2026-10-24',
    );
    expect(e.total).toBe(1);
    expect(e.frequencia).toBeNull();
  });

  it('justificada não é cobrada e quebra a sequência', () => {
    const datas = sextas(4);
    const e = engajamento(
      datas.map((d, i) =>
        s(d, { presenca: i === 1 ? 'falta_justificada' : 'presente', paga: i !== 1 }),
      ),
      '2026-10-24',
    );
    expect(e.maiorSequencia).toBe(2);
    expect(e.pagamentosEmDia).toBe(1);
  });
});

describe('costuma vir', () => {
  it('dia e hora da maioria das últimas sessões', () => {
    expect(
      costumaVir(
        sextas(6).map((d) => s(d)),
        '2026-10-24',
      ),
    ).toBe('sextas 14:00');
  });

  it('só o dia quando a hora varia', () => {
    const sessoes = sextas(4).map((d, i) => s(d, { hora_inicio: `1${i}:00` }));
    expect(costumaVir(sessoes, '2026-10-24')).toBe('sextas');
  });

  it('nada quando não há dia que se repita', () => {
    const sessoes = ['2026-10-05', '2026-10-07', '2026-10-09'].map((d) => s(d));
    expect(costumaVir(sessoes, '2026-10-24')).toBeNull();
  });
});
