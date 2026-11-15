import { describe, expect, it } from 'vitest';
import { type HorarioAtendimento, type Periodo, REGRAS_RESERVA_PADRAO } from '../src/horarios';
import { agoraNaAgenda, calcularMascara, type Mascara, type Ocupado } from '../src/mascara';

const vazio = (): Periodo[][] => Array.from({ length: 7 }, () => []);
function horario(dias: Record<number, Periodo[]>, extra: Partial<HorarioAtendimento> = {}) {
  const semana = vazio();
  for (const [d, ps] of Object.entries(dias)) semana[Number(d)] = ps;
  return {
    semana,
    excecoes: [],
    regras: { ...REGRAS_RESERVA_PADRAO, antecedenciaHoras: 0, diasAFrente: 7 },
    ...extra,
  } as HorarioAtendimento;
}
const hm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** `2026-11-16`: {"08:00": "L", ...} para ler o teste com facilidade. */
function porDia(m: Mascara) {
  return Object.fromEntries(
    m.dias.map((d) => [d.data, Object.fromEntries(d.h.map(([min, e]) => [hm(min), e]))]),
  );
}
// Domingo, 15/11/2026, 10:00 em Brasília (13:00 UTC).
const AGORA = new Date('2026-11-15T13:00:00Z');

describe('agenda máscara', () => {
  it('"agora" é o horário de Brasília, qualquer que seja o fuso do aparelho', () => {
    expect(agoraNaAgenda(AGORA)).toEqual({ data: '2026-11-15', min: 600 });
    // 02:30 UTC de segunda ainda é domingo à noite em Brasília.
    expect(agoraNaAgenda(new Date('2026-11-16T02:30:00Z'))).toEqual({
      data: '2026-11-15',
      min: 23 * 60 + 30,
    });
  });

  it('agenda inventada cheia: só sai a grade livre/indisponível, nada do que ocupa', () => {
    const h = horario({
      1: [
        { de: '08:00', ate: '12:00', pausas: [{ de: '10:00', ate: '11:00' }] },
        { de: '20:00', ate: '02:00' },
      ],
      2: [{ de: '08:00', ate: '12:00' }],
    });
    const ocupados: Ocupado[] = [
      // Sessão de 50 min das 08:00.
      { inicio: '2026-11-16T08:00', fim: '2026-11-16T08:50' },
      // Compromisso pessoal de 20 min às 09:40: vira o bloco das 09:00, não 09:40–10:00.
      { inicio: '2026-11-16T09:40', fim: '2026-11-16T10:00' },
      // Evento longo que atravessa a meia-noite.
      { inicio: '2026-11-16T22:30', fim: '2026-11-17T00:30' },
      // Folga inteira na terça por um compromisso de dia inteiro.
      { inicio: '2026-11-17T00:00', fim: '2026-11-18T00:00' },
    ];
    // A entrada pode até trazer campos a mais (por engano): eles nunca saem.
    const comLixo = ocupados.map((o, i) => ({
      ...o,
      titulo: `Paciente Inventada ${i}`,
      id: `evento-${i}`,
      cor: '#ff0000',
      agenda: 'Pessoal',
    }));
    const m = calcularMascara({
      horario: h,
      ocupados: comLixo,
      modo: 'livres_e_bloqueios',
      agora: AGORA,
    });
    expect(porDia(m)).toEqual({
      '2026-11-16': {
        '08:00': 'I', // sessão
        '09:00': 'I', // compromisso de 20 min às 09:40: o bloco inteiro
        '10:00': 'I', // pausa: igual a uma sessão
        '11:00': 'L',
        '20:00': 'L',
        '21:00': 'L',
        '22:00': 'I',
        '23:00': 'I',
      },
      '2026-11-17': {
        '00:00': 'I',
        '01:00': 'I',
        '08:00': 'I',
        '09:00': 'I',
        '10:00': 'I',
        '11:00': 'I',
      },
    });
    const texto = JSON.stringify(m);
    for (const proibido of [
      'Paciente',
      'evento-',
      '#ff0000',
      'Pessoal',
      'titulo',
      '09:40',
      '22:30',
      '00:30',
    ])
      expect(texto).not.toContain(proibido);
    // Só as chaves do formato: v, duracao, dias, data, h.
    expect(Object.keys(m).sort()).toEqual(['dias', 'duracao', 'v']);
    for (const d of m.dias) {
      expect(Object.keys(d).sort()).toEqual(['data', 'h']);
      for (const [min, e] of d.h) {
        expect(Number.isInteger(min)).toBe(true);
        expect(['L', 'I']).toContain(e);
        // Os blocos seguem a grade (de hora em hora a partir do começo do período).
        expect(min % 60).toBe(0);
      }
    }
  });

  it('folga e feriado ficam iguais a um dia lotado', () => {
    const base = horario({ 1: [{ de: '08:00', ate: '12:00' }] });
    const folga = calcularMascara({
      horario: {
        ...base,
        excecoes: [{ id: 'f', tipo: 'folga', de: '2026-11-16', ate: '2026-11-16' }],
      },
      ocupados: [],
      modo: 'livres_e_bloqueios',
      agora: AGORA,
    });
    const lotado = calcularMascara({
      horario: base,
      ocupados: [{ inicio: '2026-11-16T07:00', fim: '2026-11-16T13:00' }],
      modo: 'livres_e_bloqueios',
      agora: AGORA,
    });
    expect(folga).toEqual(lotado);
    const feriado = calcularMascara({
      horario: base,
      ocupados: [],
      modo: 'livres_e_bloqueios',
      agora: AGORA,
      ehFeriadoNacional: (d) => d === '2026-11-16',
    });
    expect(feriado).toEqual(lotado);
  });

  it('modo "só livres" não manda os indisponíveis', () => {
    const h = horario({ 1: [{ de: '08:00', ate: '10:00' }] });
    const m = calcularMascara({
      horario: h,
      ocupados: [{ inicio: '2026-11-16T08:00', fim: '2026-11-16T08:50' }],
      modo: 'so_livres',
      agora: AGORA,
    });
    expect(m.dias).toEqual([{ data: '2026-11-16', h: [[540, 'L']] }]);
  });

  it('só o futuro, com antecedência mínima e até o limite de dias', () => {
    const h = horario(
      { 0: [{ de: '08:00', ate: '23:00' }], 1: [{ de: '08:00', ate: '10:00' }] },
      { regras: { ...REGRAS_RESERVA_PADRAO, antecedenciaHoras: 12, diasAFrente: 2 } },
    );
    const m = porDia(
      calcularMascara({ horario: h, ocupados: [], modo: 'livres_e_bloqueios', agora: AGORA }),
    );
    // Domingo 10:00: o que passou some; até 22:00 (12 h) fica indisponível.
    expect(m['2026-11-15']?.['09:00']).toBeUndefined();
    expect(m['2026-11-15']?.['10:00']).toBe('I');
    expect(m['2026-11-15']?.['21:00']).toBe('I');
    expect(m['2026-11-15']?.['22:00']).toBe('L');
    expect(m['2026-11-16']).toEqual({ '08:00': 'L', '09:00': 'L' });
    // 2 dias: a segunda seguinte (23/11) não aparece.
    expect(Object.keys(m)).toEqual(['2026-11-15', '2026-11-16']);
  });

  it('dia com horário diferente entra na grade; período normal fora dele fica indisponível', () => {
    const h = horario(
      { 1: [{ de: '08:00', ate: '10:00' }] },
      {
        excecoes: [
          {
            id: 'e',
            tipo: 'especial',
            de: '2026-11-16',
            ate: '2026-11-16',
            periodos: [{ de: '18:00', ate: '19:00' }],
          },
        ],
      },
    );
    const m = porDia(
      calcularMascara({ horario: h, ocupados: [], modo: 'livres_e_bloqueios', agora: AGORA }),
    );
    expect(m['2026-11-16']).toEqual({ '08:00': 'I', '09:00': 'I', '18:00': 'L' });
  });

  it('horário de verão: a conta é em horário de parede de Brasília', () => {
    // 04/11/2018 0h virou 1h em São Paulo (último horário de verão). 03/11 23:00 local = 02:00 UTC.
    const agora = new Date('2018-11-04T02:00:00Z');
    expect(agoraNaAgenda(agora)).toEqual({ data: '2018-11-03', min: 23 * 60 });
    // Depois da virada: 04/11 09:00 UTC = 07:00 local (UTC−2).
    expect(agoraNaAgenda(new Date('2018-11-04T09:00:00Z'))).toEqual({
      data: '2018-11-04',
      min: 420,
    });
    const h = horario({ 0: [{ de: '08:00', ate: '10:00' }] });
    const m = porDia(
      calcularMascara({ horario: h, ocupados: [], modo: 'livres_e_bloqueios', agora }),
    );
    expect(m['2018-11-04']).toEqual({ '08:00': 'L', '09:00': 'L' });
  });
});
