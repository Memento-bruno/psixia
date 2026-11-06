import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it, vi } from 'vitest';
import { PACIENTES_EXEMPLO } from '../dados/exemplo';
import { gravarExemplo, listarPacientes } from './consultas';
import {
  arquivarPaciente,
  criarPaciente,
  type DadosPaciente,
  ErroValidacao,
  editarPaciente,
  exigirContato,
  exigirCpf,
  obterPaciente,
  proximoCodigo,
} from './pacientes';
import {
  arquivarSessoes,
  criarSessao,
  type DadosSessao,
  editarSessao,
  guardarLinksReuniao,
  marcarPagas,
} from './sessoes';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

// Pessoa INVENTADA; o CPF é um número de teste com dígitos verificadores válidos.
const DADOS: DadosPaciente = {
  nome: '  Renata Teste Sobral ',
  nascimento: '1990-05-12',
  sexo: 'Feminino',
  escolaridade: null,
  formacao: null,
  profissao: 'Arquiteta',
  nacionalidade: null,
  naturalidade: null,
  cpf: '529.982.247-25',
  email: 'renata@exemplo.com',
  celular: '(11) 98888-7777',
  valor_sessao_centavos: 15000,
  status: 'ativo',
  contato_nome: 'Paulo Teste',
  contato_telefone: '(11) 97777-6666',
};

const SESSAO: DadosSessao = {
  data: '2026-10-21',
  hora_inicio: '14:00',
  duracao_min: 50,
  presenca: null,
  paga: null,
  valor_centavos: 15000,
  objetivo: null,
  evolucao: 'Sessão inventada para teste.',
  observacoes: '   ',
};

describe('cadastro de pacientes', () => {
  it('cria com o próximo código e lê a ficha completa', () => {
    const b = novo();
    gravarExemplo(b, PACIENTES_EXEMPLO);
    const codigo = proximoCodigo(b);
    const id = criarPaciente(b, DADOS, new Date('2026-10-21T12:00:00Z'));
    const f = obterPaciente(b, id);
    expect(f?.codigo).toBe(codigo);
    expect(f?.nome).toBe('Renata Teste Sobral');
    expect(f?.cpf).toBe('52998224725');
    expect(f?.celular_e164).toBe('+5511988887777');
    expect(f?.nascimento_confirmado).toBe(true);
    expect(f?.cadastrado_em).toBe('2026-10-21');
    expect(f?.contato_nome).toBe('Paulo Teste');
    expect(f?.sessoes).toEqual([]);
  });

  it('recusa dados inválidos, campo por campo', () => {
    const b = novo();
    try {
      criarPaciente(b, { ...DADOS, nome: ' ', cpf: '111.111.111-11', email: 'x@' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ErroValidacao);
      expect(Object.keys((e as ErroValidacao).erros).sort()).toEqual(['cpf', 'email', 'nome']);
    }
    expect(listarPacientes(b)).toEqual([]);
  });

  it('formatos fixos: recusa símbolos, quebras de linha e valores fora da lista', () => {
    const b = novo();
    const erros = (d: Partial<DadosPaciente>) => {
      try {
        criarPaciente(b, { ...DADOS, ...d });
        return [];
      } catch (e) {
        return Object.keys((e as ErroValidacao).erros).sort();
      }
    };
    expect(
      erros({
        nome: "Ana'; DROP TABLE pacientes;--",
        email: 'ana@ex.com\r\nBcc: x@y.com',
        profissao: 'Arquiteta <script>',
        nacionalidade: 'Marciana',
        naturalidade: 'Campinas - XX; 1=1',
        contato_telefone: '119',
        contato_nome: 'Paulo 2',
      }),
    ).toEqual([
      'contato_nome',
      'contato_telefone',
      'email',
      'nacionalidade',
      'naturalidade',
      'nome',
      'profissao',
    ]);
    expect(listarPacientes(b)).toEqual([]);
    const id = criarPaciente(b, {
      ...DADOS,
      nome: "Maria-José D'Ávila",
      nacionalidade: 'Brasileira',
      naturalidade: 'São José dos Campos - SP',
      contato_telefone: '+351 912345678',
    });
    expect(obterPaciente(b, id)?.naturalidade).toBe('São José dos Campos - SP');
  });

  it('o que veio do app antigo continua editável sem passar pela regra nova', () => {
    const b = novo();
    const id = criarPaciente(b, DADOS);
    // Simula um cadastro antigo fora do formato (gravado direto, como faz o migrador).
    b.run('UPDATE pacientes SET profissao = ?, nacionalidade = ? WHERE id = ?', [
      'Engenheiro; civil',
      'brasileiro',
      id,
    ]);
    b.run('UPDATE contatos_emergencia SET telefone = ? WHERE paciente_id = ?', ['() -', id]);
    const ficha = obterPaciente(b, id);
    expect(() =>
      editarPaciente(b, id, { ...(ficha as DadosPaciente), status: 'alta' }),
    ).not.toThrow();
    // O "() -" do app antigo vira vazio.
    expect(obterPaciente(b, id)?.contato_telefone).toBeNull();
    // Mexeu no campo: aí vale a regra.
    expect(() =>
      editarPaciente(b, id, { ...(ficha as DadosPaciente), profissao: 'Engenheiro; naval' }),
    ).toThrow(ErroValidacao);
  });

  it('CPF, e-mail e celular fora da regra que vieram do app antigo não travam a edição (caça de bugs 1, nº 1)', () => {
    const b = novo();
    const id = criarPaciente(b, DADOS);
    // Como o migrador grava: CPF com os dígitos errados, e-mail sem domínio, celular sem DDD.
    b.run('UPDATE pacientes SET cpf = ?, email = ?, celular = ? WHERE id = ?', [
      '12345678900',
      'carla@gmail',
      '98888-7777',
      id,
    ]);
    const ficha = obterPaciente(b, id) as DadosPaciente;
    // A tela manda o CPF com a pontuação.
    const tela = { ...ficha, cpf: '123.456.789-00' };
    expect(() =>
      editarPaciente(b, id, { ...tela, profissao: 'Arquiteta e urbanista' }),
    ).not.toThrow();
    expect(() => editarPaciente(b, id, { ...tela, status: 'alta' })).not.toThrow();
    expect(obterPaciente(b, id)).toMatchObject({
      status: 'alta',
      cpf: '12345678900',
      email: 'carla@gmail',
      celular: '98888-7777',
    });
    // O que a psicóloga muda passa pela regra.
    const erros = (d: DadosPaciente) => {
      try {
        editarPaciente(b, id, d);
      } catch (e) {
        return Object.keys((e as ErroValidacao).erros);
      }
      return [];
    };
    expect(erros({ ...tela, cpf: '123.456.789-01' })).toEqual(['cpf']);
    expect(erros({ ...tela, email: 'carla@gmail.' })).toEqual(['email']);
    expect(erros({ ...tela, celular: '98888-7778' })).toEqual(['celular']);
  });

  it('CPF errado do app antigo pode ser apagado; CPF continua obrigatório no resto (nº 1 e nº 7)', () => {
    const sem = { ...DADOS, cpf: null };
    // Cadastro novo de brasileiro (ou sem nacionalidade) pede o CPF.
    expect(() => exigirCpf(sem)).toThrow(ErroValidacao);
    expect(() => exigirCpf({ ...sem, nacionalidade: 'Brasileira' })).toThrow(ErroValidacao);
    expect(() => exigirCpf({ ...sem, nacionalidade: 'Venezuelana' })).not.toThrow();
    // Apagar um CPF válido que já estava gravado: não.
    expect(() => exigirCpf(sem, '52998224725')).toThrow(ErroValidacao);
    // Apagar o CPF com os dígitos errados que veio do app antigo: sim.
    expect(() => exigirCpf(sem, '12345678900')).not.toThrow();
    // "Brasil" (o país, como o app antigo gravava) conta como brasileira.
    expect(() => exigirCpf({ ...sem, nacionalidade: 'Brasil' }, '52998224725')).toThrow(
      ErroValidacao,
    );
  });

  it('"Cadastrado em" é o dia do aparelho, não o do UTC (caça de bugs 1, nº 6)', () => {
    const tz = process.env.TZ;
    process.env.TZ = 'America/Sao_Paulo';
    try {
      const b = novo();
      // 22h30 de 31/10 em São Paulo já é 01/11 em UTC.
      const id = criarPaciente(b, DADOS, new Date('2026-11-01T01:30:00.000Z'));
      expect(obterPaciente(b, id)?.cadastrado_em).toBe('2026-10-31');
      // Os pacientes de exemplo também.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-01T01:30:00.000Z'));
      gravarExemplo(b, PACIENTES_EXEMPLO.slice(0, 1));
      expect(b.all('SELECT DISTINCT cadastrado_em FROM pacientes WHERE id <> ?', [id])).toEqual([
        { cadastrado_em: '2026-10-31' },
      ]);
    } finally {
      vi.useRealTimers();
      process.env.TZ = tz;
    }
  });

  it('recusa nascimento no futuro, mas não trava o que já veio gravado assim', () => {
    const b = novo();
    expect(() => criarPaciente(b, { ...DADOS, nascimento: '2999-01-01' })).toThrow(ErroValidacao);
    const id = criarPaciente(b, DADOS);
    b.run('UPDATE pacientes SET nascimento = ? WHERE id = ?', ['2999-01-01', id]);
    const ficha = obterPaciente(b, id) as DadosPaciente;
    expect(() =>
      editarPaciente(b, id, { ...ficha, profissao: 'Arquiteta e urbanista' }),
    ).not.toThrow();
    expect(() => editarPaciente(b, id, { ...ficha, nascimento: '2998-01-01' })).toThrow(
      ErroValidacao,
    );
  });

  it('não deixa dois pacientes com o mesmo CPF, nem com quem está na lixeira', () => {
    const b = novo();
    const id = criarPaciente(b, DADOS);
    const erroDe = (f: () => void) => {
      try {
        f();
      } catch (e) {
        return (e as ErroValidacao).erros?.cpf;
      }
      return undefined;
    };
    // Com ou sem pontuação, é o mesmo CPF.
    expect(
      erroDe(() => criarPaciente(b, { ...DADOS, nome: 'Outra Pessoa', cpf: '52998224725' })),
    ).toMatch(/^CPF já cadastrado para Renata Teste Sobral \(P\d+\)\.$/);
    const outro = criarPaciente(b, { ...DADOS, nome: 'Outra Pessoa', cpf: null });
    expect(erroDe(() => editarPaciente(b, outro, { ...DADOS, nome: 'Outra Pessoa' }))).toMatch(
      /^CPF já cadastrado/,
    );
    // O próprio paciente continua editável com o CPF dele.
    expect(erroDe(() => editarPaciente(b, id, { ...DADOS, profissao: 'Outra' }))).toBeUndefined();
    arquivarPaciente(b, id);
    expect(erroDe(() => criarPaciente(b, { ...DADOS, nome: 'Outra Pessoa' }))).toMatch(/lixeira/);
    expect(listarPacientes(b)).toHaveLength(1);
  });

  it('edita, inclusive o contato de emergência, e manda para a lixeira', () => {
    const b = novo();
    const id = criarPaciente(b, { ...DADOS, contato_nome: null, contato_telefone: null });
    editarPaciente(b, id, { ...DADOS, status: 'alta', contato_nome: 'Outro Contato' });
    const f = obterPaciente(b, id);
    expect(f?.status).toBe('alta');
    expect(f?.contato_nome).toBe('Outro Contato');
    editarPaciente(b, id, { ...DADOS, contato_nome: 'Mais Um' });
    expect(b.all('SELECT 1 FROM contatos_emergencia')).toHaveLength(1);

    arquivarPaciente(b, id);
    expect(obterPaciente(b, id)).toBeNull();
    expect(listarPacientes(b)).toEqual([]);
    // Nada é apagado de verdade.
    expect(b.all('SELECT 1 FROM pacientes')).toHaveLength(1);
  });
});

describe('sessões', () => {
  it('cria sem presença nem pagamento marcados, edita e marca paga em lote', () => {
    const b = novo();
    const p = criarPaciente(b, DADOS);
    const s1 = criarSessao(b, p, SESSAO);
    const s2 = criarSessao(b, p, { ...SESSAO, data: '2026-10-14' });
    let f = obterPaciente(b, p);
    expect(f?.sessoes.map((s) => s.data)).toEqual(['2026-10-21', '2026-10-14']);
    expect(f?.sessoes[0]).toMatchObject({ presenca: null, paga: null, observacoes: null });

    editarSessao(b, s1, { ...SESSAO, presenca: 'presente' });
    marcarPagas(b, [s1, s2], true);
    f = obterPaciente(b, p);
    expect(f?.sessoes.map((s) => [s.presenca, s.paga])).toEqual([
      ['presente', true],
      [null, true],
    ]);

    arquivarSessoes(b, [s2]);
    expect(obterPaciente(b, p)?.sessoes.map((s) => s.id)).toEqual([s1]);
  });

  it('recusa data e hora inválidas', () => {
    const b = novo();
    const p = criarPaciente(b, DADOS);
    expect(() => criarSessao(b, p, { ...SESSAO, data: '21/10/2026' })).toThrow('data');
    expect(() => criarSessao(b, p, { ...SESSAO, hora_inicio: '25:00' })).toThrow('Hora');
  });

  it('sessão online: guarda o convite, recebe o link do Meet e a edição sem os campos não mexe', () => {
    const b = novo();
    const p = criarPaciente(b, DADOS);
    const s = criarSessao(b, p, {
      ...SESSAO,
      online: true,
      link_reuniao: '',
      convite_email: 'renata@exemplo.com',
    });
    expect(obterPaciente(b, p)?.sessoes[0]).toMatchObject({
      online: true,
      link_reuniao: null,
      convite_email: 'renata@exemplo.com',
    });
    expect(guardarLinksReuniao(b, [{ sessaoId: s, link: 'https://meet.google.com/abc' }])).toBe(1);
    expect(guardarLinksReuniao(b, [{ sessaoId: s, link: 'https://meet.google.com/abc' }])).toBe(0);
    editarSessao(b, s, { ...SESSAO, presenca: 'presente' });
    expect(listarPacientes(b)[0]?.sessoes[0]).toMatchObject({
      online: true,
      link_reuniao: 'https://meet.google.com/abc',
    });
    // Voltou a ser presencial: o link e o convite saem juntos.
    editarSessao(b, s, { ...SESSAO, online: false, link_reuniao: 'x', convite_email: 'y' });
    expect(obterPaciente(b, p)?.sessoes[0]).toMatchObject({
      online: false,
      link_reuniao: null,
      convite_email: null,
    });
    expect(() =>
      criarSessao(b, p, { ...SESSAO, online: true, link_reuniao: 'meet.google.com/x' }),
    ).toThrow('https');
  });
});

describe('cadastro rápido: e-mail e celular obrigatórios na tela', () => {
  const base = { email: '', celular: '' } as unknown as DadosPaciente;
  const erros = (f: () => void) => {
    try {
      f();
      return {};
    } catch (e) {
      if (e instanceof ErroValidacao) return e.erros;
      throw e;
    }
  };

  it('paciente novo precisa dos dois', () => {
    expect(Object.keys(erros(() => exigirContato(base)))).toEqual(['email', 'celular']);
    expect(
      erros(() => exigirContato({ ...base, email: 'a@exemplo.com', celular: '(11) 98888-7777' })),
    ).toEqual({});
  });

  it('quem veio do app antigo sem e-mail e celular continua editável sem eles', () => {
    expect(erros(() => exigirContato(base, { email: null, celular: null }))).toEqual({});
  });

  it('quem tinha e apagou precisa preencher de novo', () => {
    expect(
      Object.keys(erros(() => exigirContato(base, { email: 'a@exemplo.com', celular: null }))),
    ).toEqual(['email']);
  });
});
