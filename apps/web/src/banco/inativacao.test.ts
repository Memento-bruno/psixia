import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { diasAntes, inativarAusentes } from './inativacao';
import { criarPaciente, type DadosPaciente, editarPaciente } from './pacientes';
import { criarSessao } from './sessoes';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

// Pacientes INVENTADOS.
const dados = (nome: string): DadosPaciente => ({
  nome,
  nascimento: null,
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: null,
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: null,
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
});

const sessao = (data: string) => ({
  data,
  hora_inicio: null,
  duracao_min: null,
  presenca: 'presente' as const,
  paga: true,
  valor_centavos: null,
  objetivo: '',
  evolucao: '',
  observacoes: '',
});

const status = (b: Banco, id: string) =>
  b.all<{ status: string }>('SELECT status FROM pacientes WHERE id = ?', [id])[0]?.status;

describe('regra dos 90 dias sem vir', () => {
  it('conta os dias', () => {
    expect(diasAntes('2026-10-26', 90)).toBe('2026-07-28');
  });

  it('inativa quem não vem há mais de 90 dias, menos quem tem sessão marcada', () => {
    const b = novo();
    const cadastro = new Date('2026-01-10T12:00:00Z');
    const sumiu = criarPaciente(b, dados('Ausente Inventado'), cadastro);
    criarSessao(b, sumiu, sessao('2026-07-01'));
    const vem = criarPaciente(b, dados('Presente Inventada'), cadastro);
    criarSessao(b, vem, sessao('2026-10-20'));
    const marcado = criarPaciente(b, dados('Marcado Inventado'), cadastro);
    criarSessao(b, marcado, sessao('2026-06-01'));
    criarSessao(b, marcado, sessao('2026-11-02'));
    const novoSemSessao = criarPaciente(
      b,
      dados('Novo Inventado'),
      new Date('2026-10-01T12:00:00Z'),
    );

    expect(inativarAusentes(b, '2026-10-26')).toBe(1);
    expect(status(b, sumiu)).toBe('inativo');
    expect(status(b, vem)).toBe('ativo');
    expect(status(b, marcado)).toBe('ativo');
    expect(status(b, novoSemSessao)).toBe('ativo');
    expect(inativarAusentes(b, '2026-10-26')).toBe(0);
  });

  it('quem volta a ativo à mão ganha outros 90 dias', () => {
    const b = novo();
    const id = criarPaciente(b, dados('Volta Inventada'), new Date('2026-01-10T12:00:00Z'));
    criarSessao(b, id, sessao('2026-03-01'));
    expect(inativarAusentes(b, '2026-10-26')).toBe(1);
    editarPaciente(b, id, dados('Volta Inventada'), new Date('2026-10-26T12:00:00Z'));
    expect(status(b, id)).toBe('ativo');
    expect(inativarAusentes(b, '2026-12-01')).toBe(0);
    expect(inativarAusentes(b, '2027-02-01')).toBe(1);
  });
});
