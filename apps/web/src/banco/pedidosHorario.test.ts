// Pedidos de horário da agenda pública no banco (ADR 0028, fase 6). Só dados INVENTADOS.
import { aplicarMigracoes, type Banco, inserir, schema } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import { criarPaciente } from './pacientes';
import {
  cadastrarDoPedido,
  contarPedidosNovos,
  limparPedidosAntigos,
  listarPedidosHorario,
  marcarPedidoHorario,
} from './pedidosHorario';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

function pedido(b: Banco, id: string, extra: Record<string, unknown> = {}) {
  inserir(b, schema.pedidos_horario, {
    id,
    criado_em: '2026-11-15T12:00:00.000Z',
    atualizado_em: '2026-11-15T12:00:00.000Z',
    recebido_em: '2026-11-15T12:00:00.000Z',
    link_id: 'principal',
    data: '2026-11-24',
    minuto: 540,
    duracao_min: 50,
    para: 'si',
    nome: 'Maria Inventada Silva',
    cpf: '52998224725',
    email: 'maria@example.com',
    celular: '+5511988887777',
    consentimento: 'Autorizo (teste).',
    contato_futuro: false,
    ...extra,
  });
}

const AGORA = new Date('2026-11-16T12:00:00Z');

describe('pedidos de horário', () => {
  it('cadastra quem pediu com o cadastro rápido e marca como agendado', () => {
    const b = novo();
    pedido(b, 'p1');
    expect(contarPedidosNovos(b)).toBe(1);
    const r = cadastrarDoPedido(b, 'p1', AGORA);
    expect(r.jaEra).toBe(false);
    const pac = b.all<Record<string, string | number | null>>(
      'SELECT nome, cpf, email, celular FROM pacientes',
    )[0];
    expect(pac).toMatchObject({
      nome: 'Maria Inventada Silva',
      cpf: '52998224725',
      email: 'maria@example.com',
    });
    const p = marcarPedidoHorario(b, 'p1', 'agendado', { sessaoId: 's1' }, AGORA);
    expect(p).toMatchObject({ situacao: 'agendado', pacienteId: r.pacienteId, sessaoId: 's1' });
    expect(contarPedidosNovos(b)).toBe(0);
  });

  it('quem já é paciente (mesmo CPF) não é cadastrado de novo', () => {
    const b = novo();
    const id = criarPaciente(b, {
      nome: 'Maria Inventada Silva',
      nascimento: null,
      sexo: null,
      escolaridade: null,
      formacao: null,
      profissao: null,
      nacionalidade: null,
      naturalidade: null,
      cpf: '529.982.247-25',
      email: null,
      celular: null,
      valor_sessao_centavos: null,
      status: 'ativo',
      contato_nome: null,
      contato_telefone: null,
    });
    pedido(b, 'p1');
    expect(cadastrarDoPedido(b, 'p1', AGORA)).toEqual({ pacienteId: id, jaEra: true });
    expect(b.all('SELECT id FROM pacientes')).toHaveLength(1);
  });

  it('menor: o paciente é o menor; o responsável fica como contato e quem paga', () => {
    const b = novo();
    pedido(b, 'p1', {
      para: 'menor',
      menor_nome: 'João Inventado Silva',
      menor_nascimento: '2015-03-02',
    });
    cadastrarDoPedido(b, 'p1', AGORA);
    const pac = b.all<Record<string, string | number | null>>(
      `SELECT p.nome, p.nascimento, p.cpf, c.nome AS contato_nome, p.pagador_nome, p.pagador_cpf
       FROM pacientes p LEFT JOIN contatos_emergencia c ON c.paciente_id = p.id`,
    )[0];
    expect(pac).toMatchObject({
      nome: 'João Inventado Silva',
      nascimento: '2015-03-02',
      cpf: null,
      contato_nome: 'Maria Inventada Silva',
      pagador_nome: 'Maria Inventada Silva',
    });
    expect(String(pac?.pagador_cpf).replace(/\D/g, '')).toBe('52998224725');
  });

  it('pedido que não virou atendimento tem os dados apagados em 90 dias; o agendado fica', () => {
    const b = novo();
    pedido(b, 'velho');
    pedido(b, 'agendado');
    pedido(b, 'recente', { recebido_em: '2027-02-01T12:00:00.000Z' });
    marcarPedidoHorario(b, 'agendado', 'agendado', {}, AGORA);
    const depois = new Date('2027-02-20T12:00:00Z');
    expect(limparPedidosAntigos(b, depois)).toBe(1);
    expect(
      listarPedidosHorario(b, depois)
        .map((p) => p.id)
        .sort(),
    ).toEqual(['agendado', 'recente']);
    expect(
      b.all("SELECT nome, cpf, email, celular FROM pedidos_horario WHERE id = 'velho'"),
    ).toEqual([{ nome: '', cpf: '', email: '', celular: '' }]);
  });
});
