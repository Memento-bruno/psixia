import { describe, expect, it } from 'vitest';
import {
  buscarPacientes,
  correspondeBusca,
  cpfValido,
  dataBr,
  emailValido,
  fazAniversario,
  formatarCpf,
  hojeLocal,
  idade,
  lerDataBr,
  mascararCpf,
  normalizarCelular,
} from '../src';

// Nomes e CPFs inventados (CPFs válidos gerados só para teste).
const ana = { nome: 'Ana Beatriz Lopes', cpf: '52998224725', codigo: 'P000123' };
const jose = { nome: 'José Ângelo Prado', cpf: null, codigo: 'P000007' };

describe('busca', () => {
  it('acha pelo código com ou sem "P" e com ou sem zeros (problema 54 do legado)', () => {
    for (const t of ['P000123', 'p000123', 'P123', '123', '000123', 'p 123']) {
      expect(correspondeBusca(ana, t)).toBe(true);
    }
    expect(correspondeBusca(ana, 'P000124')).toBe(false);
  });
  it('ignora acentos e maiúsculas, e as palavras podem vir em qualquer ordem', () => {
    expect(correspondeBusca(jose, 'jose')).toBe(true);
    expect(correspondeBusca(jose, 'ANGELO')).toBe(true);
    expect(correspondeBusca(ana, 'lopes ana')).toBe(true);
    expect(correspondeBusca(ana, 'ana silva')).toBe(false);
  });
  it('acha pelo CPF, com ou sem máscara', () => {
    expect(correspondeBusca(ana, '529.982')).toBe(true);
    expect(correspondeBusca(ana, '52998224725')).toBe(true);
  });
  it('vazio acha todos, e a lista sai em ordem alfabética', () => {
    expect(buscarPacientes([jose, ana], '').map((p) => p.codigo)).toEqual(['P000123', 'P000007']);
  });
});

describe('validações', () => {
  it('CPF', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('52998224724')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(formatarCpf('52998224725')).toBe('529.982.247-25');
  });
  it('máscara do CPF ao digitar', () => {
    expect(mascararCpf('')).toBe('');
    expect(mascararCpf('529')).toBe('529');
    expect(mascararCpf('5299')).toBe('529.9');
    expect(mascararCpf('5299822')).toBe('529.982.2');
    expect(mascararCpf('5299822472')).toBe('529.982.247-2');
    expect(mascararCpf('52998224725')).toBe('529.982.247-25');
    expect(mascararCpf('529982247259999')).toBe('529.982.247-25');
    expect(mascararCpf('529.982.247-25')).toBe('529.982.247-25');
    expect(mascararCpf('abc5 2-9x')).toBe('529');
  });
  it('e-mail', () => {
    expect(emailValido('ana@exemplo.com.br')).toBe(true);
    expect(emailValido('ana@exemplo')).toBe(false);
    expect(emailValido('ana exemplo@x.com')).toBe(false);
  });
  it('celular para o WhatsApp, inclusive o DDD 55 que o app antigo errava', () => {
    expect(normalizarCelular('(55) 99999-8888')).toBe('+5555999998888');
    expect(normalizarCelular('(11) 98888-7777')).toBe('+5511988887777');
    expect(normalizarCelular('+351 912 345 678')).toBe('+351912345678');
    expect(normalizarCelular('5511988887777')).toBe('+5511988887777');
    expect(normalizarCelular('() -')).toBeNull();
  });
});

describe('datas', () => {
  it('converte entre ISO e o formato brasileiro', () => {
    expect(dataBr('2026-10-21')).toBe('21/10/2026');
    expect(lerDataBr('21/10/2026')).toBe('2026-10-21');
    expect(lerDataBr('1/2/2026')).toBe('2026-02-01');
    expect(lerDataBr('31/02/2026')).toBeNull();
    expect(hojeLocal(new Date(2026, 9, 21, 23, 59))).toBe('2026-10-21');
  });
  it('idade e aniversário', () => {
    expect(idade('1990-10-22', '2026-10-21')).toBe(35);
    expect(idade('1990-10-21', '2026-10-21')).toBe(36);
    expect(idade('2030-01-01', '2026-10-21')).toBeNull();
    expect(fazAniversario('1990-10-21', '2026-10-21')).toBe(true);
    expect(fazAniversario('2000-02-29', '2026-02-28')).toBe(true);
    expect(fazAniversario('2000-02-29', '2028-02-28')).toBe(false);
  });
});
