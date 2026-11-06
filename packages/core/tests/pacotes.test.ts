import { describe, expect, it } from 'vitest';
import { resumoFinanceiro, situacaoFinanceira } from '../src/financeiro';
import {
  dividirParcelas,
  fimDoMes,
  type PacoteRegra,
  type SessaoDoPacote,
  saldoPacote,
  somarMesesData,
  vincularSessoes,
} from '../src/pacotes';

const pacote = (o: Partial<PacoteRegra> = {}): PacoteRegra => ({
  id: 'p1',
  tipo: 'sessoes',
  sessoes_total: 3,
  inicio: '2026-10-01',
  fim: null,
  encerrado_em: null,
  criado_em: '2026-10-01T00:00:00.000Z',
  ...o,
});
const sessao = (id: string, data: string, o: Partial<SessaoDoPacote> = {}): SessaoDoPacote => ({
  id,
  data,
  presenca: null,
  paga: null,
  pacote_id: null,
  ...o,
});

describe('parcelas', () => {
  it('divide o valor e põe os centavos que sobram na primeira', () => {
    expect(dividirParcelas(100000, 3, '2026-01-31')).toEqual([
      { numero: 1, vencimento: '2026-01-31', valor_centavos: 33334 },
      { numero: 2, vencimento: '2026-02-28', valor_centavos: 33333 },
      { numero: 3, vencimento: '2026-03-31', valor_centavos: 33333 },
    ]);
  });

  it('recusa valor e número de parcelas inválidos', () => {
    expect(() => dividirParcelas(0, 1, '2026-01-01')).toThrow();
    expect(() => dividirParcelas(100, 0, '2026-01-01')).toThrow();
  });

  it('datas: soma de meses e fim do mês', () => {
    expect(somarMesesData('2026-11-30', 3)).toBe('2027-02-28');
    expect(fimDoMes('2028-02-10')).toBe('2028-02-29');
  });
});

describe('quais sessões consomem o pacote', () => {
  it('o pacote de N sessões fica com as N primeiras a partir do início', () => {
    const v = vincularSessoes(
      [pacote()],
      [
        sessao('antes', '2026-09-30'),
        sessao('a', '2026-10-02'),
        sessao('b', '2026-10-09'),
        sessao('c', '2026-10-16'),
        sessao('d', '2026-10-23'),
      ],
    );
    expect([...v]).toEqual([
      ['antes', null],
      ['a', 'p1'],
      ['b', 'p1'],
      ['c', 'p1'],
      ['d', null],
    ]);
  });

  it('falta justificada não consome; falta comum consome; paga à parte fica de fora', () => {
    const v = vincularSessoes(
      [pacote({ sessoes_total: 2 })],
      [
        sessao('j', '2026-10-02', { presenca: 'falta_justificada' }),
        sessao('avulsa', '2026-10-03', { paga: true }),
        sessao('f', '2026-10-09', { presenca: 'falta' }),
        sessao('p', '2026-10-16', { presenca: 'presente' }),
      ],
    );
    expect(v.get('j')).toBeNull();
    expect(v.get('avulsa')).toBeNull();
    expect(v.get('f')).toBe('p1');
    expect(v.get('p')).toBe('p1');
  });

  it('mensalidade fica com todas as sessões do período', () => {
    const v = vincularSessoes(
      [pacote({ tipo: 'mensal', sessoes_total: null, fim: '2026-10-31' })],
      [sessao('a', '2026-10-02'), sessao('b', '2026-10-30'), sessao('c', '2026-11-02')],
    );
    expect([v.get('a'), v.get('b'), v.get('c')]).toEqual(['p1', 'p1', null]);
  });

  it('pacote encerrado não pega sessão nova; o mais antigo escolhe primeiro', () => {
    const v = vincularSessoes(
      [
        pacote({ id: 'novo', inicio: '2026-10-10', criado_em: '2026-10-10' }),
        pacote({ id: 'velho', sessoes_total: 1, encerrado_em: '2026-10-05' }),
      ],
      [
        sessao('a', '2026-10-02', { pacote_id: 'velho' }),
        sessao('b', '2026-10-03'),
        sessao('c', '2026-10-12'),
      ],
    );
    expect([v.get('a'), v.get('b'), v.get('c')]).toEqual(['velho', null, 'novo']);
  });

  it('saldo: usadas, marcadas e restantes', () => {
    expect(
      saldoPacote(
        { tipo: 'sessoes', sessoes_total: 5 },
        [
          { data: '2026-10-01', presenca: 'presente' },
          { data: '2026-10-08', presenca: 'falta' },
          { data: '2026-10-15', presenca: null },
        ],
        '2026-10-10',
      ),
    ).toEqual({ usadas: 2, agendadas: 1, restantes: 2 });
  });
});

describe('receita não conta duas vezes', () => {
  it('sessão do pacote fica na situação "pacote" e não soma no faturado', () => {
    const s = { presenca: 'presente' as const, paga: true, valor_centavos: 15000, pacote_id: 'p1' };
    expect(situacaoFinanceira(s)).toBe('pacote');
    const r = resumoFinanceiro([s, { presenca: 'presente', paga: true, valor_centavos: 20000 }]);
    expect(r.recebidoCentavos).toBe(20000);
    expect(r.aReceberCentavos).toBe(0);
  });
});
