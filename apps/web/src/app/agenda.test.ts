import { describe, expect, it } from 'vitest';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  andar,
  arrumarNoDia,
  compromissos,
  diasDaSemana,
  externosDoDia,
  externosNoHorario,
  faixaDeHoras,
  inicioDaSemana,
  semanasDoMes,
  sessoesNoHorario,
} from './agenda';

let n = 0;
const sessao = (data: string, hora: string | null, duracao_min?: number): SessaoResumo => ({
  id: `s${n++}`,
  data,
  hora_inicio: hora,
  ...(duracao_min === undefined ? {} : { duracao_min }),
  presenca: null,
  paga: null,
  valor_centavos: 15000,
});
const paciente = (nome: string, sessoes: SessaoResumo[]): PacienteLista => ({
  id: nome,
  codigo: 'P1',
  nome,
  cpf: null,
  status: 'ativo',
  nascimento: null,
  alertas: [],
  sessoes,
});

describe('datas da agenda', () => {
  it('a semana começa na segunda', () => {
    expect(inicioDaSemana('2026-10-23')).toBe('2026-10-19');
    expect(inicioDaSemana('2026-10-25')).toBe('2026-10-19');
    expect(inicioDaSemana('2026-10-19')).toBe('2026-10-19');
    expect(diasDaSemana('2026-10-23')).toEqual([
      '2026-10-19',
      '2026-10-20',
      '2026-10-21',
      '2026-10-22',
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
    ]);
  });
  it('o mês cobre as semanas inteiras', () => {
    const s = semanasDoMes('2026-10-23');
    expect(s).toHaveLength(5);
    expect(s[0]?.[0]).toBe('2026-09-28');
    expect(s.at(-1)?.at(-1)).toBe('2026-11-01');
    expect(semanasDoMes('2027-02-10')).toHaveLength(4);
  });
  it('anda por dia, semana e mês', () => {
    expect(andar('2026-10-31', 'dia', 1)).toBe('2026-11-01');
    expect(andar('2026-10-23', 'semana', -1)).toBe('2026-10-16');
    expect(andar('2026-10-31', 'mes', 1)).toBe('2026-11-01');
  });
});

describe('grade do dia', () => {
  it('lista as sessões do período em ordem e alarga as horas para caber todas', () => {
    const cs = compromissos(
      [
        paciente('Bia', [sessao('2026-10-23', '14:00'), sessao('2026-10-30', '09:00')]),
        paciente('Ana', [sessao('2026-10-23', '07:30'), sessao('2026-10-23', '20:00', 60)]),
      ],
      '2026-10-19',
      '2026-10-25',
    );
    expect(cs.map((c) => `${c.paciente.nome} ${c.hora_inicio}`)).toEqual([
      'Ana 07:30',
      'Bia 14:00',
      'Ana 20:00',
    ]);
    expect(faixaDeHoras(cs)).toEqual({ de: 7, ate: 21 });
  });
  it('põe lado a lado as sessões que se sobrepõem', () => {
    const cs = compromissos(
      [
        paciente('A', [sessao('2026-10-23', '14:00')]),
        paciente('B', [sessao('2026-10-23', '14:30')]),
        paciente('C', [sessao('2026-10-23', '15:00')]),
        paciente('D', [sessao('2026-10-23', '16:00'), sessao('2026-10-23', null)]),
      ],
      '2026-10-23',
      '2026-10-23',
    );
    const g = arrumarNoDia(cs).map((x) => [x.c.paciente.nome, x.coluna, x.colunas]);
    expect(g).toEqual([
      ['A', 0, 2],
      ['B', 1, 2],
      ['C', 0, 2],
      ['D', 0, 1],
    ]);
  });

  it('compromissos de fora: dia inteiro à parte, livres também, cortados na meia-noite', () => {
    const e = (id: string, inicio: string, fim: string, extra = {}) => ({
      id,
      titulo: id,
      inicio,
      fim,
      diaInteiro: false,
      conta: 'Google' as const,
      agenda: 'Trabalho',
      livre: false,
      agendaId: 'trabalho',
      eventoId: id,
      podeCancelar: true,
      ...extra,
    });
    const lista = [
      e('reuniao', '2026-10-23T09:00', '2026-10-23T10:30'),
      e('viagem', '2026-10-22T00:00', '2026-10-24T00:00', { diaInteiro: true }),
      e('livre', '2026-10-23T12:00', '2026-10-23T13:00', { livre: true }),
      e('plantao', '2026-10-23T22:00', '2026-10-24T02:00'),
      e('ontem', '2026-10-22T09:00', '2026-10-22T10:00'),
    ];
    const d = externosDoDia(lista, '2026-10-23');
    expect(d.diaInteiro.map((x) => x.id)).toEqual(['viagem']);
    expect(d.comHora.map((x) => [x.e.id, x.inicio, x.fim])).toEqual([
      ['reuniao', 540, 630],
      ['livre', 720, 780],
      ['plantao', 1320, 1440],
    ]);
    expect(
      externosDoDia(lista, '2026-10-24').comHora.map((x) => [x.e.id, x.inicio, x.fim]),
    ).toEqual([['plantao', 0, 120]]);
    expect(externosDoDia(lista, '2026-10-24').diaInteiro).toEqual([]);
  });
});

describe('horário travado ao agendar', () => {
  const fixa = { ...sessao('2026-11-05', '14:00'), id: 'a' };
  const justificada = { ...sessao('2026-11-05', '16:00'), presenca: 'falta_justificada' as const };
  const longa = { ...sessao('2026-11-05', '09:00', 90), id: 'b' };
  const ps = [paciente('Ana', [fixa, justificada]), paciente('Bia', [longa])];

  it('acha a sessão que se sobrepõe, e só ela', () => {
    expect(sessoesNoHorario(ps, '2026-11-05', '14:30', 50).map((c) => c.paciente.nome)).toEqual([
      'Ana',
    ]);
    expect(sessoesNoHorario(ps, '2026-11-05', '13:30', 50)).toHaveLength(1);
    // Encostar não é sobrepor.
    expect(sessoesNoHorario(ps, '2026-11-05', '13:00', 60)).toHaveLength(0);
    expect(sessoesNoHorario(ps, '2026-11-05', '14:50', 50)).toHaveLength(0);
    expect(sessoesNoHorario(ps, '2026-11-06', '14:00', 50)).toHaveLength(0);
  });

  it('sessão que passa da meia-noite segura o começo do dia seguinte (caça de bugs 1, nº 9)', () => {
    const tarde = { ...sessao('2026-11-05', '23:30', 50), id: 'tarde' };
    const cedo = { ...sessao('2026-11-07', '00:10', 50), id: 'cedo' };
    const ps2 = [paciente('Caio', [tarde]), paciente('Duda', [cedo])];
    // 23:30 + 50 min vai até 00:20 do dia 6.
    expect(sessoesNoHorario(ps2, '2026-11-06', '00:00', 50).map((c) => c.id)).toEqual(['tarde']);
    expect(sessoesNoHorario(ps2, '2026-11-06', '00:20', 50)).toHaveLength(0);
    // Marcar às 23:50 do dia 6 pega a das 00:10 do dia 7.
    expect(sessoesNoHorario(ps2, '2026-11-06', '23:50', 50).map((c) => c.id)).toEqual(['cedo']);
    expect(sessoesNoHorario(ps2, '2026-11-06', '23:00', 50)).toHaveLength(0);
  });

  it('usa a duração gravada, libera a falta justificada e ignora a própria sessão', () => {
    expect(sessoesNoHorario(ps, '2026-11-05', '10:00', 50).map((c) => c.id)).toEqual(['b']);
    expect(sessoesNoHorario(ps, '2026-11-05', '16:00', 50)).toHaveLength(0);
    expect(sessoesNoHorario(ps, '2026-11-05', '14:00', 50, 'a')).toHaveLength(0);
  });

  it('avisa do compromisso ocupado de fora, não do livre', () => {
    const ext = (id: string, inicio: string, fim: string, livre = false, diaInteiro = false) => ({
      id,
      titulo: id,
      inicio,
      fim,
      diaInteiro,
      agenda: 'Trabalho',
      conta: 'Google' as const,
      livre,
      agendaId: 'trabalho',
      eventoId: id,
      podeCancelar: true,
    });
    const lista = [
      ext('reuniao', '2026-11-05T14:30', '2026-11-05T15:00'),
      ext('almoco', '2026-11-05T14:00', '2026-11-05T15:00', true),
      ext('feriado', '2026-11-05T00:00', '2026-11-06T00:00', false, true),
    ];
    expect(externosNoHorario(lista, '2026-11-05', '14:00', 50).map((e) => e.id)).toEqual([
      'feriado',
      'reuniao',
    ]);
    expect(externosNoHorario(lista.slice(0, 2), '2026-11-05', '15:00', 50)).toHaveLength(0);
  });
});
