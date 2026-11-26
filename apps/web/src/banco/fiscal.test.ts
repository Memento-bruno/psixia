// Grupo fiscal (06/11): data do pagamento, quem paga, pacotes com parcelas, Pix e a marca de
// lançado no Receita Saúde, gravados no banco e levados ao outro aparelho. Pessoas INVENTADAS.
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
import { dividas, historicoMensal, indicadores } from '../app/analises';
import { pagamentosDoMes } from '../app/fiscal';
import { devedoresPainel } from '../app/painel';
import { listarPacientes } from './consultas';
import { exportarPlanilha } from './exportar';
import { definirDataPagamento, marcarLancadoReceitaSaude, marcarNfseEmitida } from './fiscal';
import {
  criarPaciente,
  type DadosPaciente,
  ErroValidacao,
  editarPaciente,
  obterPaciente,
} from './pacientes';
import {
  apagarPacote,
  criarPacote,
  encerrarPacote,
  listarPacotes,
  marcarParcelas,
  type NovoPacote,
} from './pacotes';
import { obterPix, salvarPix } from './profissional';
import {
  arquivarSessoes,
  criarSessao,
  type DadosSessao,
  editarSessao,
  marcarPagas,
  marcarPresenca,
} from './sessoes';

beforeAll(prontoCaixa);

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

const PACIENTE: DadosPaciente = {
  nome: 'Criança Inventada',
  nascimento: null,
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: null,
  nacionalidade: null,
  naturalidade: null,
  cpf: '111.444.777-35',
  email: null,
  celular: null,
  valor_sessao_centavos: 15000,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

const sessao = (data: string, o: Partial<DadosSessao> = {}): DadosSessao => ({
  data,
  hora_inicio: '10:00',
  duracao_min: 50,
  presenca: null,
  paga: null,
  valor_centavos: 15000,
  objetivo: null,
  evolucao: null,
  observacoes: null,
  ...o,
});

const PACOTE: NovoPacote = {
  tipo: 'sessoes',
  descricao: null,
  sessoes_total: 3,
  meses: null,
  inicio: '2026-10-01',
  valor_total_centavos: 40000,
  parcelas: 2,
  primeiro_vencimento: '2026-10-05',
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

describe('data do pagamento', () => {
  it('marcar paga grava hoje (ou a data escolhida); desmarcar apaga; editar corrige', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const s = criarSessao(b, p, sessao('2026-10-01'));
    marcarPagas(b, [s], true, new Date('2026-10-07T15:00:00'));
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-07');
    // Marcar de novo não troca a data que já tinha.
    marcarPagas(b, [s], true, new Date('2026-10-20T15:00:00'));
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-07');
    marcarPagas(b, [s], false);
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBeNull();
    marcarPagas(b, [s], true, new Date(), '2026-10-03');
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-03');
    editarSessao(b, s, sessao('2026-10-01', { paga: true, pago_em: '2026-10-04' }));
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-04');
    definirDataPagamento(b, { sessoes: [s], parcelas: [] }, '2026-10-02');
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-02');
  });

  it('sessão nova já paga nasce com a data de hoje', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    criarSessao(b, p, sessao('2026-10-01', { paga: true }), new Date('2026-10-01T12:00:00'));
    expect(obterPaciente(b, p)?.sessoes[0]?.pago_em).toBe('2026-10-01');
  });
});

describe('quem paga', () => {
  it('grava o nome e o CPF do responsável e confere o CPF', () => {
    const b = novo();
    const p = criarPaciente(b, {
      ...PACIENTE,
      pagador_nome: 'Mãe Inventada',
      pagador_cpf: '390.533.447-05',
    });
    expect(obterPaciente(b, p)).toMatchObject({
      pagador_nome: 'Mãe Inventada',
      pagador_cpf: '39053344705',
    });
    expect(listarPacientes(b)[0]).toMatchObject({ pagador_cpf: '39053344705' });
    expect(
      erroDe(() => editarPaciente(b, p, { ...PACIENTE, pagador_cpf: '123.456.789-00' }))
        .pagador_cpf,
    ).toMatch(/inválido/);
    expect(
      erroDe(() => editarPaciente(b, p, { ...PACIENTE, pagador_cpf: PACIENTE.cpf })).pagador_cpf,
    ).toMatch(/próprio paciente/);
    // Quem grava sem conhecer o campo (a planilha) não apaga o responsável.
    editarPaciente(b, p, PACIENTE);
    expect(obterPaciente(b, p)?.pagador_cpf).toBe('39053344705');
  });
});

describe('pacotes', () => {
  it('cria as parcelas, as sessões consomem o pacote e o saldo acompanha', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const antes = criarSessao(b, p, sessao('2026-09-28', { presenca: 'presente', paga: true }));
    const s1 = criarSessao(b, p, sessao('2026-10-02', { presenca: 'presente' }));
    criarPacote(b, p, PACOTE);
    const s2 = criarSessao(b, p, sessao('2026-10-09'));
    const s3 = criarSessao(b, p, sessao('2026-10-16'));
    const s4 = criarSessao(b, p, sessao('2026-10-23'));
    const [pac] = listarPacotes(b, p);
    expect(pac?.parcelas.map((x) => [x.vencimento, x.valor_centavos])).toEqual([
      ['2026-10-05', 20000],
      ['2026-11-05', 20000],
    ]);
    expect(pac?.sessoes.map((s) => s.id)).toEqual([s1, s2, s3]);
    const ficha = obterPaciente(b, p);
    expect(ficha?.sessoes.find((s) => s.id === antes)?.pacote_id).toBeNull();
    expect(ficha?.sessoes.find((s) => s.id === s4)?.pacote_id).toBeNull();

    // Falta justificada libera a vaga para a próxima; a lixeira também.
    marcarPresenca(b, [s2], 'falta_justificada');
    expect(listarPacotes(b, p)[0]?.sessoes.map((s) => s.id)).toEqual([s1, s3, s4]);
    arquivarSessoes(b, [s3]);
    expect(listarPacotes(b, p)[0]?.sessoes.map((s) => s.id)).toEqual([s1, s4]);

    // Encerrado: não pega mais nenhuma.
    encerrarPacote(b, pac?.id ?? '', true);
    criarSessao(b, p, sessao('2026-10-30'));
    expect(listarPacotes(b, p)[0]?.sessoes).toHaveLength(2);

    // Apagado: as sessões voltam a valer sozinhas.
    apagarPacote(b, pac?.id ?? '');
    expect(listarPacotes(b, p)).toEqual([]);
    expect(obterPaciente(b, p)?.sessoes.every((s) => !s.pacote_id)).toBe(true);
  });

  it('a receita do pacote vem das parcelas, sem contar as sessões de novo', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    criarPacote(b, p, PACOTE);
    const ids = ['2026-10-02', '2026-10-09'].map((d) =>
      criarSessao(b, p, sessao(d, { presenca: 'presente' })),
    );
    // Marcar como paga uma sessão que já está no pacote não a tira dele.
    marcarPagas(b, ids, true);
    const [pac] = listarPacotes(b, p);
    expect(pac?.sessoes).toHaveLength(2);
    marcarParcelas(b, [pac?.parcelas[0]?.id ?? ''], true, new Date('2026-10-06T12:00:00'));
    const ind = indicadores(listarPacientes(b), null, (d) => !!d?.startsWith('2026-10'));
    // Só a 1ª parcela (paga); as sessões do pacote não somam os R$ 150,00 de cada uma.
    expect(ind.recebidoCentavos).toBe(20000);
    expect(ind.aReceberCentavos).toBe(0);
    expect(ind.sessoes).toBe(2);
    // Um recibo por pagamento: a parcela, com a data em que foi paga.
    const pg = pagamentosDoMes(listarPacientes(b), '2026-10');
    expect(pg.map((x) => [x.data, x.valorCentavos, x.parcela?.numero])).toEqual([
      ['2026-10-06', 20000, 1],
    ]);
  });

  it('parcela paga antes de vencer fica fora do Total; a vencida em aberto entra no Devendo e na planilha do mês', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    criarPacote(b, p, PACOTE);
    const s1 = criarSessao(b, p, sessao('2026-10-02', { presenca: 'presente' }));
    const [pac] = listarPacotes(b, p);
    // A 2ª parcela vence em 05/11 e foi paga adiantada; "hoje" é 20/10.
    marcarParcelas(b, [pac?.parcelas[1]?.id ?? ''], true, new Date('2026-10-20T12:00:00'));
    const hoje = '2026-10-20';
    const ps = listarPacientes(b);
    const ano = indicadores(ps, null, (d) => !!d?.startsWith('2026'), hoje);
    const meses = historicoMensal(ps, null, hoje);
    // O Total do ano é a soma dos meses que a tabela mostra (até o mês de hoje).
    expect(ano.recebidoCentavos).toBe(meses.reduce((t, m) => t + m.recebidoCentavos, 0));
    expect(ano.faturadoCentavos).toBe(meses.reduce((t, m) => t + m.faturadoCentavos, 0));
    expect(ano.recebidoCentavos).toBe(0);
    expect(ano.aReceberCentavos).toBe(20000);
    expect(ano.adiantadoCentavos).toBe(20000);
    // O Devendo do Início bate com o "Total a receber" do Financeiro (a 1ª parcela, vencida).
    const painel = devedoresPainel(ps, { ano: null, mes: null, pacienteId: null }, hoje);
    const fin = dividas(ps, hoje).devedores;
    expect(painel.map((d) => d.centavos)).toEqual([20000]);
    expect(painel.map((d) => d.centavos)).toEqual(fin.map((d) => d.centavos));
    // A planilha do mês para a contabilidade conta como a linha do mês no Financeiro: a sessão
    // do pacote não soma, a parcela vencida entra, e a sessão de depois de hoje fica de fora.
    criarSessao(b, p, sessao('2026-10-30', { paga: true }));
    const csv = exportarPlanilha(b, 'contabilidade', { ano: '2026', mes: '10' }, hoje).csv;
    expect(csv).toContain('02/10/2026;Criança Inventada;111.444.777-35;Presente;No pacote;\r\n');
    expect(csv).toContain(
      '05/10/2026;Criança Inventada;111.444.777-35;Parcela 1/2 do pacote;A receber;200,00',
    );
    expect(csv).not.toContain('30/10/2026');
    expect(csv).toContain('Total recebido;;;;;0,00');
    expect(csv).toContain('Total a receber;;;;;200,00');
    expect(s1).toBeTruthy();
  });

  it('recusa pacote sem valor ou sem sessões', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const e = erroDe(() =>
      criarPacote(b, p, { ...PACOTE, sessoes_total: 0, valor_total_centavos: 0 }),
    );
    expect(Object.keys(e).sort()).toEqual(['sessoes_total', 'valor']);
  });
});

describe('Receita Saúde', () => {
  it('sessões pagas no mesmo dia viram um pagamento; a marca de lançado vale para todas', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const a = criarSessao(b, p, sessao('2026-10-02', { presenca: 'presente' }));
    const c = criarSessao(b, p, sessao('2026-10-09', { presenca: 'presente' }));
    const d = criarSessao(b, p, sessao('2026-10-16', { presenca: 'presente' }));
    marcarPagas(b, [a, c], true, new Date(), '2026-10-10');
    marcarPagas(b, [d], true, new Date(), '2026-11-01');
    const pg = pagamentosDoMes(listarPacientes(b), '2026-10');
    expect(pg).toHaveLength(1);
    expect(pg[0]).toMatchObject({ data: '2026-10-10', valorCentavos: 30000, lancadoEm: null });
    expect(pg[0]?.descricao).toBe('Sessões de psicologia em 02/10 e 09/10/2026');
    marcarLancadoReceitaSaude(b, pg[0]?.ids ?? { sessoes: [], parcelas: [] }, '2026-11-02');
    expect(pagamentosDoMes(listarPacientes(b), '2026-10')[0]?.lancadoEm).toBe('2026-11-02');
  });
});

describe('NFS-e emitida', () => {
  it('marca com o número em todas as partes do pagamento, recusa letras e desmarca', () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    const a = criarSessao(b, p, sessao('2026-10-02', { presenca: 'presente' }));
    const c = criarSessao(b, p, sessao('2026-10-09', { presenca: 'presente' }));
    marcarPagas(b, [a, c], true, new Date(), '2026-10-10');
    criarPacote(b, p, { ...PACOTE, inicio: '2026-11-01', primeiro_vencimento: '2026-11-05' });
    const parcela = listarPacotes(b, p)[0]?.parcelas[0];
    marcarParcelas(b, [parcela?.id ?? ''], true, new Date(), '2026-10-05');
    const mes = () => pagamentosDoMes(listarPacientes(b), '2026-10');
    const [pgParcela, pgSessoes] = mes();
    expect(pgSessoes?.nfse).toBeNull();
    expect(() =>
      marcarNfseEmitida(b, pgSessoes?.ids ?? { sessoes: [], parcelas: [] }, 'abc', '2026-11-03'),
    ).toThrow(/algarismos/);
    marcarNfseEmitida(b, pgSessoes?.ids ?? { sessoes: [], parcelas: [] }, ' 1.234 ', '2026-11-03');
    marcarNfseEmitida(b, pgParcela?.ids ?? { sessoes: [], parcelas: [] }, '1235', '2026-11-04');
    expect(mes().map((x) => x.nfse)).toEqual([
      { numero: '1235', em: '2026-11-04' },
      { numero: '1234', em: '2026-11-03' },
    ]);
    marcarNfseEmitida(b, pgSessoes?.ids ?? { sessoes: [], parcelas: [] }, null, '2026-11-05');
    expect(mes()[1]?.nfse).toBeNull();
  });

  it('o número chega ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    const p = criarPaciente(pc.banco, PACIENTE);
    const s = criarSessao(pc.banco, p, sessao('2026-09-20', { presenca: 'presente' }));
    marcarPagas(pc.banco, [s], true, new Date(), '2026-09-21');
    await sincronizarTodos([pc, cel]);
    marcarNfseEmitida(pc.banco, { sessoes: [s], parcelas: [] }, '987', '2026-10-01');
    await sincronizarTodos([pc, cel]);
    expect(pagamentosDoMes(listarPacientes(cel.banco), '2026-09')[0]?.nfse).toEqual({
      numero: '987',
      em: '2026-10-01',
    });
  });
});

describe('Pix', () => {
  it('confere a chave e guarda com os dados profissionais', () => {
    const b = novo();
    expect(
      erroDe(() => salvarPix(b, { chave: 'abc', nome: 'X', cidade: 'Y', noRecibo: false })),
    ).toHaveProperty('chave');
    expect(
      erroDe(() =>
        salvarPix(b, { chave: '52998224725', nome: null, cidade: null, noRecibo: true }),
      ),
    ).toMatchObject({ nome: expect.any(String), cidade: expect.any(String) });
    salvarPix(b, { chave: 'ana@exemplo.com', nome: 'Ana', cidade: 'Recife', noRecibo: true });
    expect(obterPix(b)).toEqual({
      chave: 'ana@exemplo.com',
      nome: 'Ana',
      cidade: 'Recife',
      noRecibo: true,
    });
  });
});

describe('em dois aparelhos', () => {
  it('pacote, parcelas, data do pagamento e quem paga chegam ao outro aparelho', async () => {
    const nuvem = novaNuvem();
    const pc = aparelhoVazio('PC', nuvem);
    await pc.sync.criarConsultorio('senha de teste 123', 'PC');
    const cel = await entrar('Celular', nuvem, 'senha de teste 123');
    const p = criarPaciente(pc.banco, {
      ...PACIENTE,
      pagador_nome: 'Mãe Inventada',
      pagador_cpf: '390.533.447-05',
    });
    const s = criarSessao(pc.banco, p, sessao('2026-09-20', { presenca: 'presente' }));
    marcarPagas(pc.banco, [s], true, new Date(), '2026-09-21');
    criarPacote(pc.banco, p, PACOTE);
    await sincronizarTodos([pc, cel]);
    expect(foto(cel)).toEqual(foto(pc));
    expect(listarPacotes(cel.banco, p)[0]?.parcelas).toHaveLength(2);
    expect(obterPaciente(cel.banco, p)).toMatchObject({ pagador_cpf: '39053344705' });
    expect(obterPaciente(cel.banco, p)?.sessoes[0]?.pago_em).toBe('2026-09-21');
  });
});
