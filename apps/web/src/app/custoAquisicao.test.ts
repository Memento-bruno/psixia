import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  type ConvenioCusto,
  custoAquisicao,
  custoPorMes,
  descontoDaSessao,
  mesesDaMensalidade,
} from './custoAquisicao';

const sessao = (data: string, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: data,
  data,
  hora_inicio: '10:00',
  presenca: 'presente',
  paga: true,
  valor_centavos: 20000,
  ...extra,
});

// Pacientes INVENTADOS.
const paciente = (id: string, convenio: string | null, sessoes: SessaoResumo[]): PacienteLista => ({
  id,
  codigo: id,
  nome: id,
  cpf: null,
  status: 'ativo',
  tipo: convenio ? 'plataforma' : null,
  convenio_id: convenio,
  nascimento: null,
  alertas: [],
  sessoes,
});

const PLAT: ConvenioCusto = {
  id: 'plat',
  nome: 'Plataforma',
  tipo: 'plataforma',
  mensalidade_centavos: 10000,
  desconto_percentual: 10,
  inicio: '2026-03-15',
  fim: null,
};

describe('custo de aquisição', () => {
  it('desconto só em sessão faturada dentro da vigência', () => {
    expect(descontoDaSessao(PLAT, sessao('2026-04-01'))).toBe(2000);
    expect(descontoDaSessao(PLAT, sessao('2026-03-01'))).toBe(0); // antes de começar
    expect(
      descontoDaSessao(PLAT, sessao('2026-04-01', { presenca: 'falta_justificada', paga: false })),
    ).toBe(0);
    expect(descontoDaSessao(PLAT, sessao('2026-04-01', { presenca: 'falta', paga: false }))).toBe(
      2000,
    );
    expect(descontoDaSessao(PLAT, sessao('2026-04-01', { presenca: null, paga: false }))).toBe(0);
    expect(descontoDaSessao({ ...PLAT, fim: '2026-03-31' }, sessao('2026-04-01'))).toBe(0);
  });

  it('mensalidade de cada mês do início até hoje (ou até o fim)', () => {
    expect(mesesDaMensalidade(PLAT, '2026-06-10')).toEqual([
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
    ]);
    expect(mesesDaMensalidade({ ...PLAT, fim: '2026-04-02' }, '2026-06-10')).toEqual([
      '2026-03',
      '2026-04',
    ]);
    expect(mesesDaMensalidade({ ...PLAT, mensalidade_centavos: null }, '2026-06-10')).toEqual([]);
  });

  it('soma mensalidades e descontos no período, por convênio', () => {
    const pacientes = [
      paciente('a', 'plat', [sessao('2026-04-01'), sessao('2026-05-01')]),
      paciente('b', 'plat', [sessao('2025-12-01'), sessao('2026-05-08')]),
      paciente('c', null, [sessao('2026-05-01')]),
    ];
    const doAno = custoAquisicao(pacientes, [PLAT], (d) => !!d?.startsWith('2026'), '2026-06-10');
    expect(doAno).toMatchObject({
      mensalidadesCentavos: 40000,
      descontosCentavos: 6000,
      custoCentavos: 46000,
    });
    expect(doAno.porConvenio[0]).toMatchObject({
      pacientes: 2,
      novos: 1,
      sessoes: 3,
      faturadoCentavos: 60000,
    });

    const maio = custoAquisicao(pacientes, [PLAT], (d) => !!d?.startsWith('2026-05'), '2026-06-10');
    expect(maio.custoCentavos).toBe(10000 + 4000);
    // Com um paciente só, a mensalidade (do consultório) não entra.
    expect(custoAquisicao(pacientes, [PLAT], () => true, '2026-06-10', 'a').custoCentavos).toBe(
      4000,
    );

    expect(custoPorMes(pacientes, [PLAT], '2026-06-10').get('2026-05')).toEqual({
      mensalidadesCentavos: 10000,
      descontosCentavos: 4000,
    });
  });

  it('o convênio escolhido na sessão vale no lugar do paciente', () => {
    const OUTRA: ConvenioCusto = {
      ...PLAT,
      id: 'outra',
      mensalidade_centavos: null,
      desconto_percentual: 50,
    };
    const pacientes = [
      paciente('a', 'plat', [
        sessao('2026-04-01'), // sem escolha: a do paciente (10%)
        sessao('2026-04-08', { tipo: 'particular', convenio_id: null }), // particular: sem desconto
        sessao('2026-04-15', { tipo: 'plataforma', convenio_id: 'outra' }), // outra: 50%
      ]),
    ];
    const r = custoAquisicao(
      pacientes,
      [PLAT, OUTRA],
      (d) => !!d?.startsWith('2026-04'),
      '2026-04-30',
    );
    expect(r.descontosCentavos).toBe(2000 + 10000);
    expect(r.porConvenio.find((c) => c.id === 'outra')).toMatchObject({
      sessoes: 1,
      pacientes: 1,
      novos: 0,
    });
    expect(r.porConvenio.find((c) => c.id === 'plat')).toMatchObject({ sessoes: 1, novos: 1 });
    expect(
      custoPorMes(pacientes, [PLAT, OUTRA], '2026-04-30').get('2026-04')?.descontosCentavos,
    ).toBe(12000);
  });
});
