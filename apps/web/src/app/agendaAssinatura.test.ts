import { describe, expect, it } from 'vitest';
import type { AgendaExterna } from '../banco/agendaExterna';
import { assinaturaDaAgenda, CONFERIR_MS, precisaRodar } from './agendaAssinatura';

const config: AgendaExterna = {
  provedor: 'google',
  calendarioId: 'abc',
  titulo: 'iniciais',
  sessoes: true,
  compromissos: true,
};
const sessao = {
  sessaoId: 's1',
  inicio: '2026-11-03T14:00',
  fim: '2026-11-03T14:50',
  titulo: 'A.B.',
};

describe('assinatura da agenda', () => {
  it('muda quando uma sessão muda de horário, a agenda muda ou o dia vira', () => {
    const base = assinaturaDaAgenda(config, ['2026-11-01', [sessao]]);
    expect(assinaturaDaAgenda(config, ['2026-11-01', [sessao]])).toBe(base);
    expect(
      assinaturaDaAgenda(config, ['2026-11-01', [{ ...sessao, inicio: '2026-11-03T15:00' }]]),
    ).not.toBe(base);
    expect(
      assinaturaDaAgenda({ ...config, calendarioId: 'outro' }, ['2026-11-01', [sessao]]),
    ).not.toBe(base);
    expect(assinaturaDaAgenda(config, ['2026-11-02', [sessao]])).not.toBe(base);
  });

  it('não leva o nome do paciente para o aparelho', () => {
    const a = assinaturaDaAgenda(config, ['2026-11-01', [{ ...sessao, titulo: 'Maria Silva' }]]);
    expect(a).not.toMatch(/Maria|Silva/);
  });
});

describe('precisa falar com a conta', () => {
  const agora = 1_000_000_000;
  const ultima = { assinatura: 'x', quando: agora - 60_000 };
  it('o botão sempre fala', () => expect(precisaRodar('agora', ultima, 'x', agora)).toBe(true));
  it('sem mudança, a sincronização automática não fala', () =>
    expect(precisaRodar('seMudou', ultima, 'x', agora)).toBe(false));
  it('com mudança, fala', () => expect(precisaRodar('seMudou', ultima, 'y', agora)).toBe(true));
  it('nunca deu certo neste aparelho: fala', () =>
    expect(precisaRodar('seMudou', null, 'x', agora)).toBe(true));
  it('abrir a Agenda confere só se a última conversa foi há mais de 10 minutos', () => {
    expect(precisaRodar('conferir', ultima, 'x', agora)).toBe(false);
    expect(
      precisaRodar('conferir', { assinatura: 'x', quando: agora - CONFERIR_MS }, 'x', agora),
    ).toBe(true);
  });
});
