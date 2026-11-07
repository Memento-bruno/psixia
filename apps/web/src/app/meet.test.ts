// Pessoas e links INVENTADOS.
import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  inicioDaSessao,
  naJanela,
  onlineDeHoje,
  proximaOnline,
  proximoLimiar,
  quandoTexto,
} from './meet';

const sessao = (o: Partial<SessaoResumo>): SessaoResumo => ({
  id: 's',
  data: '2026-11-10',
  hora_inicio: '14:00',
  presenca: null,
  paga: null,
  valor_centavos: null,
  online: true,
  link_reuniao: 'https://meet.google.com/abc-defg-hij',
  ...o,
});
const paciente = (
  id: string,
  sessoes: SessaoResumo[],
): Pick<PacienteLista, 'id' | 'nome' | 'sessoes'> => ({
  id,
  nome: `Paciente Inventado ${id}`,
  sessoes,
});
const as = (hhmm: string, dia = '2026-11-10') => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const [a, me, d] = dia.split('-').map(Number) as [number, number, number];
  return new Date(a, me - 1, d, h, m);
};

describe('Entrar no Meet', () => {
  it('a hora da sessão vira data local; sem hora não entra', () => {
    expect(inicioDaSessao({ data: '2026-11-10', hora_inicio: '09:30' })).toEqual(as('09:30'));
    expect(inicioDaSessao({ data: '2026-11-10', hora_inicio: null })).toBeNull();
    expect(inicioDaSessao({ data: null, hora_inicio: '09:30' })).toBeNull();
  });

  it('só as online de hoje que não acabaram, sem falta, com link só https', () => {
    const lista = onlineDeHoje(
      [
        paciente('a', [
          sessao({ id: 'manha', hora_inicio: '08:00' }),
          sessao({ id: 'tarde', hora_inicio: '14:00', link_reuniao: 'http://inseguro.exemplo' }),
          sessao({ id: 'presencial', hora_inicio: '15:00', online: false }),
          sessao({ id: 'faltou', hora_inicio: '16:00', presenca: 'falta' }),
          sessao({ id: 'amanha', data: '2026-11-11' }),
        ]),
        paciente('b', [sessao({ id: 'cedo', hora_inicio: '11:00', duracao_min: 30 })]),
      ],
      as('10:00'),
    );
    expect(lista.map((s) => s.sessao.id)).toEqual(['cedo', 'tarde']);
    expect(lista[1]?.link).toBeNull();
    expect(lista[0]?.fim).toEqual(as('11:30'));
  });

  it('o botão aparece 15 minutos antes e some no fim', () => {
    const [s] = onlineDeHoje([paciente('a', [sessao({})])], as('13:00'));
    if (!s) throw new Error('sem sessão');
    expect(naJanela(s, as('13:44'))).toBe(false);
    expect(naJanela(s, as('13:45'))).toBe(true);
    expect(naJanela(s, as('14:49'))).toBe(true);
    expect(naJanela(s, as('14:50'))).toBe(false);
  });

  it('o cartão mostra a que está na janela, senão a próxima', () => {
    const lista = onlineDeHoje(
      [
        paciente('a', [
          sessao({ id: 'x', hora_inicio: '14:00' }),
          sessao({ id: 'y', hora_inicio: '16:00' }),
        ]),
      ],
      as('13:00'),
    );
    expect(proximaOnline(lista, as('13:00'))?.sessao.id).toBe('x');
    expect(proximaOnline(lista, as('14:30'))?.sessao.id).toBe('x');
    expect(proximaOnline([], as('14:30'))).toBeNull();
  });

  it('o timer espera só até o próximo limiar (ou a meia-noite)', () => {
    const lista = onlineDeHoje([paciente('a', [sessao({})])], as('13:00'));
    expect(proximoLimiar(lista, as('13:00'))).toBe(45 * 60_000);
    expect(proximoLimiar(lista, as('14:00'))).toBe(50 * 60_000);
    expect(proximoLimiar([], as('23:00'))).toBe(60 * 60_000);
  });

  it('o texto da hora', () => {
    const [s] = onlineDeHoje([paciente('a', [sessao({})])], as('13:00'));
    if (!s) throw new Error('sem sessão');
    expect(quandoTexto(s, as('13:00'))).toBe('Hoje às 14:00');
    expect(quandoTexto(s, as('13:50'))).toBe('Começa em 10 min, às 14:00');
    expect(quandoTexto(s, as('14:10'))).toBe('Agora, até 14:50');
  });
});
