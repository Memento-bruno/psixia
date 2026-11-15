import { describe, expect, it } from 'vitest';
import {
  atendimentoDaData,
  conferirHorario,
  deExpedienteAntigo,
  faixasDoDia,
  type HorarioAtendimento,
  horariosOferecidos,
  lerHorario,
  type Periodo,
  paraHora,
  periodosDaData,
  REGRAS_RESERVA_PADRAO,
  resumoDoHorario,
} from '../src/horarios';

const vazio = (): Periodo[][] => Array.from({ length: 7 }, () => []);
function horario(
  dias: Record<number, Periodo[]>,
  extra: Partial<HorarioAtendimento> = {},
): HorarioAtendimento {
  const semana = vazio();
  for (const [d, ps] of Object.entries(dias)) semana[Number(d)] = ps;
  return { semana, excecoes: [], regras: { ...REGRAS_RESERVA_PADRAO }, ...extra };
}
const horas = (ms: number[]) => ms.map(paraHora);

// 2026-11-16 é segunda; 2026-11-20 (Consciência Negra) é feriado nacional, sexta.
const SEG = '2026-11-16';
const TER = '2026-11-17';

describe('horário de atendimento', () => {
  it('vários períodos no mesmo dia, com a grade de cada um', () => {
    // O exemplo do Bruno: 8h às 10h, pausa, 20h às 2h.
    const h = horario({
      1: [
        { de: '08:00', ate: '10:00' },
        { de: '20:00', ate: '02:00' },
      ],
    });
    expect(conferirHorario(h)).toEqual({});
    expect(horas(horariosOferecidos(h, SEG))).toEqual([
      '08:00',
      '09:00',
      '20:00',
      '21:00',
      '22:00',
      '23:00',
    ]);
    // O que passa da meia-noite aparece no dia seguinte, continuando a grade.
    expect(horas(horariosOferecidos(h, TER))).toEqual(['00:00', '01:00']);
    expect(atendimentoDaData(h, TER)).toEqual([{ ini: 0, fim: 120 }]);
    expect(atendimentoDaData(h, SEG)).toEqual([
      { ini: 480, fim: 600 },
      { ini: 1200, fim: 1440 },
    ]);
  });

  it('pausa dentro do período, inclusive depois da meia-noite', () => {
    const h = horario({
      1: [
        {
          de: '08:00',
          ate: '12:00',
          pausas: [{ de: '09:50', ate: '10:30' }],
        },
        { de: '22:00', ate: '03:00', pausas: [{ de: '00:30', ate: '01:00' }] },
      ],
    });
    expect(conferirHorario(h)).toEqual({});
    // Pausa 09:50–10:30: 09:00–09:50 cabe, 10:00 bate, 11:00 cabe.
    expect(horas(horariosOferecidos(h, SEG))).toEqual([
      '08:00',
      '09:00',
      '11:00',
      '22:00',
      '23:00',
    ]);
    // Pausa 00:30–01:00 depois da meia-noite: 00:00 bate, 01:00 e 02:00 cabem.
    expect(horas(horariosOferecidos(h, TER))).toEqual(['01:00', '02:00']);
  });

  it('grade com duração e intervalo diferentes', () => {
    const h = horario(
      { 2: [{ de: '14:00', ate: '18:00' }] },
      { regras: { ...REGRAS_RESERVA_PADRAO, duracaoMin: 40, intervaloMin: 20 } },
    );
    expect(horas(horariosOferecidos(h, TER))).toEqual(['14:00', '15:00', '16:00', '17:00']);
    const h2 = { ...h, regras: { ...h.regras, duracaoMin: 90, intervaloMin: 0 } };
    expect(horas(horariosOferecidos(h2, TER))).toEqual(['14:00', '15:30']);
  });

  it('folga, férias, feriado e dia com horário diferente', () => {
    const h = horario(
      { 1: [{ de: '08:00', ate: '12:00' }], 5: [{ de: '08:00', ate: '12:00' }] },
      {
        excecoes: [
          { id: 'a', tipo: 'ferias', de: '2026-12-21', ate: '2027-01-04' },
          {
            id: 'b',
            tipo: 'especial',
            de: '2026-11-23',
            ate: '2026-11-23',
            periodos: [{ de: '18:00', ate: '19:00' }],
          },
          { id: 'c', tipo: 'folga', de: '2026-11-30', ate: '2026-11-30' },
          // Folga ganha do horário diferente no mesmo dia.
          {
            id: 'd',
            tipo: 'especial',
            de: '2026-11-30',
            ate: '2026-11-30',
            periodos: [{ de: '09:00', ate: '10:00' }],
          },
        ],
      },
    );
    expect(conferirHorario(h)).toEqual({});
    expect(horariosOferecidos(h, '2026-12-28')).toEqual([]);
    expect(horas(horariosOferecidos(h, '2026-11-23'))).toEqual(['18:00']);
    expect(horariosOferecidos(h, '2026-11-30')).toEqual([]);
    // Dia avulso com horário diferente num dia em que ela não atende (domingo).
    const h2 = {
      ...h,
      excecoes: [
        {
          id: 'e',
          tipo: 'especial' as const,
          de: '2026-11-22',
          ate: '2026-11-22',
          periodos: [{ de: '10:00', ate: '11:00' }],
        },
      ],
    };
    expect(horas(horariosOferecidos(h2, '2026-11-22'))).toEqual(['10:00']);
    // Feriado nacional: folga por padrão; dá para atender.
    const feriado = (d: string) => d === '2026-11-20';
    expect(horariosOferecidos(h, '2026-11-20', feriado)).toEqual([]);
    const atende = { ...h, regras: { ...h.regras, folgaFeriadosNacionais: false } };
    expect(horas(horariosOferecidos(atende, '2026-11-20', feriado))).toHaveLength(4);
  });

  it('o período de ontem que passa da meia-noite segue as exceções de ontem', () => {
    const h = horario(
      { 1: [{ de: '20:00', ate: '02:00' }] },
      { excecoes: [{ id: 'f', tipo: 'folga', de: SEG, ate: SEG }] },
    );
    expect(horariosOferecidos(h, TER)).toEqual([]);
    expect(periodosDaData(h, SEG)).toEqual([]);
    // Folga na terça não corta o que começou na segunda.
    const h2 = { ...h, excecoes: [{ id: 'g', tipo: 'folga' as const, de: TER, ate: TER }] };
    expect(horas(horariosOferecidos(h2, TER))).toEqual(['00:00', '01:00']);
  });

  it('sábado que passa da meia-noite chega ao domingo (volta da semana)', () => {
    const h = horario({ 6: [{ de: '22:00', ate: '01:00' }] });
    expect(horas(horariosOferecidos(h, '2026-11-22'))).toEqual(['00:00']);
  });

  it('confere períodos sobrepostos, pausas fora, horário igual e regras', () => {
    expect(
      conferirHorario(
        horario({
          1: [
            { de: '08:00', ate: '12:00' },
            { de: '11:00', ate: '13:00' },
          ],
        }),
      ),
    ).toHaveProperty('semana.1');
    expect(conferirHorario(horario({ 1: [{ de: '08:00', ate: '08:00' }] }))['semana.1']).toMatch(
      /mesma hora/,
    );
    expect(
      conferirHorario(
        horario({ 1: [{ de: '08:00', ate: '12:00', pausas: [{ de: '11:30', ate: '12:30' }] }] }),
      )['semana.1'],
    ).toMatch(/dentro do período/);
    // Segunda até 03:00 bate na terça que começa às 02:00.
    expect(
      conferirHorario(
        horario({ 1: [{ de: '22:00', ate: '03:00' }], 2: [{ de: '02:00', ate: '06:00' }] }),
      )['semana.1'],
    ).toMatch(/terça/);
    const h = horario({ 1: [{ de: '08:00', ate: '12:00' }] });
    expect(
      conferirHorario({ ...h, regras: { ...h.regras, duracaoMin: 5, diasAFrente: 90 } }),
    ).toEqual({
      'regras.duracaoMin': 'Use um número entre 10 e 240.',
      'regras.diasAFrente': 'Use um número entre 1 e 60.',
    });
    expect(
      conferirHorario({
        ...h,
        excecoes: [{ id: 'x', tipo: 'folga', de: '2026-12-02', ate: '2026-12-01' }],
      }).excecoes,
    ).toMatch(/antes/);
  });

  it('migra o expediente antigo sem perder nada', () => {
    const h = deExpedienteAntigo({ dias: [5, 1, 1, 9], de: '08:00', ate: '18:00' });
    expect(h?.semana.map((ps) => ps.map((p) => `${p.de}-${p.ate}`))).toEqual([
      [],
      ['08:00-18:00'],
      [],
      [],
      [],
      ['08:00-18:00'],
      [],
    ]);
    expect(h?.regras).toEqual(REGRAS_RESERVA_PADRAO);
    // A Agenda continua achando os mesmos horários (de hora em hora, sessão de 50 min).
    expect(horas(horariosOferecidos(h as HorarioAtendimento, SEG))).toHaveLength(10);
    expect(deExpedienteAntigo(null)).toBeNull();
    expect(deExpedienteAntigo({ dias: [], de: '08:00', ate: '18:00' })).toBeNull();
  });

  it('lê o que veio de fora limpando o que não serve', () => {
    const h = lerHorario({
      semana: [
        [],
        [
          { de: '20:00', ate: '02:00', pausas: [{ de: 'x', ate: '1' }] },
          { de: '25:00', ate: '1' },
        ],
      ],
      excecoes: [
        { id: 'a', tipo: 'invasor', de: '2026-01-01', ate: '2026-01-01' },
        { id: 'b', tipo: 'folga', de: '2026-01-01', ate: '2026-01-02', nome: ' Viagem ' },
      ],
      regras: { duracaoMin: 9999, intervaloMin: 15, folgaFeriadosNacionais: false },
    });
    expect(h?.semana[1]).toEqual([{ de: '20:00', ate: '02:00' }]);
    expect(h?.semana).toHaveLength(7);
    expect(h?.excecoes).toEqual([
      { id: 'b', tipo: 'folga', de: '2026-01-01', ate: '2026-01-02', nome: 'Viagem' },
    ]);
    expect(h?.regras).toEqual({
      ...REGRAS_RESERVA_PADRAO,
      intervaloMin: 15,
      folgaFeriadosNacionais: false,
    });
    expect(lerHorario({ semana: [] })).toBeNull();
    expect(lerHorario('lixo')).toBeNull();
  });

  it('textos do Kit WhatsApp e do Perfil no Google', () => {
    expect(
      resumoDoHorario(
        horario({
          1: [{ de: '08:00', ate: '18:00' }],
          2: [{ de: '08:00', ate: '18:00' }],
          3: [{ de: '08:00', ate: '18:00' }],
          4: [{ de: '08:00', ate: '18:00' }],
          5: [{ de: '08:00', ate: '18:00' }],
        }),
      ),
    ).toBe('segunda a sexta, das 08:00 às 18:00');
    const h = horario({
      1: [
        { de: '08:00', ate: '10:00' },
        { de: '20:00', ate: '02:00' },
      ],
      3: [
        { de: '08:00', ate: '10:00' },
        { de: '20:00', ate: '02:00' },
      ],
      6: [{ de: '09:00', ate: '13:00', pausas: [{ de: '11:00', ate: '11:30' }] }],
    });
    expect(resumoDoHorario(h)).toBe(
      'segunda e quarta, das 08:00 às 10:00 e das 20:00 às 02:00; sábado, das 09:00 às 11:00 e das 11:30 às 13:00',
    );
    expect(faixasDoDia(h.semana[6] ?? [])).toEqual(['09:00 às 11:00', '11:30 às 13:00']);
    expect(resumoDoHorario(null)).toBeNull();
  });
});
