import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as cv from '../src/converter';

describe('datas', () => {
  it.each([
    ['15/03/2024', '2024-03-15'],
    ['5/3/2024', '2024-03-05'],
    ['2024-03-15', '2024-03-15'],
    ['2024-03-15 10:00:00', '2024-03-15'],
    ['29/02/2024', '2024-02-29'],
  ])('%s → %s', (de, para) => expect(cv.data(de)).toEqual({ valor: para }));

  it.each(['31/02/2024', '29/02/2023', '2024/13/01', 'ontem', '00/00/0000'])(
    '%s é inválida, vai para o relatório e não bloqueia',
    (v) => expect(cv.data(v)).toEqual({ valor: null, aviso: 'data_invalida' }),
  );

  it('vazio e máscara vazia viram nulo sem aviso', () => {
    expect(cv.data('')).toEqual({ valor: null });
    expect(cv.data('//')).toEqual({ valor: null });
    expect(cv.data(null)).toEqual({ valor: null });
  });

  it('qualquer data DD/MM/AAAA válida volta igual', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('1900-01-01'), max: new Date('2100-12-31'), noInvalidDate: true }),
        (d) => {
          const iso = d.toISOString().slice(0, 10);
          const [a, m, dia] = iso.split('-');
          expect(cv.data(`${dia}/${m}/${a}`).valor).toBe(iso);
        },
      ),
    );
  });

  it('01/01/2000 é o valor padrão do app antigo: importa sem confirmar', () => {
    expect(cv.nascimento('01/01/2000')).toEqual({
      valor: '2000-01-01',
      confirmado: false,
      aviso: 'nascimento_padrao_01_01_2000',
    });
    expect(cv.nascimento('10/05/1990')).toEqual({ valor: '1990-05-10', confirmado: true });
  });
});

describe('dinheiro em centavos', () => {
  it.each([
    [150, 15000],
    [150.5, 15050],
    [99.99, 9999],
    [0.285, 29],
    [0, 0],
  ])('REAL %s → %s', (de, para) => expect(cv.centavos(de).valor).toBe(para));

  it.each([
    ['150,00', 15000],
    ['120,5', 12050],
    ['1.500,00', 150000],
    ['150.00', 15000],
    ['80', 8000],
    ['R$ 150,00', 15000],
    ['0,99', 99],
    ['10,005', 1001],
  ])('texto %s → %s, com aviso', (de, para) => {
    expect(cv.centavos(de)).toEqual({ valor: para, aviso: 'valor_em_texto' });
  });

  it.each(['abc', '1,2,3', '15O,00'])('%s é ilegível', (v) =>
    expect(cv.centavos(v)).toEqual({ valor: null, aviso: 'valor_ilegivel' }),
  );

  it('texto "N,CC" sempre dá N*100+CC, sem erro de ponto flutuante', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 0, max: 99 }),
        (n, c) => {
          expect(cv.centavos(`${n},${String(c).padStart(2, '0')}`).valor).toBe(n * 100 + c);
        },
      ),
    );
  });
});

describe('hora da sessão', () => {
  it.each([
    ['08h', { inicio: '08:00', duracaoMin: null }],
    ['09H', { inicio: '09:00', duracaoMin: null, aviso: 'hora_fora_do_padrao' }],
    ['8h30', { inicio: '08:30', duracaoMin: null, aviso: 'hora_fora_do_padrao' }],
    ['14:15', { inicio: '14:15', duracaoMin: null, aviso: 'hora_fora_do_padrao' }],
    ['19', { inicio: '19:00', duracaoMin: null, aviso: 'hora_fora_do_padrao' }],
    ['07h-08h', { inicio: '07:00', duracaoMin: 60, aviso: 'hora_intervalo' }],
    ['07h às 08h30', { inicio: '07:00', duracaoMin: 90, aviso: 'hora_intervalo' }],
    ['10h-09h', { inicio: '10:00', duracaoMin: null, aviso: 'hora_intervalo_invalido' }],
    ['25h', { inicio: null, duracaoMin: null, aviso: 'hora_invalida' }],
    ['manhã', { inicio: null, duracaoMin: null, aviso: 'hora_invalida' }],
    ['', { inicio: null, duracaoMin: null }],
  ])('%s', (de, para) => expect(cv.hora(de)).toEqual(para));
});

describe('documentos e contato', () => {
  it('CPF fica só com dígitos e é validado', () => {
    expect(cv.cpf('529.982.247-25')).toEqual({ valor: '52998224725' });
    expect(cv.cpf('123.456.789-00')).toEqual({ valor: '12345678900', aviso: 'cpf_invalido' });
    expect(cv.cpf('..-')).toEqual({ valor: null });
  });

  it.each([
    ['(11) 99999-8888', '+5511999998888'],
    ['11999998888', '+5511999998888'],
    ['+55 11 99999-8888', '+5511999998888'],
    ['5511999998888', '+5511999998888'],
    ['011999998888', '+5511999998888'],
    ['(31) 3333-4444', '+553133334444'],
    ['+351 912 345 678', '+351912345678'],
  ])('celular %s → %s', (de, para) => expect(cv.celularE164(de).valor).toBe(para));

  it('celular que não dá para normalizar fica só no original', () => {
    expect(cv.celularE164('12345')).toEqual({ valor: null, aviso: 'celular_nao_normalizado' });
  });

  it.each(['() -', '..-', '//', '-', '  ', '(  )      -    '])(
    'máscara vazia "%s" vira nulo',
    (v) => expect(cv.texto(v)).toBeNull(),
  );

  it('status', () => {
    expect(cv.status('Ativo').valor).toBe('ativo');
    expect(cv.status('Inativo').valor).toBe('inativo');
    expect(cv.status('Recebeu Alta').valor).toBe('alta');
    expect(cv.status(null).valor).toBe('ativo');
    expect(cv.status('Pausado')).toEqual({ valor: 'ativo', aviso: 'status_desconhecido' });
  });

  it('presença', () => {
    expect(cv.presenca(1).valor).toBe('presente');
    expect(cv.presenca(0).valor).toBe('falta');
    expect(cv.presenca(null).valor).toBeNull();
    expect(cv.presenca(7).aviso).toBe('presenca_invalida');
  });
});

describe('formatos raros do banco antigo (caça de bugs 1, nº 11, 5, 7 e 8)', () => {
  it('ano com 2 dígitos e data seguida de hora', () => {
    expect(cv.data('05/03/24')).toEqual({ valor: '2024-03-05', aviso: 'data_ano_com_2_digitos' });
    expect(cv.data('10/05/85')).toEqual({ valor: '1985-05-10', aviso: 'data_ano_com_2_digitos' });
    expect(cv.data('06/03/2024 10:00')).toEqual({ valor: '2024-03-06' });
    expect(cv.data('31/02/24')).toEqual({ valor: null, aviso: 'data_invalida' });
  });

  it('hora com segundos', () => {
    expect(cv.hora('08:00:00')).toEqual({
      inicio: '08:00',
      duracaoMin: null,
      aviso: 'hora_fora_do_padrao',
    });
    expect(cv.hora('07:00:00-08:30:00')).toEqual({
      inicio: '07:00',
      duracaoMin: 90,
      aviso: 'hora_intervalo',
    });
  });

  it('valor no formato americano e "r$" minúsculo', () => {
    expect(cv.centavos('1,500.00')).toEqual({ valor: 150000, aviso: 'valor_em_texto' });
    expect(cv.centavos('r$ 150')).toEqual({ valor: 15000, aviso: 'valor_em_texto' });
    // Sem o ponto no fim continua a leitura brasileira.
    expect(cv.centavos('1,500')).toEqual({ valor: 150, aviso: 'valor_em_texto' });
  });

  it('CPF gravado como número recupera os zeros do começo', () => {
    expect(cv.cpf(4744645712)).toEqual({ valor: '04744645712' });
    expect(cv.cpf('4744645712')).toEqual({ valor: '04744645712' });
    // Se com os zeros não fica válido, entra como veio (com o aviso).
    expect(cv.cpf(1234567891)).toEqual({ valor: '1234567891', aviso: 'cpf_invalido' });
  });

  it('o país do app antigo vira a nacionalidade', () => {
    expect(cv.nacionalidade('Brasil')).toBe('Brasileira');
    expect(cv.nacionalidade(' brasil ')).toBe('Brasileira');
    expect(cv.nacionalidade('Venezuela')).toBe('Venezuelana');
    expect(cv.nacionalidade('Estados Unidos')).toBe('Estadunidense');
    expect(cv.nacionalidade('Japão')).toBe('Japonesa');
    expect(cv.nacionalidade('Brasileira')).toBe('Brasileira');
    expect(cv.nacionalidade('Holanda')).toBe('Holanda');
    expect(cv.nacionalidade('')).toBeNull();
  });

  it('texto clínico gravado como bytes UTF-8 é lido; bytes que não são texto ficam de fora', () => {
    expect(cv.textoLongo(new TextEncoder().encode('Evolução em bytes'))).toBe('Evolução em bytes');
    expect(cv.textoLongo(new Uint8Array([0xff, 0xfe, 0x00]))).toBeNull();
  });
});
