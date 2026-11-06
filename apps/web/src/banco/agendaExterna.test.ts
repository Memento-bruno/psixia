import { aplicarMigracoes, uuidv7 } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import {
  type AgendaExterna,
  desligarAgendaExterna,
  obterAgendaExterna,
  obterAgendasExternas,
  salvarAgendaExterna,
} from './agendaExterna';

const google: AgendaExterna = {
  provedor: 'google',
  calendarioId: null,
  titulo: 'iniciais',
  sessoes: true,
  compromissos: true,
};
const outlook: AgendaExterna = { ...google, provedor: 'microsoft', calendarioId: 'x' };

function banco() {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

describe('agendas de fora', () => {
  it('liga o Google e o Outlook ao mesmo tempo, muda cada uma e desliga uma só', () => {
    const b = banco();
    expect(obterAgendasExternas(b)).toEqual([]);
    salvarAgendaExterna(b, google);
    salvarAgendaExterna(b, outlook);
    expect(obterAgendasExternas(b).map((a) => a.provedor)).toEqual(['google', 'microsoft']);
    salvarAgendaExterna(b, { ...google, calendarioId: 'abc@group', compromissos: false });
    expect(obterAgendaExterna(b, 'google')?.calendarioId).toBe('abc@group');
    expect(obterAgendaExterna(b, 'google')?.compromissos).toBe(false);
    expect(obterAgendaExterna(b, 'microsoft')?.calendarioId).toBe('x');
    desligarAgendaExterna(b, 'google');
    expect(obterAgendasExternas(b).map((a) => a.provedor)).toEqual(['microsoft']);
  });

  it('lê a agenda de antes de 28/10 (uma só) e passa para a chave nova ao salvar', () => {
    const b = banco();
    const agora = new Date().toISOString();
    b.run(
      'INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)',
      [
        uuidv7(),
        agora,
        agora,
        'agenda.externa',
        JSON.stringify({
          provedor: 'google',
          calendarioId: 'c1',
          titulo: 'sessao',
          compromissos: true,
          renovacao: 'r0',
        }),
      ],
    );
    expect(obterAgendasExternas(b)).toEqual([
      {
        provedor: 'google',
        calendarioId: 'c1',
        titulo: 'sessao',
        sessoes: true,
        compromissos: true,
        renovacao: 'r0',
      },
    ]);
    salvarAgendaExterna(b, { ...google, calendarioId: 'c1' });
    expect(obterAgendaExterna(b, 'google')?.renovacao).toBe('r0');
    salvarAgendaExterna(b, outlook);
    expect(obterAgendasExternas(b)).toHaveLength(2);
  });

  it('guarda a renovação de cada conta: mantém ao salvar sem ela e apaga com null', () => {
    const b = banco();
    salvarAgendaExterna(b, { ...google, renovacao: 'r1' });
    salvarAgendaExterna(b, { ...outlook, renovacao: 'm1' });
    salvarAgendaExterna(b, { ...google, titulo: 'sessao' });
    expect(obterAgendaExterna(b, 'google')?.renovacao).toBe('r1');
    expect(obterAgendaExterna(b, 'microsoft')?.renovacao).toBe('m1');
    salvarAgendaExterna(b, { ...google, renovacao: null });
    expect(obterAgendaExterna(b, 'google')?.renovacao).toBeUndefined();
  });

  it('mantém as iniciais de quem escolheu; sem título gravado, só "Sessão" (06/11)', () => {
    const b = banco();
    salvarAgendaExterna(b, google);
    expect(obterAgendaExterna(b, 'google')?.titulo).toBe('iniciais');
    const agora = new Date().toISOString();
    b.run(
      'INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)',
      [
        uuidv7(),
        agora,
        agora,
        'agenda.externa.microsoft',
        JSON.stringify({ provedor: 'microsoft', calendarioId: null }),
      ],
    );
    expect(obterAgendaExterna(b, 'microsoft')?.titulo).toBe('sessao');
  });
});
