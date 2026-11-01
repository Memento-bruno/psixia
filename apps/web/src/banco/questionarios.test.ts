// Questionários com pontuação: criar dos modelos, aplicar, a foto da versão e a ida ao outro aparelho.
import { prontoCaixa } from '@psieasy/crypto/caixa';
import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aparelhoVazio,
  entrar,
  foto,
  novaNuvem,
  sincronizarTodos,
} from '../../../../packages/sync/tests/apoio';
import { apagarDadosDePacientes } from './apagarDados';
import { criarPaciente, type DadosPaciente, ErroValidacao } from './pacientes';
import {
  arquivarQuestionario,
  criarQuestionario,
  excluirAplicacao,
  excluirQuestionario,
  listarAplicacoes,
  listarQuestionarios,
  obterQuestionario,
  salvarAplicacao,
  salvarQuestionario,
} from './questionarios';

beforeAll(prontoCaixa);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

// Pessoa INVENTADA.
const PACIENTE: DadosPaciente = {
  nome: 'Paciente Inventado',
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
  valor_sessao_centavos: 15000,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

const todas = (n: number, r: number) =>
  Object.fromEntries(Array.from({ length: n }, (_, i) => [`efe${i + 1}`, r]));

describe('questionários no banco', () => {
  it('cria do exemplo fictício, aplica, calcula e guarda a faixa', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, { origem: 'exemplo:ficticio' });
    expect(listarQuestionarios(b)).toEqual([
      expect.objectContaining({ id: q, sigla: 'EFE', perguntas: 8, aplicacoes: 0 }),
    ]);
    salvarAplicacao(b, {
      id: null,
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-01', respostas: todas(8, 2), observacoes: ' primeira ' },
    });
    const [a] = listarAplicacoes(b, p);
    expect(a).toMatchObject({
      pontuacao: 15,
      faixa: 'Moderado',
      sigla: 'EFE',
      observacoes: 'primeira',
      aplicadoEm: '2026-10-01',
    });
    expect(a?.resultado.completo).toBe(true);
  });

  it('a aplicação antiga continua com a foto da estrutura daquela hora', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, { origem: 'exemplo:ficticio' });
    salvarAplicacao(b, {
      id: null,
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-01', respostas: todas(8, 1), observacoes: null },
    });
    const atual = obterQuestionario(b, q);
    if (!atual) throw new Error('sem questionário');
    salvarQuestionario(b, q, {
      nome: 'Exemplo meu',
      sigla: 'G7',
      estrutura: { ...atual.estrutura, itens: atual.estrutura.itens.slice(0, 3) },
    });
    expect(obterQuestionario(b, q)?.versao).toBe(2);
    const [a] = listarAplicacoes(b, p);
    expect(a?.estrutura.itens).toHaveLength(8);
    expect(a?.nome).toBe('Escala Fictícia de Estresse do Dia a Dia (exemplo)');
    expect(a?.pontuacao).toBe(9);
    // Corrigir a aplicação antiga usa a foto dela, não a estrutura nova.
    salvarAplicacao(b, {
      id: a?.id ?? '',
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-02', respostas: todas(8, 3), observacoes: null },
    });
    expect(listarAplicacoes(b, p)[0]).toMatchObject({ pontuacao: 21, faixa: 'Alto' });
  });

  it('recusa aplicação sem resposta e estrutura inválida', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, { origem: 'exemplo:ficticio' });
    expect(() =>
      salvarAplicacao(b, {
        id: null,
        questionarioId: q,
        pacienteId: p,
        dados: { aplicadoEm: '2026-10-01', respostas: { efe1: 9 }, observacoes: null },
      }),
    ).toThrow(ErroValidacao);
    const e = obterQuestionario(b, q)?.estrutura;
    if (!e) throw new Error('sem estrutura');
    expect(() =>
      salvarQuestionario(b, q, { nome: ' ', sigla: null, estrutura: { ...e, itens: [] } }),
    ).toThrow(/nome.*pergunta|pergunta/);
  });

  it('com aplicação só arquiva; sem aplicação exclui', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, {});
    const a = salvarAplicacao(b, {
      id: null,
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-01', respostas: { i1: 0 }, observacoes: null },
    });
    expect(() => excluirQuestionario(b, q)).toThrow(/Arquive/);
    arquivarQuestionario(b, q, true);
    expect(listarQuestionarios(b)[0]?.arquivado).toBe(true);
    excluirAplicacao(b, a);
    excluirQuestionario(b, q);
    expect(listarQuestionarios(b)).toEqual([]);
  });

  it('apagar o banco atual leva as aplicações e mantém os questionários', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const q = criarQuestionario(b, { origem: 'exemplo:ficticio' });
    salvarAplicacao(b, {
      id: null,
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-01', respostas: todas(8, 0), observacoes: null },
    });
    apagarDadosDePacientes(b);
    expect(b.all('SELECT id FROM aplicacoes_questionario')).toEqual([]);
    expect(listarQuestionarios(b)).toHaveLength(1);
  });

  it('questionário e aplicação chegam ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    const p = criarPaciente(pc.banco, PACIENTE);
    const q = criarQuestionario(pc.banco, { origem: 'exemplo:ficticio' });
    salvarAplicacao(pc.banco, {
      id: null,
      questionarioId: q,
      pacienteId: p,
      dados: { aplicadoEm: '2026-10-01', respostas: { efe8: 3 }, observacoes: 'avaliar risco' },
    });
    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(listarAplicacoes(cel.banco, p)[0]).toMatchObject({
      pontuacao: 3,
      observacoes: 'avaliar risco',
    });
    expect(listarAplicacoes(cel.banco, p)[0]?.resultado.alertas).toHaveLength(1);
  });
});
