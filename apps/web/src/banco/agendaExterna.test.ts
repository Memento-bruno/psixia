import { aplicarMigracoes } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { obterAgendaExterna, salvarAgendaExterna } from './agendaExterna';

describe('agenda de fora', () => {
  it('liga, guarda a agenda criada, muda o título e desliga', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    expect(obterAgendaExterna(b)).toBeNull();
    salvarAgendaExterna(b, {
      provedor: 'google',
      calendarioId: null,
      titulo: 'iniciais',
      compromissos: true,
    });
    expect(obterAgendaExterna(b)).toEqual({
      provedor: 'google',
      calendarioId: null,
      titulo: 'iniciais',
      compromissos: true,
    });
    salvarAgendaExterna(b, {
      provedor: 'google',
      calendarioId: 'abc@group',
      titulo: 'sessao',
      compromissos: false,
    });
    expect(obterAgendaExterna(b)?.calendarioId).toBe('abc@group');
    expect(obterAgendaExterna(b)?.compromissos).toBe(false);
    salvarAgendaExterna(b, null);
    expect(obterAgendaExterna(b)).toBeNull();
    salvarAgendaExterna(b, {
      provedor: 'microsoft',
      calendarioId: 'x',
      titulo: 'iniciais',
      compromissos: true,
    });
    expect(obterAgendaExterna(b)?.provedor).toBe('microsoft');
  });
});
