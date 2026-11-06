// Tipos de paciente e convênios: regras do cadastro e a ida para o outro aparelho.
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
import { listarPacientes } from './consultas';
import {
  type DadosConvenio,
  excluirConvenio,
  listarTipos,
  obterAtendimento,
  salvarConvenio,
  salvarTipos,
  TIPOS_PADRAO,
} from './convenios';
import {
  criarPaciente,
  type DadosPaciente,
  ErroValidacao,
  editarPaciente,
  obterPaciente,
} from './pacientes';
import { criarSessao, editarSessao } from './sessoes';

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

const PLATAFORMA: DadosConvenio = {
  nome: '  Plataforma   Inventada ',
  tipo: 'plataforma',
  mensalidade_centavos: 8990,
  desconto_percentual: 12.5,
  inicio: '2026-01-01',
  fim: null,
};

const erroDe = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof ErroValidacao) return e.erros;
    throw e;
  }
  throw new Error('não deu erro');
};

describe('tipos de paciente', () => {
  it('sem nada gravado, valem Particular, Convênio, Plataforma e Outro', () => {
    expect(listarTipos(novo()).map((t) => t.nome)).toEqual([
      'Particular',
      'Convênio',
      'Plataforma',
      'Outro',
    ]);
  });

  it('cria um tipo novo e não deixa apagar Particular nem tipo em uso', () => {
    const b = novo();
    salvarTipos(b, [...TIPOS_PADRAO, { id: '', nome: ' Empresa parceira ', cadastro: true }]);
    const tipos = listarTipos(b);
    const empresa = tipos.at(-1);
    expect(empresa?.nome).toBe('Empresa parceira');
    expect(empresa?.id).toMatch(/[0-9a-f-]{36}/);
    expect(erroDe(() => salvarTipos(b, tipos.slice(1))).tipos).toMatch(/Particular/);

    criarPaciente(b, { ...PACIENTE, tipo: empresa?.id ?? '' });
    expect(obterAtendimento(b).pacientesPorTipo[empresa?.id ?? '']).toBe(1);
    expect(erroDe(() => salvarTipos(b, tipos.slice(0, -1))).tipos).toMatch(/1 paciente/);
    expect(
      erroDe(() => salvarTipos(b, [...tipos, { id: '', nome: 'outro', cadastro: false }])).tipos,
    ).toMatch(/repetido/);
  });

  it('paciente sem tipo (o que veio do app antigo) conta como Particular', () => {
    const b = novo();
    criarPaciente(b, PACIENTE);
    expect(obterAtendimento(b).pacientesPorTipo).toEqual({ particular: 1 });
    expect(listarPacientes(b)[0]?.tipo).toBeNull();
  });
});

describe('convênios e plataformas', () => {
  it('cadastra com mensalidade e desconto e liga ao paciente', () => {
    const b = novo();
    const id = salvarConvenio(b, null, PLATAFORMA);
    const p = criarPaciente(b, { ...PACIENTE, tipo: 'plataforma', convenio_id: id });
    const [c] = obterAtendimento(b).convenios;
    expect(c).toMatchObject({
      nome: 'Plataforma Inventada',
      mensalidade_centavos: 8990,
      desconto_percentual: 12.5,
      pacientes: 1,
    });
    expect(obterPaciente(b, p)).toMatchObject({ tipo: 'plataforma', convenio_id: id });

    // Editar o cadastro sem mandar o tipo (como a planilha faz) não o apaga.
    editarPaciente(b, p, { ...PACIENTE, nome: 'Paciente Renomeado' });
    expect(obterPaciente(b, p)).toMatchObject({ tipo: 'plataforma', convenio_id: id });
    // Virar Particular solta o convênio.
    editarPaciente(b, p, { ...PACIENTE, tipo: 'particular', convenio_id: id });
    expect(obterPaciente(b, p)).toMatchObject({ tipo: 'particular', convenio_id: null });
  });

  it('confere os campos e o tipo do convênio', () => {
    const b = novo();
    expect(
      erroDe(() =>
        salvarConvenio(b, null, {
          ...PLATAFORMA,
          nome: ' ',
          tipo: 'particular',
          desconto_percentual: 120,
          fim: '2025-12-31',
        }),
      ),
    ).toEqual({
      nome: 'Digite o nome.',
      tipo: expect.stringMatching(/com cadastro/),
      desconto_percentual: 'O desconto vai de 0 a 100%.',
      fim: 'Termina antes de começar.',
    });
    const id = salvarConvenio(b, null, PLATAFORMA);
    // Convênio de outro tipo não serve.
    expect(
      erroDe(() => criarPaciente(b, { ...PACIENTE, tipo: 'convenio', convenio_id: id }))
        .convenio_id,
    ).toMatch(/Convênio/);
  });

  it('com paciente ligado, não apaga (o certo é dizer até quando valeu)', () => {
    const b = novo();
    const id = salvarConvenio(b, null, PLATAFORMA);
    const p = criarPaciente(b, { ...PACIENTE, tipo: 'plataforma', convenio_id: id });
    expect(erroDe(() => excluirConvenio(b, id)).convenio).toMatch(/Até/);
    editarPaciente(b, p, { ...PACIENTE, tipo: 'particular' });
    excluirConvenio(b, id);
    expect(obterAtendimento(b).convenios).toEqual([]);
  });

  it('tipo com cadastros não perde o cadastro', () => {
    const b = novo();
    salvarConvenio(b, null, PLATAFORMA);
    const tipos = listarTipos(b).map((t) =>
      t.id === 'plataforma' ? { ...t, cadastro: false } : t,
    );
    expect(erroDe(() => salvarTipos(b, tipos)).tipos).toMatch(/apague o cadastro/);
  });
});

describe('convênio na sessão', () => {
  const SESSAO = {
    data: '2026-10-01',
    hora_inicio: '10:00',
    duracao_min: 50,
    presenca: 'presente' as const,
    paga: true,
    valor_centavos: 15000,
    objetivo: null,
    evolucao: null,
    observacoes: null,
  };

  it('nasce com o do paciente, troca só na sessão e não muda quando o paciente muda', () => {
    const b = novo();
    const id = salvarConvenio(b, null, PLATAFORMA);
    const p = criarPaciente(b, { ...PACIENTE, tipo: 'plataforma', convenio_id: id });
    const s1 = criarSessao(b, p, SESSAO);
    const s2 = criarSessao(b, p, {
      ...SESSAO,
      data: '2026-10-08',
      tipo: 'particular',
      convenio_id: id,
    });
    const daSessao = (sid: string) => obterPaciente(b, p)?.sessoes.find((s) => s.id === sid);
    expect(daSessao(s1)).toMatchObject({ tipo: 'plataforma', convenio_id: id });
    expect(daSessao(s2)).toMatchObject({ tipo: 'particular', convenio_id: null });

    editarPaciente(b, p, { ...PACIENTE, tipo: 'particular' });
    expect(daSessao(s1)).toMatchObject({ tipo: 'plataforma', convenio_id: id });
    // Editar sem mandar a origem não mexe nela.
    editarSessao(b, s1, { ...SESSAO, evolucao: 'Texto inventado.' });
    expect(daSessao(s1)).toMatchObject({ tipo: 'plataforma', convenio_id: id });
    expect(listarPacientes(b)[0]?.sessoes.map((s) => s.convenio_id)).toEqual([id, null]);

    // Com sessão registrada por ele, o cadastro não se apaga.
    expect(erroDe(() => excluirConvenio(b, id)).convenio).toMatch(/1 sessão/);
  });
});

describe('Particular → Convênio não mexe no passado', () => {
  const SESSAO = {
    data: '2025-06-10',
    hora_inicio: '10:00',
    duracao_min: 50,
    presenca: 'presente' as const,
    paga: true,
    valor_centavos: 15000,
    objetivo: null,
    evolucao: null,
    observacoes: null,
  };
  const origem = (b: Banco, id: string) =>
    b.all<{ id: string; tipo: string | null; convenio_id: string | null }>(
      'SELECT id, tipo, convenio_id FROM sessoes WHERE paciente_id = ? ORDER BY data',
      [id],
    );

  it('a sessão já feita guarda Particular; a futura segue o paciente', () => {
    const b = novo();
    const conv = salvarConvenio(b, null, { ...PLATAFORMA, tipo: 'convenio', inicio: '2025-01-01' });
    const p = criarPaciente(b, PACIENTE);
    criarSessao(b, p, SESSAO);
    criarSessao(b, p, { ...SESSAO, data: '2999-01-01', paga: null, presenca: null });
    // Sessão do app antigo: sem tipo e sem data, escrita direto.
    b.run(
      "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, data) VALUES ('leg', '2025-01-01', '2025-01-01', ?, NULL)",
      [p],
    );
    const [passada, , legada] = [
      ...origem(b, p).filter((x) => x.id !== 'leg'),
      origem(b, p).find((x) => x.id === 'leg'),
    ];
    expect(passada?.tipo).toBe('particular');
    expect(legada?.tipo).toBeNull();

    editarPaciente(
      b,
      p,
      { ...PACIENTE, tipo: 'convenio', convenio_id: conv },
      new Date('2026-11-06T12:00:00'),
    );
    const depois = origem(b, p);
    // Passada e sem data: continuam Particular. A futura (sem tipo) passa a seguir o convênio.
    expect(depois.find((x) => x.id === 'leg')).toMatchObject({
      tipo: 'particular',
      convenio_id: null,
    });
    expect(depois[0]).toMatchObject({ tipo: 'particular', convenio_id: null });
    expect(depois.at(-1)).toMatchObject({ tipo: null, convenio_id: null });
  });

  it('sessão antiga sem tipo recebe a origem anterior quando o paciente muda, e o custo do passado fica em zero', () => {
    const b = novo();
    const conv = salvarConvenio(b, null, { ...PLATAFORMA, tipo: 'convenio', inicio: '2025-01-01' });
    const p = criarPaciente(b, PACIENTE);
    b.run(
      "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, data, paga, presenca, valor_centavos) VALUES ('velha', '2025-06-10', '2025-06-10', ?, '2025-06-10', 1, 'presente', 15000)",
      [p],
    );
    editarPaciente(
      b,
      p,
      { ...PACIENTE, tipo: 'convenio', convenio_id: conv },
      new Date('2026-11-06T12:00:00'),
    );
    const [pac] = listarPacientes(b);
    expect(pac?.sessoes[0]).toMatchObject({ tipo: 'particular', convenio_id: null });
    // Trocar de convênio depois também preserva o que já foi carimbado.
    editarPaciente(b, p, { ...PACIENTE, tipo: 'particular' }, new Date('2026-11-07T12:00:00'));
    expect(listarPacientes(b)[0]?.sessoes[0]).toMatchObject({ tipo: 'particular' });
  });

  it('o carimbo vai para o outro aparelho como uma edição normal', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    const conv = salvarConvenio(pc.banco, null, {
      ...PLATAFORMA,
      tipo: 'convenio',
      inicio: '2025-01-01',
    });
    const p = criarPaciente(pc.banco, PACIENTE);
    pc.banco.run(
      "INSERT INTO sessoes (id, criado_em, atualizado_em, paciente_id, data, paga, presenca, valor_centavos) VALUES ('velha', '2025-06-10', '2025-06-10', ?, '2025-06-10', 1, 'presente', 15000)",
      [p],
    );
    await sincronizarTodos([pc, cel]);
    pc.relogio.ms += 1000;
    editarPaciente(pc.banco, p, { ...PACIENTE, tipo: 'convenio', convenio_id: conv });
    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(listarPacientes(cel.banco)[0]).toMatchObject({ tipo: 'convenio', convenio_id: conv });
    expect(listarPacientes(cel.banco)[0]?.sessoes[0]).toMatchObject({ tipo: 'particular' });
  });
});

describe('em dois aparelhos', () => {
  it('tipos, convênios e o tipo do paciente chegam ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');

    salvarTipos(pc.banco, [...TIPOS_PADRAO, { id: '', nome: 'Empresa parceira', cadastro: true }]);
    const id = salvarConvenio(pc.banco, null, PLATAFORMA);
    criarPaciente(pc.banco, { ...PACIENTE, tipo: 'plataforma', convenio_id: id });
    cel.relogio.ms += 1000;
    salvarConvenio(cel.banco, null, {
      ...PLATAFORMA,
      nome: 'Convênio do celular',
      tipo: 'convenio',
    });

    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    const a = obterAtendimento(cel.banco);
    expect(a.tipos.map((t) => t.nome)).toContain('Empresa parceira');
    expect(a.convenios.map((c) => c.nome)).toEqual(['Convênio do celular', 'Plataforma Inventada']);
    expect(listarPacientes(cel.banco)[0]).toMatchObject({ tipo: 'plataforma', convenio_id: id });
  });
});
