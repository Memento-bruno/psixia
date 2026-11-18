import { aplicarMigracoes, type Banco, inserir, schema, uuidv7, valor } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import {
  apagarDeVez,
  arquivarAnexo,
  avisoDeGuarda,
  cancelarPedidoExclusao,
  contarProtegidos,
  guardaDoPaciente,
  guardaPelaData,
  listarAnexos,
  listarPedidosExclusao,
  obterArquivoAnexo,
  obterConfigConformidade,
  obterConformidadePaciente,
  registrarOnline,
  registrarPedidoExclusao,
  salvarAnexo,
  salvarDestino,
  salvarEpsi,
  somarAnos,
} from './conformidade';
import { conteudoProntuario } from './exportarProntuario';
import { listarLixeira, restaurarDaLixeira } from './lixeira';
import { arquivarPaciente } from './pacientes';
import { arquivarSessoes } from './sessoes';

const ISO = '2026-11-06T12:00:00.000Z';

function banco(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

/** Paciente inventado com sessões nas datas dadas (cadastro antes de todas). */
function paciente(
  b: Banco,
  nome: string,
  datas: string[],
  extra: { evolucao?: string; cadastro?: string } = {},
): { id: string; sessoes: string[] } {
  const id = uuidv7();
  inserir(b, schema.pacientes, {
    id,
    criado_em: ISO,
    atualizado_em: ISO,
    codigo: `P${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`,
    nome,
    cpf: '52998224725',
    celular: '(20) 90000-1111',
    cadastrado_em: extra.cadastro ?? '2010-01-01',
  });
  const sessoes = datas.map((data) => {
    const s = uuidv7();
    inserir(b, schema.sessoes, {
      id: s,
      criado_em: ISO,
      atualizado_em: ISO,
      paciente_id: id,
      data,
      hora_inicio: '10:00',
      presenca: 'presente',
      evolucao: extra.evolucao ?? `Registro inventado de ${data}.`,
    });
    return s;
  });
  return { id, sessoes };
}

describe('guarda de 5 anos', () => {
  it('soma anos e cuida do 29 de fevereiro', () => {
    expect(somarAnos('2021-03-15', 5)).toBe('2026-03-15');
    expect(somarAnos('2024-02-29', 5)).toBe('2029-02-28');
    expect(guardaPelaData('2022-01-10', '2026-11-06')).toEqual({
      ultimoRegistro: '2022-01-10',
      guardaAte: '2027-01-10',
      protegido: true,
    });
    expect(guardaPelaData('2021-01-10', '2026-11-06').protegido).toBe(false);
    expect(guardaPelaData(null, '2026-11-06').protegido).toBe(false);
  });

  it('conta do último registro: sessões futuras não contam, anexos e documentos sim', () => {
    const b = banco();
    const p = paciente(b, 'Joana Inventada', ['2020-05-01', '2030-01-01']);
    expect(guardaDoPaciente(b, p.id, '2026-11-06')).toMatchObject({
      ultimoRegistro: '2020-05-01',
      protegido: false,
    });
    salvarAnexo(b, p.id, { titulo: 'Teste fictício', data: '2023-02-01', observacoes: null });
    expect(guardaDoPaciente(b, p.id, '2026-11-06')).toMatchObject({
      ultimoRegistro: '2023-02-01',
      guardaAte: '2028-02-01',
      protegido: true,
    });
  });

  it('avisa antes de apagar só quando é registro dentro do prazo', () => {
    const b = banco();
    const recente = paciente(b, 'Ana Recente', ['2026-10-01']);
    const antigo = paciente(b, 'Beto Antigo', ['2019-04-01']);
    expect(avisoDeGuarda(b, { pacienteId: recente.id }, '2026-11-06')).toEqual([
      { nome: 'Ana Recente', ultimoRegistro: '2026-10-01', guardaAte: '2031-10-01' },
    ]);
    expect(avisoDeGuarda(b, { pacienteId: antigo.id }, '2026-11-06')).toEqual([]);
    // Um horário futuro, vazio, não é registro: desmarcar não avisa.
    const futura = uuidv7();
    inserir(b, schema.sessoes, {
      id: futura,
      criado_em: ISO,
      atualizado_em: ISO,
      paciente_id: recente.id,
      data: '2026-12-01',
    });
    expect(avisoDeGuarda(b, { sessaoIds: [futura] }, '2026-11-06')).toEqual([]);
    expect(avisoDeGuarda(b, { sessaoIds: recente.sessoes }, '2026-11-06')).toHaveLength(1);
    expect(contarProtegidos(b, '2026-11-06')).toBe(1);
  });
});

describe('pedido de exclusão (LGPD)', () => {
  it('marca a data a partir da qual pode apagar e lembra quando chega', () => {
    const b = banco();
    const p = paciente(b, 'Clara Pedido', ['2024-03-10']);
    const pedido = registrarPedidoExclusao(b, p.id, '2026-11-01', '2026-11-06');
    expect(pedido).toEqual({ pedidoEm: '2026-11-01', aPartirDe: '2029-03-10' });
    expect(obterConformidadePaciente(b, p.id, '2026-11-06').pedido).toEqual(pedido);
    expect(listarPedidosExclusao(b, '2026-11-06')[0]).toMatchObject({ liberado: false });
    expect(listarPedidosExclusao(b, '2029-03-10')[0]).toMatchObject({ liberado: true });
    cancelarPedidoExclusao(b, p.id);
    expect(listarPedidosExclusao(b, '2026-11-06')).toEqual([]);
  });

  it('sem guarda pendente, pode apagar desde o pedido', () => {
    const b = banco();
    const p = paciente(b, 'Davi Antigo', ['2018-01-10']);
    expect(registrarPedidoExclusao(b, p.id, '2026-11-02', '2026-11-06').aPartirDe).toBe(
      '2026-11-02',
    );
    expect(() => registrarPedidoExclusao(b, p.id, '2026-12-01', '2026-11-06')).toThrow(/depois/);
  });
});

describe('atendimento online e configurações', () => {
  it('guarda a justificativa e o consentimento do responsável', () => {
    const b = banco();
    const p = paciente(b, 'Eva Online', ['2026-10-01']);
    expect(() => registrarOnline(b, p.id, { justificativa: '  ', responsavel: false })).toThrow();
    registrarOnline(b, p.id, { justificativa: 'Mora em outra cidade.', responsavel: true });
    expect(obterConformidadePaciente(b, p.id, '2026-11-06').online).toMatchObject({
      justificativa: 'Mora em outra cidade.',
      responsavel: true,
    });
    // O pedido de exclusão não apaga o registro do online (e vice-versa).
    registrarPedidoExclusao(b, p.id, '2026-11-06', '2026-11-06');
    expect(obterConformidadePaciente(b, p.id, '2026-11-06').online?.justificativa).toBe(
      'Mora em outra cidade.',
    );
  });

  it('e-Psi e destino dos arquivos ficam nas configurações', () => {
    const b = banco();
    salvarEpsi(b, { numero: ' 123456 ', validade: '2027-05-01' });
    expect(() =>
      salvarDestino(b, { nome: 'Fulana', crp: '', telefone: null, email: null }),
    ).toThrow();
    salvarDestino(b, { nome: 'Colega Fictícia', crp: '06/000000', telefone: null, email: ' ' });
    expect(obterConfigConformidade(b)).toEqual({
      epsi: { numero: '123456', validade: '2027-05-01' },
      destino: { nome: 'Colega Fictícia', crp: '06/000000', telefone: null, email: null },
    });
    salvarEpsi(b, null);
    expect(obterConfigConformidade(b).epsi).toBeNull();
  });
});

describe('pasta restrita', () => {
  it('guarda o anexo, devolve o arquivo e vai para a lixeira', () => {
    const b = banco();
    const p = paciente(b, 'Fábio Teste', ['2026-10-01']);
    const bytes = new Uint8Array([37, 80, 68, 70]);
    const id = salvarAnexo(b, p.id, {
      titulo: 'Resultado fictício',
      data: '2026-10-02',
      observacoes: 'Só exemplo.',
      arquivo: { nome: 'resultado.pdf', mime: 'application/pdf', bytes },
    });
    expect(listarAnexos(b, p.id)).toEqual([
      expect.objectContaining({ id, titulo: 'Resultado fictício', tamanho: 4 }),
    ]);
    expect(obterArquivoAnexo(b, id)?.bytes).toEqual(bytes);
    salvarAnexo(b, p.id, { titulo: 'Renomeado', data: null, observacoes: null }, id);
    expect(obterArquivoAnexo(b, id)?.nome).toBe('resultado.pdf');
    expect(() =>
      salvarAnexo(b, p.id, {
        titulo: 'Grande',
        data: null,
        observacoes: null,
        arquivo: { nome: 'x', mime: 'x', bytes: new Uint8Array(5 * 1024 * 1024) },
      }),
    ).toThrow(/grande/);
    arquivarAnexo(b, id);
    expect(listarAnexos(b, p.id)).toEqual([]);
    const [item] = listarLixeira(b, '2026-11-06');
    expect(item).toMatchObject({ tipo: 'anexo', guardaAte: '2031-10-01' });
    restaurarDaLixeira(b, { tipo: 'anexo', id });
    expect(listarAnexos(b, p.id)).toHaveLength(1);
  });
});

describe('apagar de vez', () => {
  it('na guarda, só apaga com a confirmação explícita; limpa o texto e some da lixeira', () => {
    const b = banco();
    const recente = paciente(b, 'Gabi Recente', ['2026-09-01'], { evolucao: 'Texto secreto' });
    const antigo = paciente(b, 'Hugo Antigo', ['2019-09-01'], { evolucao: 'Outro texto' });
    arquivarPaciente(b, recente.id);
    arquivarPaciente(b, antigo.id);
    const itens = listarLixeira(b, '2026-11-06');
    expect(itens.find((i) => i.id === recente.id)?.guardaAte).toBe('2031-09-01');
    expect(itens.find((i) => i.id === antigo.id)?.guardaAte).toBeNull();

    const r = apagarDeVez(b, itens, { mesmoNaGuarda: false }, '2026-11-06');
    expect(r).toEqual({ apagados: 1, mantidosNaGuarda: 1 });
    expect(listarLixeira(b, '2026-11-06').map((i) => i.id)).toEqual([recente.id]);
    expect(valor(b, 'SELECT nome FROM pacientes WHERE id = ?', [antigo.id])).toBe(
      'Registro apagado',
    );
    expect(valor(b, "SELECT count(*) FROM sessoes WHERE evolucao = 'Outro texto'")).toBe(0);
    expect(valor(b, 'SELECT cpf FROM pacientes WHERE id = ?', [antigo.id])).toBeNull();

    expect(
      apagarDeVez(b, [{ tipo: 'paciente', id: recente.id }], { mesmoNaGuarda: true }, '2026-11-06'),
    ).toEqual({ apagados: 1, mantidosNaGuarda: 0 });
    expect(listarLixeira(b, '2026-11-06')).toEqual([]);
    expect(valor(b, "SELECT count(*) FROM sessoes WHERE evolucao = 'Texto secreto'")).toBe(0);
  });

  it('não apaga o que não está na lixeira', () => {
    const b = banco();
    const p = paciente(b, 'Iara Ativa', ['2015-01-01']);
    expect(
      apagarDeVez(b, [{ tipo: 'paciente', id: p.id }], { mesmoNaGuarda: true }, '2026-11-06'),
    ).toEqual({ apagados: 0, mantidosNaGuarda: 0 });
    arquivarSessoes(b, p.sessoes);
    expect(
      apagarDeVez(
        b,
        [{ tipo: 'sessao', id: p.sessoes[0] ?? '' }],
        { mesmoNaGuarda: false },
        '2026-11-06',
      ),
    ).toEqual({ apagados: 1, mantidosNaGuarda: 0 });
    expect(valor(b, 'SELECT nome FROM pacientes WHERE id = ?', [p.id])).toBe('Iara Ativa');
  });
});

describe('exportar o prontuário', () => {
  it('traz identificação, evoluções e encerramento; a pasta restrita só se pedir', () => {
    const b = banco();
    const p = paciente(b, 'Júlia Exporta', ['2026-08-01', '2026-09-01', '2027-01-01']);
    salvarAnexo(b, p.id, { titulo: 'Teste fictício', data: '2026-08-15', observacoes: 'Nota' });
    const sem = conteudoProntuario(
      b,
      p.id,
      { finalidade: 'paciente', incluirRestrita: false, incluirSensiveis: false },
      '2026-11-06',
    );
    expect(sem.secoes.map((s) => s.titulo)).toEqual([
      'Identificação',
      'Demanda e avaliação inicial',
      'Evolução das sessões',
      'Documentos emitidos',
      'Encerramento e encaminhamento',
    ]);
    expect(sem.restritosOmitidos).toBe(1);
    const evolucoes = sem.secoes[2]?.itens ?? [];
    // A sessão futura não entra; a ordem é da primeira para a última.
    expect(evolucoes.map((i) => i.pergunta.slice(0, 10))).toEqual(['01/08/2026', '01/09/2026']);
    expect(sem.sobre).toMatch(/entregue ao paciente/);
    const com = conteudoProntuario(
      b,
      p.id,
      { finalidade: 'transferencia', incluirRestrita: true, incluirSensiveis: false },
      '2026-11-06',
    );
    expect(com.secoes.some((s) => s.titulo.startsWith('Pasta restrita'))).toBe(true);
    expect(com.restritosOmitidos).toBe(0);
    expect(JSON.stringify(com)).toContain('2031-09-01'.split('-').reverse().join('/'));
  });
});
