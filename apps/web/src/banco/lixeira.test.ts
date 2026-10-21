import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import { listarLixeira, restaurarDaLixeira } from './lixeira';
import { arquivarPaciente } from './pacientes';
import { lerRascunho, salvarRascunho } from './rascunhos';
import { arquivarSessoes, marcarPresenca } from './sessoes';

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
