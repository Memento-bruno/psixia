import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import { listarLixeira, restaurarDaLixeira } from './lixeira';
import { arquivarPaciente } from './pacientes';
import { lerRascunho, salvarRascunho } from './rascunhos';
import { arquivarSessoes, criarSessao, marcarPresenca, moverSessao } from './sessoes';

function comExemplo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  gravarExemplo(b, PACIENTES_EXEMPLO);
  return b;
}

describe('lixeira', () => {
  it('lista paciente e sessão apagados e restaura cada um', () => {
    const b = comExemplo();
    const [ana, carlos] = listarPacientes(b);
    if (!ana || !carlos) throw new Error('exemplo sem pacientes');
    arquivarPaciente(b, carlos.id);
    const sessao = ana.sessoes[0];
    if (!sessao) throw new Error('Ana sem sessões');
    arquivarSessoes(b, [sessao.id]);

    const itens = listarLixeira(b);
    expect(itens.map((i) => i.tipo).sort()).toEqual(['paciente', 'sessao']);
    expect(listarPacientes(b).some((p) => p.id === carlos.id)).toBe(false);

    for (const item of itens) restaurarDaLixeira(b, item);
    expect(listarLixeira(b)).toEqual([]);
    const depois = listarPacientes(b);
    expect(depois.find((p) => p.id === carlos.id)?.sessoes).toHaveLength(carlos.sessoes.length);
    expect(depois.find((p) => p.id === ana.id)?.sessoes).toHaveLength(ana.sessoes.length);
  });

  it('sessão de paciente que está na lixeira não aparece sozinha', () => {
    const b = comExemplo();
    const carlos = listarPacientes(b).find((p) => p.nome.startsWith('Carlos'));
    if (!carlos) throw new Error('sem Carlos');
    arquivarSessoes(b, [carlos.sessoes[0]?.id ?? '']);
    arquivarPaciente(b, carlos.id);
    expect(listarLixeira(b).map((i) => i.tipo)).toEqual(['paciente']);
  });

  it('não restaura a sessão cancelada se o horário dela já foi dado a outra (caça de bugs 1, nº 10)', () => {
    const b = comExemplo();
    const [ana, bia] = listarPacientes(b);
    if (!ana || !bia) throw new Error('exemplo sem pacientes');
    const agora = new Date('2026-11-05T12:00:00');
    const marcar = (pacienteId: string) =>
      criarSessao(b, pacienteId, {
        data: '2026-11-10',
        hora_inicio: '06:10',
        duracao_min: 50,
        presenca: null,
        paga: null,
        valor_centavos: null,
        objetivo: null,
        evolucao: null,
        observacoes: null,
      });
    const daAna = marcar(ana.id);
    arquivarSessoes(b, [daAna]); // cancelada
    const daBia = marcar(bia.id);
    expect(() => restaurarDaLixeira(b, { tipo: 'sessao', id: daAna }, agora)).toThrow(
      /horário já está reservado/,
    );
    expect(listarLixeira(b).map((i) => i.id)).toContain(daAna);
    // Horário livre de novo: aí restaura.
    arquivarSessoes(b, [daBia]);
    restaurarDaLixeira(b, { tipo: 'sessao', id: daAna }, agora);
    expect(listarLixeira(b).map((i) => i.id)).not.toContain(daAna);
  });

  it('a data da lixeira é a do aparelho, não a do UTC (caça de bugs 1, nº 6)', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/Sao_Paulo';
    try {
      const b = comExemplo();
      const [ana] = listarPacientes(b);
      if (!ana) throw new Error('exemplo sem pacientes');
      // 22h30 de 31/10 em São Paulo já é 01/11 em UTC.
      arquivarPaciente(b, ana.id, new Date('2026-11-01T01:30:00.000Z'));
      expect(listarLixeira(b)[0]?.diaExcluido).toBe('2026-10-31');
    } finally {
      process.env.TZ = tz;
    }
  });
});

describe('presença e rascunho', () => {
  it('marca a presença de várias sessões e desmarca', () => {
    const b = comExemplo();
    const ana = listarPacientes(b).find((p) => p.nome.startsWith('Ana'));
    const hoje = ana?.sessoes.find((s) => s.presenca === null);
    if (!hoje) throw new Error('Ana sem sessão a marcar');
    marcarPresenca(b, [hoje.id], 'presente');
    expect(
      listarPacientes(b)
        .find((p) => p.id === ana?.id)
        ?.sessoes.find((s) => s.id === hoje.id)?.presenca,
    ).toBe('presente');
    marcarPresenca(b, [hoje.id], null);
    expect(
      listarPacientes(b)
        .find((p) => p.id === ana?.id)
        ?.sessoes.find((s) => s.id === hoje.id)?.presenca,
    ).toBeNull();
  });

  it('move a sessão para outro dia e hora sem mexer no resto', () => {
    const b = comExemplo();
    const ana = listarPacientes(b).find((p) => p.nome.startsWith('Ana'));
    const s = ana?.sessoes.find((x) => x.presenca === null);
    if (!s) throw new Error('Ana sem sessão a marcar');
    moverSessao(b, s.id, '2030-01-15', '09:30');
    const depois = listarPacientes(b)
      .find((p) => p.id === ana?.id)
      ?.sessoes.find((x) => x.id === s.id);
    expect(depois).toMatchObject({
      data: '2030-01-15',
      hora_inicio: '09:30',
      presenca: null,
      duracao_min: s.duracao_min,
    });
    expect(() => moverSessao(b, s.id, '2030-01-15', '25:00')).toThrow('Hora inválida.');
  });

  it('guarda, troca e apaga o rascunho', () => {
    const b = comExemplo();
    expect(lerRascunho(b, 'nova:1')).toBeNull();
    salvarRascunho(b, 'nova:1', { evolucao: 'a' }, new Date('2026-10-21T10:00:00Z'));
    salvarRascunho(b, 'nova:1', { evolucao: 'ab' }, new Date('2026-10-21T10:01:00Z'));
    expect(lerRascunho(b, 'nova:1')).toEqual({
      dados: { evolucao: 'ab' },
      salvoEm: '2026-10-21T10:01:00.000Z',
    });
    expect(lerRascunho(b, 'nova:2')).toBeNull();
    salvarRascunho(b, 'nova:1', null);
    expect(lerRascunho(b, 'nova:1')).toBeNull();
  });
});
