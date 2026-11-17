// Grupo F (06/11): lista de espera, autorizações dos convênios, preferências do atendimento e a
// sessão confirmada, no banco e no outro aparelho. Só dados INVENTADOS.

import { REGRAS_RESERVA_PADRAO } from '@psixia/core';
import { prontoCaixa } from '@psixia/crypto/caixa';
import { aplicarMigracoes, type Banco, valor } from '@psixia/db';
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
import { excluirAutorizacao, listarAutorizacoes, salvarAutorizacao } from './autorizacoes';
import { obterCampanhas } from './campanhas';
import { listarPacientes } from './consultas';
import { listarConvenios, salvarConvenio } from './convenios';
import {
  type DadosEspera,
  excluirEspera,
  listarEspera,
  marcarAvisado,
  resolverEspera,
  salvarEspera,
} from './listaEspera';
import { criarPaciente, type DadosPaciente, ErroValidacao } from './pacientes';
import {
  CHAVE_PREFERENCIAS,
  obterPreferencias,
  salvarPreferencias,
} from './preferenciasAtendimento';
import { criarSessao, marcarConfirmada, marcarPresenca } from './sessoes';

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
  valor_sessao_centavos: 15000,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

const ESPERA: DadosEspera = {
  pacienteId: null,
  nome: '  Pessoa   Inventada ',
  celular: '(11) 98888-7777',
  email: null,
  dias: [3, 1, 1],
  turnos: ['tarde'],
  prioridade: 'alta',
  observacao: ' indicada por outra paciente ',
  entrada: '2026-11-01',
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

describe('lista de espera', () => {
  it('grava, limpa, avisa, resolve e apaga', () => {
    const b = novo();
    const id = salvarEspera(b, null, ESPERA);
    expect(listarEspera(b)).toEqual([
      {
        id,
        pacienteId: null,
        nome: 'Pessoa Inventada',
        celular: '(11) 98888-7777',
        email: null,
        dias: [1, 3],
        turnos: ['tarde'],
        prioridade: 'alta',
        observacao: 'indicada por outra paciente',
        entrada: '2026-11-01',
        avisadoEm: null,
        resolvidoEm: null,
      },
    ]);
    marcarAvisado(b, id, '2026-11-05');
    const paciente = criarPaciente(b, PACIENTE);
    resolverEspera(b, id, '2026-11-06', paciente);
    expect(listarEspera(b)[0]).toMatchObject({
      avisadoEm: '2026-11-05',
      resolvidoEm: '2026-11-06',
      pacienteId: paciente,
    });
    resolverEspera(b, id, null);
    expect(listarEspera(b)[0]?.resolvidoEm).toBeNull();
    excluirEspera(b, id);
    expect(listarEspera(b)).toEqual([]);
  });

  it('pessoa nova precisa de um contato', () => {
    const b = novo();
    expect(
      erroDe(() => salvarEspera(b, null, { ...ESPERA, nome: ' ', celular: null, entrada: 'x' })),
    ).toEqual({
      nome: 'Digite o nome.',
      celular: expect.stringMatching(/celular ou e-mail/),
      entrada: expect.any(String),
    });
    expect(erroDe(() => salvarEspera(b, null, { ...ESPERA, email: 'sem-arroba' })).email).toBe(
      'E-mail inválido.',
    );
  });

  it('apagar os dados de pacientes esvazia a lista de espera e as autorizações', () => {
    const b = novo();
    salvarEspera(b, null, ESPERA);
    expect(listarEspera(b)).toHaveLength(1);
    apagarDadosDePacientes(b);
    expect(listarEspera(b)).toEqual([]);
  });
});

describe('autorizações do convênio', () => {
  it('grava, confere e apaga', () => {
    const b = novo();
    const conv = salvarConvenio(b, null, {
      nome: 'Convênio Inventado',
      tipo: 'convenio',
      mensalidade_centavos: null,
      desconto_percentual: null,
      inicio: '2026-01-01',
      fim: null,
      registro_ans: '123.456',
      codigo_prestador: ' 9876 ',
    });
    expect(listarConvenios(b)[0]).toMatchObject({
      registro_ans: '123456',
      codigo_prestador: '9876',
    });
    expect(
      erroDe(() =>
        salvarConvenio(b, conv, {
          nome: 'Convênio Inventado',
          tipo: 'convenio',
          mensalidade_centavos: null,
          desconto_percentual: null,
          inicio: '2026-01-01',
          fim: null,
          registro_ans: '12',
        }),
      ).registro_ans,
    ).toMatch(/6 números/);
    const p = criarPaciente(b, { ...PACIENTE, tipo: 'convenio', convenio_id: conv });
    const dados = {
      pacienteId: p,
      convenioId: conv,
      numeroGuia: ' 555 ',
      senha: 'ABC',
      carteira: '0001',
      sessoesAutorizadas: 10,
      inicio: '2026-11-01',
      validade: '2026-12-31',
      codigoProcedimento: '50000470',
      valorCentavos: 9000,
      observacao: null,
    };
    const id = salvarAutorizacao(b, null, dados);
    expect(listarAutorizacoes(b, p)).toEqual([{ id, ...dados, numeroGuia: '555' }]);
    expect(
      erroDe(() =>
        salvarAutorizacao(b, null, {
          ...dados,
          sessoesAutorizadas: 0,
          validade: '2026-10-01',
          codigoProcedimento: '123',
        }),
      ),
    ).toEqual({
      sessoesAutorizadas: expect.any(String),
      validade: 'A validade é antes do início.',
      codigoProcedimento: 'O código TUSS tem 8 números.',
    });
    salvarAutorizacao(b, id, { ...dados, sessoesAutorizadas: 12 });
    expect(listarAutorizacoes(b)[0]?.sessoesAutorizadas).toBe(12);
    excluirAutorizacao(b, id);
    expect(listarAutorizacoes(b)).toEqual([]);
  });
});

describe('preferências do atendimento', () => {
  it('guarda o link, o horário, a chave Pix e os compromissos convertidos', () => {
    const b = novo();
    expect(obterPreferencias(b)).toEqual({
      linkAgendamento: null,
      horario: null,
      chavePix: null,
      convertidos: [],
    });
    expect(
      erroDe(() => salvarPreferencias(b, { linkAgendamento: 'calendar.app.google/x' }))
        .linkAgendamento,
    ).toMatch(/https/);
    const semana = Array.from({ length: 7 }, () => [] as { de: string; ate: string }[]);
    semana[1] = [
      { de: '08:00', ate: '12:00' },
      { de: '11:00', ate: '13:00' },
    ];
    const horario = { semana, excecoes: [], regras: { ...REGRAS_RESERVA_PADRAO } };
    expect(erroDe(() => salvarPreferencias(b, { horario }))['horario.semana.1']).toMatch(
      /sobrepõem/,
    );
    // A virada da meia-noite agora é aceita (antes: "o fim é antes do começo").
    semana[1] = [
      { de: '08:00', ate: '10:00' },
      { de: '20:00', ate: '02:00' },
    ];
    salvarPreferencias(b, {
      linkAgendamento: ' https://calendar.app.google/exemplo ',
      horario,
    });
    salvarPreferencias(b, { chavePix: 'consultorio@exemplo.com', convertidos: ['a/1'] });
    salvarPreferencias(b, { convertidos: ['a/2', 'a/1'] });
    expect(obterPreferencias(b)).toEqual({
      linkAgendamento: 'https://calendar.app.google/exemplo',
      horario,
      chavePix: 'consultorio@exemplo.com',
      convertidos: ['a/1', 'a/2'],
    });
    // O link chega às campanhas, para {link_agendamento}.
    expect(obterCampanhas(b).linkAgendamento).toBe('https://calendar.app.google/exemplo');
    salvarPreferencias(b, { horario: null });
    expect(obterPreferencias(b).horario).toBeNull();
  });

  it('o horário antigo (um período só) vira o novo sem perder nada', () => {
    const b = novo();
    const iso = new Date().toISOString();
    // Como os aparelhos gravavam antes de 15/11.
    b.run(
      `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)`,
      [
        'pref-antiga',
        iso,
        iso,
        CHAVE_PREFERENCIAS,
        JSON.stringify({
          linkAgendamento: null,
          expediente: { dias: [5, 1], de: '08:00', ate: '18:00' },
          chavePix: 'pix@exemplo.com',
          convertidos: [],
        }),
      ],
    );
    const lido = obterPreferencias(b).horario;
    expect(lido?.semana.map((ps) => ps.map((p) => `${p.de}-${p.ate}`))).toEqual([
      [],
      ['08:00-18:00'],
      [],
      [],
      [],
      ['08:00-18:00'],
      [],
    ]);
    expect(lido?.regras).toEqual(REGRAS_RESERVA_PADRAO);
    // Gravar outra coisa grava o horário já no formato novo.
    salvarPreferencias(b, { chavePix: 'outra@exemplo.com' });
    const guardado = JSON.parse(
      valor<string>(b, 'SELECT valor FROM configuracoes WHERE chave = ?', [CHAVE_PREFERENCIAS]) ??
        '{}',
    );
    expect(guardado.expediente).toBeUndefined();
    expect(guardado.horario).toEqual(lido);
  });
});

describe('sessão confirmada', () => {
  it('marca e desfaz só na sessão a marcar', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const base = {
      hora_inicio: '14:00',
      duracao_min: 50,
      presenca: null,
      paga: null,
      valor_centavos: 15000,
      objetivo: null,
      evolucao: null,
      observacoes: null,
    };
    const a = criarSessao(b, p, { ...base, data: '2026-11-10' });
    const c = criarSessao(b, p, { ...base, data: '2026-11-11' });
    marcarConfirmada(b, [a, c], true, new Date('2026-11-06T12:00:00Z'));
    const confirmadas = () =>
      listarPacientes(b)[0]?.sessoes.map((s) => s.confirmada_em ?? null) ?? [];
    expect(confirmadas()).toEqual(['2026-11-06T12:00:00.000Z', '2026-11-06T12:00:00.000Z']);
    marcarConfirmada(b, [c], false);
    expect(confirmadas()).toEqual(['2026-11-06T12:00:00.000Z', null]);
    // Depois de marcada a presença, a confirmação não muda mais.
    marcarPresenca(b, [a], 'presente');
    marcarConfirmada(b, [a], false);
    expect(confirmadas()[0]).toBe('2026-11-06T12:00:00.000Z');
  });
});

describe('em dois aparelhos', () => {
  it('a lista de espera, as autorizações e a confirmação chegam ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');

    const conv = salvarConvenio(pc.banco, null, {
      nome: 'Convênio Inventado',
      tipo: 'convenio',
      mensalidade_centavos: null,
      desconto_percentual: null,
      inicio: '2026-01-01',
      fim: null,
      registro_ans: '123456',
    });
    const p = criarPaciente(pc.banco, { ...PACIENTE, tipo: 'convenio', convenio_id: conv });
    const s = criarSessao(pc.banco, p, {
      data: '2026-11-10',
      hora_inicio: '14:00',
      duracao_min: 50,
      presenca: null,
      paga: null,
      valor_centavos: 15000,
      objetivo: null,
      evolucao: null,
      observacoes: null,
    });
    marcarConfirmada(pc.banco, [s], true);
    salvarAutorizacao(pc.banco, null, {
      pacienteId: p,
      convenioId: conv,
      numeroGuia: '1',
      senha: null,
      carteira: '0001',
      sessoesAutorizadas: 4,
      inicio: '2026-11-01',
      validade: null,
      codigoProcedimento: null,
      valorCentavos: null,
      observacao: null,
    });
    cel.relogio.ms += 1000;
    salvarEspera(cel.banco, null, ESPERA);

    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(listarEspera(pc.banco).map((e) => e.nome)).toEqual(['Pessoa Inventada']);
    expect(listarAutorizacoes(cel.banco).map((a) => a.carteira)).toEqual(['0001']);
    expect(listarPacientes(cel.banco)[0]?.sessoes[0]?.confirmada_em).toBeTruthy();
    expect(listarConvenios(cel.banco)[0]?.registro_ans).toBe('123456');
  });
});
