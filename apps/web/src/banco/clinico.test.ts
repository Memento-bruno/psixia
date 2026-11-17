// Metas, progresso, aliança, horas de supervisão e o modelo de evolução no banco. Dados INVENTADOS.
import { prontoCaixa } from '@psixia/crypto/caixa';
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  aparelhoVazio,
  entrar,
  foto,
  novaNuvem,
  sincronizarTodos,
} from '../../../../packages/sync/tests/apoio';
import { apagarDadosDePacientes } from './apagarDados';
import {
  acompanhamentoDaSessao,
  criarMetas,
  excluirHoraSupervisao,
  excluirMeta,
  listarAliancas,
  listarHorasSupervisao,
  listarMetas,
  preferenciasEvolucao,
  salvarAcompanhamento,
  salvarHoraSupervisao,
  salvarMeta,
  salvarPreferenciasEvolucao,
} from './clinico';
import { criarPaciente, type DadosPaciente, ErroValidacao } from './pacientes';
import { arquivarSessoes, criarSessao, type DadosSessao } from './sessoes';

beforeAll(prontoCaixa);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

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
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

const sessao = (data: string): DadosSessao => ({
  data,
  hora_inicio: '10:00',
  duracao_min: 50,
  presenca: 'presente',
  paga: null,
  valor_centavos: null,
  objetivo: null,
  evolucao: null,
  observacoes: null,
});

const META = {
  texto: ' Dormir melhor ',
  prazo: null,
  indicador: '7 h por noite',
  status: 'ativa' as const,
};

describe('metas do plano', () => {
  it('cria, edita, ordena e tira; texto vazio não passa', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m1 = salvarMeta(b, { id: null, pacienteId: p, dados: META });
    criarMetas(b, p, [{ ...META, texto: 'Voltar a correr' }], 'plano');
    expect(listarMetas(b, p).map((m) => [m.texto, m.origem])).toEqual([
      ['Dormir melhor', 'manual'],
      ['Voltar a correr', 'plano'],
    ]);
    salvarMeta(b, { id: m1, pacienteId: p, dados: { ...META, status: 'alcancada' } });
    expect(listarMetas(b, p)[0]?.status).toBe('alcancada');
    excluirMeta(b, m1);
    expect(listarMetas(b, p)).toHaveLength(1);
    expect(() =>
      salvarMeta(b, { id: null, pacienteId: p, dados: { ...META, texto: ' ' } }),
    ).toThrow(ErroValidacao);
  });

  it('nota por sessão: grava, troca, tira; sessão na lixeira sai do gráfico', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = salvarMeta(b, { id: null, pacienteId: p, dados: META });
    const s1 = criarSessao(b, p, sessao('2026-10-01'));
    const s2 = criarSessao(b, p, sessao('2026-10-08'));
    salvarAcompanhamento(b, { sessaoId: s2, notas: { [m]: 6 } });
    salvarAcompanhamento(b, { sessaoId: s1, notas: { [m]: 3 } });
    salvarAcompanhamento(b, { sessaoId: s2, notas: { [m]: 7 } });
    expect(listarMetas(b, p)[0]?.progresso.map((x) => [x.data, x.nota])).toEqual([
      ['2026-10-01', 3],
      ['2026-10-08', 7],
    ]);
    expect(acompanhamentoDaSessao(b, s2).notas).toEqual({ [m]: 7 });
    salvarAcompanhamento(b, { sessaoId: s2, notas: { [m]: null } });
    expect(acompanhamentoDaSessao(b, s2).notas).toEqual({});
    salvarAcompanhamento(b, { sessaoId: s2, notas: { [m]: 9 } });
    arquivarSessoes(b, [s1]);
    expect(listarMetas(b, p)[0]?.progresso.map((x) => x.nota)).toEqual([9]);
    expect(() => salvarAcompanhamento(b, { sessaoId: s2, notas: { [m]: 11 } })).toThrow();
  });

  it('meta de outro paciente não recebe nota pela sessão deste', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const outro = criarPaciente(b, { ...PACIENTE, nome: 'Outra Pessoa Inventada' });
    const m = salvarMeta(b, { id: null, pacienteId: outro, dados: META });
    const s = criarSessao(b, p, sessao('2026-10-01'));
    salvarAcompanhamento(b, { sessaoId: s, notas: { [m]: 5 } });
    expect(listarMetas(b, outro)[0]?.progresso).toEqual([]);
  });
});

describe('aliança', () => {
  it('grava a medida de cada sessão com a média, troca e tira', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const s = criarSessao(b, p, sessao('2026-10-01'));
    salvarAcompanhamento(b, {
      sessaoId: s,
      notas: {},
      alianca: { respostas: [8, 9, 7, 8], respondidoPor: 'paciente' },
    });
    expect(listarAliancas(b, p)).toEqual([
      expect.objectContaining({ data: '2026-10-01', media: 8, respondidoPor: 'paciente' }),
    ]);
    salvarAcompanhamento(b, { sessaoId: s, notas: {} });
    expect(acompanhamentoDaSessao(b, s).alianca?.respostas).toEqual([8, 9, 7, 8]);
    salvarAcompanhamento(b, { sessaoId: s, notas: {}, alianca: null });
    expect(listarAliancas(b, p)).toEqual([]);
    expect(() =>
      salvarAcompanhamento(b, {
        sessaoId: s,
        notas: {},
        alianca: { respostas: [1, 2], respondidoPor: 'psicologa' },
      }),
    ).toThrow(ErroValidacao);
  });

  it('apagar os dados de pacientes leva metas, notas e aliança junto', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const m = salvarMeta(b, { id: null, pacienteId: p, dados: META });
    const s = criarSessao(b, p, sessao('2026-10-01'));
    salvarAcompanhamento(b, {
      sessaoId: s,
      notas: { [m]: 5 },
      alianca: { respostas: [5, 5, 5, 5], respondidoPor: 'psicologa' },
    });
    apagarDadosDePacientes(b);
    for (const t of ['metas_terapeuticas', 'progresso_metas', 'aliancas_sessao'])
      expect(b.all(`SELECT id FROM ${t}`)).toEqual([]);
  });

  it('metas, notas e aliança chegam ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    const p = criarPaciente(pc.banco, PACIENTE);
    const m = salvarMeta(pc.banco, { id: null, pacienteId: p, dados: META });
    const s = criarSessao(pc.banco, p, sessao('2026-10-01'));
    salvarAcompanhamento(pc.banco, {
      sessaoId: s,
      notas: { [m]: 4 },
      alianca: { respostas: [6, 7, 8, 9], respondidoPor: 'paciente' },
    });
    salvarHoraSupervisao(pc.banco, null, {
      data: '2026-10-02',
      duracaoMin: 60,
      supervisora: 'Supervisora Inventada',
      modalidade: 'individual',
      temas: null,
    });
    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(listarMetas(cel.banco, p)[0]?.progresso[0]?.nota).toBe(4);
    expect(listarAliancas(cel.banco, p)[0]?.media).toBe(7.5);
    expect(listarHorasSupervisao(cel.banco)).toHaveLength(1);
  });
});

describe('horas de supervisão e modelo de evolução', () => {
  it('registra, edita e tira horas; recusa duração inválida', () => {
    const b = novo();
    const d = {
      data: '2026-10-02',
      duracaoMin: 90,
      supervisora: ' X ',
      modalidade: 'grupo' as const,
      temas: '',
    };
    const id = salvarHoraSupervisao(b, null, d);
    expect(listarHorasSupervisao(b)).toEqual([
      {
        id,
        data: '2026-10-02',
        duracaoMin: 90,
        supervisora: 'X',
        modalidade: 'grupo',
        temas: null,
      },
    ]);
    salvarHoraSupervisao(b, id, { ...d, duracaoMin: 60 });
    expect(listarHorasSupervisao(b)[0]?.duracaoMin).toBe(60);
    expect(() => salvarHoraSupervisao(b, null, { ...d, duracaoMin: 0 })).toThrow(ErroValidacao);
    excluirHoraSupervisao(b, id);
    expect(listarHorasSupervisao(b)).toEqual([]);
  });

  it('modelo padrão é a Evolução CFP; o próprio precisa de partes', () => {
    const b = novo();
    expect(preferenciasEvolucao(b)).toEqual({ padrao: 'cfp', proprio: null });
    salvarPreferenciasEvolucao(b, {
      padrao: 'proprio',
      proprio: { nome: ' Meu ', secoes: ['Tema', ' ', 'Foco'] },
    });
    expect(preferenciasEvolucao(b)).toEqual({
      padrao: 'proprio',
      proprio: { nome: 'Meu', secoes: ['Tema', 'Foco'] },
    });
    expect(() =>
      salvarPreferenciasEvolucao(b, { padrao: 'proprio', proprio: { nome: '', secoes: [] } }),
    ).toThrow(ErroValidacao);
    salvarPreferenciasEvolucao(b, { padrao: 'soap', proprio: null });
    expect(preferenciasEvolucao(b).padrao).toBe('soap');
  });
});
