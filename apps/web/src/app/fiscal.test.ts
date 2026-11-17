// Pessoas e CPFs INVENTADOS.
import { crcPixConfere } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import type { PacienteLista } from '../banco/consultas';
import {
  conferirReceitaSaude,
  contarNfse,
  dadosNfse,
  descricaoSessoes,
  filtrarNfse,
  pagamentosDoMes,
  pixDaCobranca,
  servicoFavoritoNfse,
  tomadoresNfse,
} from './fiscal';
import { matrizQr, svgQr } from './qr';
import { valoresDeSessao } from './variaveisSessao';

const paciente = (o: Partial<PacienteLista> = {}): PacienteLista => ({
  id: 'p1',
  codigo: 'P000001',
  nome: 'Criança Inventada',
  cpf: '11144477735',
  status: 'ativo',
  nascimento: null,
  alertas: [],
  sessoes: [],
  ...o,
});
const PIX = { chave: 'ana@exemplo.com', nome: 'Ana Inventada', cidade: 'Recife' };

describe('pagamentos do mês', () => {
  it('sem data gravada, usa a data da sessão (e avisa); com data, agrupa por dia', () => {
    const p = paciente({
      sessoes: [
        {
          id: 'a',
          data: '2026-10-01',
          hora_inicio: null,
          presenca: 'presente',
          paga: true,
          valor_centavos: 15000,
        },
        {
          id: 'b',
          data: '2026-10-08',
          hora_inicio: null,
          presenca: 'presente',
          paga: true,
          valor_centavos: 15000,
          pago_em: '2026-10-09',
        },
        {
          id: 'c',
          data: '2026-10-09',
          hora_inicio: null,
          presenca: 'presente',
          paga: true,
          valor_centavos: 15000,
          pago_em: '2026-10-09',
        },
        {
          id: 'd',
          data: '2026-10-15',
          hora_inicio: null,
          presenca: 'presente',
          paga: false,
          valor_centavos: 15000,
        },
        {
          id: 'e',
          data: '2026-10-22',
          hora_inicio: null,
          presenca: 'presente',
          paga: true,
          valor_centavos: 15000,
          pacote_id: 'x',
        },
      ],
    });
    const pg = pagamentosDoMes([p], '2026-10');
    expect(pg.map((x) => [x.data, x.valorCentavos, x.dataDaSessao])).toEqual([
      ['2026-10-01', 15000, true],
      ['2026-10-09', 30000, false],
    ]);
  });

  it('confere o CPF do paciente e o da profissional', () => {
    const pg = pagamentosDoMes(
      [
        paciente({
          cpf: null,
          sessoes: [
            {
              id: 'a',
              data: '2026-10-01',
              hora_inicio: null,
              presenca: 'presente',
              paga: true,
              valor_centavos: 15000,
            },
          ],
        }),
      ],
      '2026-10',
    );
    const c = conferirReceitaSaude(pg, { cpf: null, crp: '06/123456' });
    expect(c.profissional).toHaveLength(1);
    expect(c.comProblema).toBe(1);
    expect(c.pagamentos[0]?.problemas).toEqual(['Paciente sem CPF no cadastro.']);
  });
});

describe('descrição', () => {
  it('uma, várias no mesmo ano e de anos diferentes', () => {
    expect(descricaoSessoes(['2026-10-01'])).toBe('Sessão de psicologia em 01/10/2026');
    expect(descricaoSessoes(['2026-10-08', '2026-10-01', '2026-10-15'])).toBe(
      'Sessões de psicologia em 01/10, 08/10 e 15/10/2026',
    );
    expect(descricaoSessoes(['2025-12-30', '2026-01-06'])).toBe(
      'Sessões de psicologia em 30/12/2025 e 06/01/2026',
    );
  });
});

describe('NFS-e', () => {
  it('o tomador é quem paga; a descrição cita o paciente', () => {
    const p = paciente({
      pagador_nome: 'Mãe Inventada',
      pagador_cpf: '39053344705',
      sessoes: [
        {
          id: 'a',
          data: '2026-10-01',
          hora_inicio: null,
          presenca: 'presente',
          paga: true,
          valor_centavos: 15000,
        },
      ],
    });
    const [pg] = pagamentosDoMes([p], '2026-10');
    const d = Object.fromEntries(
      dadosNfse(pg as NonNullable<typeof pg>).map((c) => [c.rotulo, c.valor]),
    );
    expect(d['Tomador (nome)']).toBe('Mãe Inventada');
    expect(d['CPF do tomador']).toBe('390.533.447-05');
    expect(d['Valor do serviço']).toBe('150,00');
    expect(d['Descrição do serviço']).toBe(
      'Sessão de psicologia em 01/10/2026. Paciente: Criança Inventada, CPF 111.444.777-35.',
    );
  });
});

describe('NFS-e: o que falta emitir e os tomadores', () => {
  const pago = (id: string, data: string, extra: object = {}) => ({
    id,
    data,
    hora_inicio: null,
    presenca: 'presente' as const,
    paga: true,
    valor_centavos: 20000,
    pago_em: data,
    ...extra,
  });
  const pacientes = [
    paciente({
      id: 'p1',
      sessoes: [
        pago('a', '2026-10-02', { nfse_numero: '41', nfse_em: '2026-10-03' }),
        pago('b', '2026-10-09'),
      ],
    }),
    paciente({
      id: 'p2',
      nome: 'Criança Dois',
      cpf: '52998224725',
      pagador_nome: 'Mãe Inventada',
      pagador_cpf: '39053344705',
      sessoes: [pago('c', '2026-10-05')],
    }),
    paciente({
      id: 'p3',
      nome: 'Adulto Sem Cpf',
      cpf: null,
      email: 'adulto@exemplo.com',
      sessoes: [pago('d', '2026-10-07')],
    }),
  ];
  const pg = pagamentosDoMes(pacientes, '2026-10');

  it('filtra o que falta emitir e conta o valor', () => {
    expect(pg.find((p) => p.chave === 's:p1:2026-10-02')?.nfse).toEqual({
      numero: '41',
      em: '2026-10-03',
    });
    expect(filtrarNfse(pg, 'falta').map((p) => p.chave)).toEqual([
      's:p2:2026-10-05',
      's:p3:2026-10-07',
      's:p1:2026-10-09',
    ]);
    expect(filtrarNfse(pg, 'emitidas')).toHaveLength(1);
    expect(filtrarNfse(pg, 'todas')).toHaveLength(4);
    expect(contarNfse(pg)).toEqual({ total: 4, emitidas: 1, falta: 3, faltaCentavos: 60000 });
  });

  it('os tomadores: um por CPF, quem paga no lugar do paciente, sem CPF fica vazio', () => {
    expect(tomadoresNfse(pg)).toEqual([
      {
        chave: 'p:p3',
        nome: 'Adulto Sem Cpf',
        cpf: '',
        email: 'adulto@exemplo.com',
        paciente: 'Adulto Sem Cpf',
      },
      {
        chave: '11144477735',
        nome: 'Criança Inventada',
        cpf: '111.444.777-35',
        email: '',
        paciente: 'Criança Inventada',
      },
      {
        chave: '39053344705',
        nome: 'Mãe Inventada',
        cpf: '390.533.447-05',
        email: '',
        paciente: 'Criança Dois',
      },
    ]);
  });

  it('o serviço favorito traz o código sugerido', () => {
    expect(servicoFavoritoNfse().map((c) => c.rotulo)).toContain('Código de tributação nacional');
  });
});

describe('Pix na cobrança e na variável {pix}', () => {
  it('sem Pix configurado, nada; com Pix, o copia e cola com o valor', () => {
    expect(pixDaCobranca(null, 15000)).toBeNull();
    const c = pixDaCobranca(PIX, 15000) ?? '';
    expect(c).toContain('5406150.00');
    expect(crcPixConfere(c)).toBe(true);
  });

  it('{pix} leva o valor em aberto; vazio sem chave', () => {
    const sessoes = [
      {
        id: 'a',
        data: '2026-10-01',
        hora_inicio: null,
        presenca: 'presente' as const,
        paga: false,
        valor_centavos: 20000,
      },
    ];
    expect(valoresDeSessao(sessoes, '2026-10-10').pix).toBe('');
    expect(valoresDeSessao(sessoes, '2026-10-10', PIX).pix).toContain('5406200.00');
  });
});

describe('QR', () => {
  it('monta a matriz e o SVG do código', () => {
    const c = pixDaCobranca(PIX, null) ?? '';
    const m = matrizQr(c);
    expect(m.length).toBeGreaterThanOrEqual(25);
    expect(m.every((l) => l.length === m.length)).toBe(true);
    const svg = svgQr(c);
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${m.length + 8} ${m.length + 8}"`);
  });
});
