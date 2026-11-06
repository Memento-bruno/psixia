// Dados inventados: CPFs de teste com dígito verificador válido, nenhum de pessoa real conhecida.
import { describe, expect, it } from 'vitest';
import {
  arquivosReceitaSaude,
  linhaReceitaSaude,
  prazoCancelamento,
  prazoRetroativo,
  problemasProfissional,
  problemasRecibo,
  type ReciboReceitaSaude,
  textoReceitaSaude,
  valorReceitaSaude,
} from '../src/receitaSaude';

const PROF = { cpf: '529.982.247-25', crp: '06/123456' };
const recibo = (o: Partial<ReciboReceitaSaude> = {}): ReciboReceitaSaude => ({
  dataPagamento: '2026-10-05',
  valorCentavos: 15000,
  descricao: 'Sessão de psicologia em 05/10/2026',
  cpfPagador: null,
  cpfBeneficiario: '111.444.777-35',
  ...o,
});

describe('linha do arquivo do Receita Saúde (manual v2.1, pergunta 24)', () => {
  it('tem as 16 colunas na ordem do manual, separadas por ponto e vírgula', () => {
    const l = linhaReceitaSaude(recibo(), PROF);
    expect(l).toBe(
      '05/10/2026;R01.001.001;255;150,00;;Sessao de psicologia em 05/10/2026;PF;11144477735;11144477735;;;;;S;52998224725;06/123456',
    );
    expect(l.split(';')).toHaveLength(16);
  });

  it('o pagador é o responsável quando ele paga; o beneficiário continua o paciente', () => {
    const c = linhaReceitaSaude(recibo({ cpfPagador: '390.533.447-05' }), PROF).split(';');
    expect(c[7]).toBe('39053344705');
    expect(c[8]).toBe('11144477735');
  });

  it('valor com vírgula decimal e sem separador de milhar', () => {
    expect(valorReceitaSaude(5)).toBe('0,05');
    expect(valorReceitaSaude(123456789)).toBe('1234567,89');
  });

  it('descrição sem acento, sem ponto e vírgula, sem quebra de linha e até 255', () => {
    expect(textoReceitaSaude('Sessão;\nação "x"')).toBe('Sessao acao x');
    expect(textoReceitaSaude('a'.repeat(300))).toHaveLength(255);
  });
});

describe('conferência', () => {
  it('aponta o que falta no recibo', () => {
    expect(problemasRecibo(recibo())).toEqual([]);
    expect(problemasRecibo(recibo({ cpfBeneficiario: null }))).toEqual([
      'Paciente sem CPF no cadastro.',
    ]);
    expect(problemasRecibo(recibo({ cpfBeneficiario: '123.456.789-00' }))).toEqual([
      'CPF do paciente inválido.',
    ]);
    expect(problemasRecibo(recibo({ cpfPagador: '000.000.000-01', valorCentavos: 0 }))).toEqual([
      'Valor zerado: o recibo precisa de valor.',
      'CPF de quem paga inválido.',
    ]);
  });

  it('aponta o que falta nos dados da profissional', () => {
    expect(problemasProfissional(PROF)).toEqual([]);
    expect(problemasProfissional({ cpf: null, crp: '' })).toHaveLength(2);
    expect(problemasProfissional({ cpf: '123', crp: '06/123456' })).toEqual([
      'O seu CPF em Dados profissionais está inválido.',
    ]);
  });
});

describe('arquivos', () => {
  it('até 1.000 linhas por arquivo, em ordem de data, com CRLF', () => {
    const muitos = Array.from({ length: 2001 }, (_, i) =>
      recibo({ dataPagamento: `2026-10-${String((i % 28) + 1).padStart(2, '0')}` }),
    );
    const arquivos = arquivosReceitaSaude(muitos, PROF);
    expect(arquivos).toHaveLength(3);
    expect(arquivos.map((a) => a.split('\r\n').filter(Boolean).length)).toEqual([1000, 1000, 1]);
    expect(arquivos[0]?.startsWith('01/10/2026;')).toBe(true);
    expect(arquivos[0]?.endsWith('\r\n')).toBe(true);
  });

  it('deixa de fora os recibos com problema', () => {
    const a = arquivosReceitaSaude([recibo(), recibo({ cpfBeneficiario: null })], PROF);
    expect(a).toHaveLength(1);
    expect(a[0]?.split('\r\n').filter(Boolean)).toHaveLength(1);
  });

  it('sem recibos, nenhum arquivo', () => {
    expect(arquivosReceitaSaude([], PROF)).toEqual([]);
  });
});

describe('prazos', () => {
  it('retroativo: até o último dia de fevereiro do ano seguinte', () => {
    expect(prazoRetroativo('2026-05-10')).toBe('2027-02-28');
    expect(prazoRetroativo('2027-12-31')).toBe('2028-02-29');
  });

  it('cancelamento: 10 dias depois de emitir', () => {
    expect(prazoCancelamento('2026-10-25')).toBe('2026-11-04');
  });
});
