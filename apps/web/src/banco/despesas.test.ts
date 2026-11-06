// Despesas, formação, configuração fiscal e o pacote do contador no banco. Dados INVENTADOS.
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import {
  type DadosDespesa,
  excluirDespesa,
  excluirFormacao,
  FISCAL_PADRAO,
  lancarRecorrentes,
  listarDespesas,
  listarFormacoes,
  obterArquivo,
  obterFiscal,
  pacoteContador,
  salvarDespesa,
  salvarFiscal,
  salvarFormacao,
} from './despesas';
import { criarPaciente, type DadosPaciente, ErroValidacao } from './pacientes';
import { criarSessao, type DadosSessao } from './sessoes';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

const ALUGUEL: DadosDespesa = {
  data: '2026-03-05',
  valor_centavos: 150_000,
  categoria: 'aluguel',
  descricao: '  Sala   inventada ',
  dedutivel: true,
  rateio: 0.2,
  recorrente: true,
};

const PDF = { mime: 'application/pdf', bytes: new TextEncoder().encode('%PDF-1.4 inventado') };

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
  valor_sessao_centavos: 20_000,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

const SESSAO: DadosSessao = {
  data: '2026-03-10',
  hora_inicio: '10:00',
  duracao_min: 50,
  presenca: 'presente',
  paga: true,
  pago_em: '2026-03-12',
  valor_centavos: 800_000,
  objetivo: null,
  evolucao: 'Texto clínico inventado que nunca vai para o contador.',
  observacoes: null,
};

/** Nomes e conteúdos de um zip "guardado" (sem compressão). */
function arquivosDoZip(z: Uint8Array): Map<string, string> {
  const v = new DataView(z.buffer, z.byteOffset, z.byteLength);
  const fim = z.length - 22;
  let p = v.getUint32(fim + 16, true);
  const r = new Map<string, string>();
  for (let i = 0; i < v.getUint16(fim + 10, true); i++) {
    const tam = v.getUint32(p + 20, true);
    const tamNome = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(z.subarray(p + 46, p + 46 + tamNome));
    const ini = local + 30 + v.getUint16(local + 26, true);
    r.set(nome, new TextDecoder().decode(z.subarray(ini, ini + tam)));
    p += 46 + tamNome;
  }
  return r;
}

describe('livro-caixa', () => {
  it('salva com comprovante, troca, tira e manda para a lixeira', async () => {
    const b = novo();
    const id = await salvarDespesa(b, { id: null, dados: ALUGUEL, comprovante: PDF });
    const [d] = listarDespesas(b);
    expect(d).toMatchObject({
      id,
      descricao: 'Sala inventada',
      rateio: 0.2,
      recorrente: true,
      comprovante_mime: 'application/pdf',
    });
    expect(obterArquivo(b, d?.comprovante_id as string)?.bytes).toEqual(PDF.bytes);

    // Editar sem mandar o comprovante mantém; com `null`, tira.
    await salvarDespesa(b, { id, dados: { ...ALUGUEL, valor_centavos: 160_000 } });
    expect(listarDespesas(b)[0]).toMatchObject({
      valor_centavos: 160_000,
      comprovante_id: d?.comprovante_id,
    });
    await salvarDespesa(b, { id, dados: ALUGUEL, comprovante: null });
    expect(listarDespesas(b)[0]?.comprovante_id).toBeNull();
    expect(obterArquivo(b, d?.comprovante_id as string)).toBeNull();

    excluirDespesa(b, id);
    expect(listarDespesas(b)).toEqual([]);
  });

  it('recusa dados ruins e arquivo que não é foto nem PDF', async () => {
    const b = novo();
    await expect(
      salvarDespesa(b, { id: null, dados: { ...ALUGUEL, valor_centavos: 0, rateio: 2 } }),
    ).rejects.toBeInstanceOf(ErroValidacao);
    await expect(
      salvarDespesa(b, {
        id: null,
        dados: ALUGUEL,
        comprovante: { mime: 'text/html', bytes: new Uint8Array([1]) },
      }),
    ).rejects.toThrow(/foto/);
  });

  it('a despesa da sala do mês não é lançada duas vezes', async () => {
    const b = novo();
    await salvarDespesa(b, { id: null, dados: ALUGUEL, origem: 'sala:2026-03' });
    await expect(
      salvarDespesa(b, { id: null, dados: ALUGUEL, origem: 'sala:2026-03' }),
    ).rejects.toThrow(/já foi lançada/);
  });

  it('lança as recorrentes do mês uma vez só', async () => {
    const b = novo();
    await salvarDespesa(b, { id: null, dados: ALUGUEL });
    expect(lancarRecorrentes(b, '2026-04')).toBe(1);
    expect(lancarRecorrentes(b, '2026-04')).toBe(0);
    const abril = listarDespesas(b, '2026').find((d) => d.data === '2026-04-05');
    expect(abril).toMatchObject({ valor_centavos: 150_000, rateio: 0.2, recorrente: true });
    expect(lancarRecorrentes(b, '2026-05')).toBe(1);
  });
});

describe('supervisão e formação', () => {
  it('o gasto vira despesa, acompanha a edição e sai junto', async () => {
    const b = novo();
    const id = await salvarFormacao(b, {
      id: null,
      dados: {
        data: '2026-03-15',
        tipo: 'supervisao',
        titulo: 'Supervisão clínica',
        instituicao: 'Supervisora Inventada',
        horas: 2,
        valor_centavos: 30_000,
      },
      certificado: PDF,
    });
    const [f] = listarFormacoes(b);
    expect(f).toMatchObject({ id, horas: 2, certificado_mime: 'application/pdf' });
    const [d] = listarDespesas(b);
    expect(d).toMatchObject({
      id: f?.despesa_id,
      categoria: 'supervisao',
      valor_centavos: 30_000,
      dedutivel: true,
      descricao: 'Supervisão clínica · Supervisora Inventada',
    });

    await salvarFormacao(b, {
      id,
      dados: { ...(f as NonNullable<typeof f>), valor_centavos: 35_000 },
    });
    expect(listarDespesas(b)[0]?.valor_centavos).toBe(35_000);
    expect(listarFormacoes(b)[0]?.certificado_id).toBe(f?.certificado_id);

    excluirFormacao(b, id);
    expect(listarFormacoes(b)).toEqual([]);
    expect(listarDespesas(b)).toEqual([]);
  });

  it('sem valor, não lança despesa', async () => {
    const b = novo();
    await salvarFormacao(b, {
      id: null,
      dados: {
        data: '2026-03-15',
        tipo: 'curso',
        titulo: 'Curso inventado',
        instituicao: null,
        horas: 20,
        valor_centavos: null,
      },
    });
    expect(listarDespesas(b)).toEqual([]);
  });
});

describe('configuração fiscal', () => {
  it('padrão, salvar e ler de volta', () => {
    const b = novo();
    expect(obterFiscal(b)).toEqual(FISCAL_PADRAO);
    const c = {
      ...FISCAL_PADRAO,
      crp: { ligado: true, valor_centavos: 60_000, parcelas: 5, primeiro: '02-10' },
      sala: { modo: 'hora' as const, valor_centavos: 3_500, descricao: 'Sala inventada' },
      copiarAgenda: true,
    };
    salvarFiscal(b, c);
    expect(obterFiscal(b)).toEqual(c);
    expect(() => salvarFiscal(b, { ...c, crp: { ...c.crp, parcelas: 0 } })).toThrow(ErroValidacao);
  });
});

describe('pacote do contador', () => {
  it('leva receitas, despesas, prévia e comprovantes, sem texto clínico', async () => {
    const b = novo();
    const p = criarPaciente(b, PACIENTE);
    criarSessao(b, p, SESSAO);
    await salvarDespesa(b, { id: null, dados: ALUGUEL, comprovante: PDF });
    const { nome, bytes } = pacoteContador(b, '2026', '03', new Date('2026-04-02T12:00:00Z'));
    expect(nome).toBe('Psixia contador 2026-03.zip');
    const z = arquivosDoZip(bytes);
    expect([...z.keys()].sort()).toEqual([
      'LEIA-ME.txt',
      'carne-leao 2026-03 (estimativa).csv',
      'comprovantes/2026-03-05 Aluguel ou sublocação da sala 1.500,00.pdf',
      'despesas 2026-03.csv',
      'receitas/receitas 2026-03.csv',
    ]);
    expect(z.get('receitas/receitas 2026-03.csv')).toContain('Paciente Inventado');
    expect(z.get('despesas 2026-03.csv')).toContain('300,00'); // 1/5 de 1.500
    // 8.000 recebidos − 607,20 (simplificado, maior que 300) = 7.392,80
    expect(z.get('carne-leao 2026-03 (estimativa).csv')).toContain('7.392,80');
    for (const conteudo of z.values()) expect(conteudo).not.toContain('Texto clínico');

    const ano = arquivosDoZip(pacoteContador(b, '2026').bytes);
    expect([...ano.keys()].filter((k) => k.startsWith('receitas/'))).toEqual([
      'receitas/receitas 2026-03.csv',
    ]);
  });
});
