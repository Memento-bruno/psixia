import { describe, expect, it } from 'vitest';
import { iniciais, planejar, somarMinutos, tituloDoEvento } from './calendario';

const d = (sessaoId: string, inicio = '2026-10-23T14:00', titulo = 'Sessão') => ({
  sessaoId,
  inicio,
  fim: somarMinutos(inicio, 50),
  titulo,
});

describe('agenda de fora', () => {
  it('cria o que falta, atualiza o que mudou, apaga o que sumiu e as cópias repetidas', () => {
    const p = planejar(
      [d('a'), d('b', '2026-10-24T09:00'), d('c')],
      [
        { id: 'e1', ...d('a') },
        { id: 'e2', ...d('b', '2026-10-24T10:00') },
        { id: 'e3', ...d('b', '2026-10-24T10:00') },
        { id: 'e4', ...d('x') },
        {
          id: 'e5',
          sessaoId: null,
          inicio: '2026-10-23T08:00',
          fim: '2026-10-23T09:00',
          titulo: 'Almoço',
        },
      ],
    );
    expect(p.criar.map((e) => e.sessaoId)).toEqual(['c']);
    expect(p.atualizar).toEqual([{ id: 'e2', evento: d('b', '2026-10-24T09:00') }]);
    expect(p.apagar.sort()).toEqual(['e3', 'e4']);
  });

  it('nada a fazer quando já está igual', () => {
    const p = planejar([d('a')], [{ id: 'e1', ...d('a') }]);
    expect(p).toEqual({ criar: [], atualizar: [], apagar: [] });
  });

  it('a sessão perto da meia-noite acaba no dia seguinte', () => {
    expect(somarMinutos('2026-12-31T23:30', 50)).toBe('2027-01-01T00:20');
  });

  it('o título nunca leva o nome inteiro', () => {
    expect(iniciais('Ana Beatriz da Silva Lopes')).toBe('A. B. S. L.');
    expect(tituloDoEvento('Ana Beatriz Lopes', 'iniciais')).toBe('Sessão · A. B. L.');
    expect(tituloDoEvento('Ana Beatriz Lopes', 'sessao')).toBe('Sessão');
  });
});
