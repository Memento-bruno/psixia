import { describe, expect, it } from 'vitest';
import type { PacienteLista } from '../banco/consultas';
import { eventosDesejados } from './calendario';

const paciente = (sessoes: PacienteLista['sessoes']): PacienteLista => ({
  id: 'p',
  codigo: 'P1',
  nome: 'Ana Beatriz Lopes',
  cpf: null,
  status: 'ativo',
  nascimento: null,
  alertas: [],
  sessoes,
});
const s = (id: string, data: string, hora: string | null, duracao_min?: number) => ({
  id,
  data,
  hora_inicio: hora,
  ...(duracao_min ? { duracao_min } : {}),
  presenca: null,
  paga: null,
  valor_centavos: 15000,
});

describe('eventos da agenda de fora', () => {
  it('só sessões com horário, do último mês a seis meses à frente', () => {
    const e = eventosDesejados(
      [
        paciente([
          s('ok', '2026-10-23', '14:00'),
          s('longa', '2026-10-24', '09:00', 90),
          s('sem-hora', '2026-10-23', null),
          s('antiga', '2026-09-01', '10:00'),
          s('longe', '2027-06-01', '10:00'),
        ]),
      ],
      { titulo: 'iniciais' },
      '2026-10-23',
    );
    expect(e).toEqual([
      {
        sessaoId: 'ok',
        inicio: '2026-10-23T14:00',
        fim: '2026-10-23T14:50',
        titulo: 'Sessão · A. B. L.',
      },
      {
        sessaoId: 'longa',
        inicio: '2026-10-24T09:00',
        fim: '2026-10-24T10:30',
        titulo: 'Sessão · A. B. L.',
      },
    ]);
  });
});
