import { describe, expect, it } from 'vitest';
import {
  emailSeguro,
  filtrarEmail,
  filtrarNome,
  filtrarTexto,
  juntarNaturalidade,
  lerNaturalidade,
  mascararTelefone,
  nomeValido,
  telefoneValido,
  textoValido,
} from '../src';

describe('formatos fixos do cadastro', () => {
  it('nome: só letras, acentos, espaço e a pontuação de nomes', () => {
    expect(filtrarNome("Maria-José D'Ávila Jr.")).toBe("Maria-José D'Ávila Jr.");
    expect(filtrarNome("Ana'; DROP TABLE pacientes;--")).toBe("Ana' DROP TABLE pacientes--");
    expect(filtrarNome('Ana\n\tLopes 123 <b>')).toBe('Ana Lopes b');
    expect(filtrarNome('x'.repeat(200))).toHaveLength(120);
    expect(nomeValido('São José dos Campos')).toBe(true);
    expect(nomeValido('Ana;')).toBe(false);
  });

  it('profissão e formação aceitam números e um pouco mais de pontuação', () => {
    expect(filtrarTexto('Técnico em TI (nível 2), 3º ano & estágio')).toBe(
      'Técnico em TI (nível 2), 3º ano & estágio',
    );
    expect(filtrarTexto('a;b<c>{d}`e`')).toBe('abcde');
    expect(textoValido('Psicologia/UFMG')).toBe(true);
    expect(textoValido('x'.repeat(81))).toBe(false);
  });

  it('e-mail: sem espaços nem quebras; só caracteres comuns de endereço', () => {
    expect(filtrarEmail(' ana @ex.com\r\nBcc: x@y.com')).toBe('ana@ex.comBcc:x@y.com');
    expect(emailSeguro('ana.lopes+psi@exemplo.com.br')).toBe(true);
    expect(emailSeguro('ana@ex.com\r\nBcc: x@y.com')).toBe(false);
    expect(emailSeguro('ana<x>@ex.com')).toBe(false);
  });

  it('telefone: máscara do Brasil e do exterior', () => {
    expect(mascararTelefone('11988887777')).toBe('(11) 98888-7777');
    expect(mascararTelefone('1133334444')).toBe('(11) 3333-4444');
    expect(mascararTelefone('(11) 9888')).toBe('(11) 9888');
    expect(mascararTelefone('abc')).toBe('');
    expect(mascararTelefone('+351 912345678')).toBe('+351 912345678');
    expect(mascararTelefone('+351912345678')).toBe('+351912345678');
    expect(telefoneValido('(11) 98888-7777')).toBe(true);
    expect(telefoneValido('+351 912345678')).toBe(true);
    expect(telefoneValido('(11) 9888')).toBe(false);
    expect(telefoneValido('11 98888-7777; x')).toBe(false);
  });

  it('naturalidade: cidade e UF, e lê a cidade sozinha do app antigo', () => {
    expect(lerNaturalidade('Campinas - SP')).toEqual({ cidade: 'Campinas', uf: 'SP' });
    expect(lerNaturalidade('Belo Horizonte/mg')).toEqual({ cidade: 'Belo Horizonte', uf: 'MG' });
    expect(lerNaturalidade('Lisboa')).toEqual({ cidade: 'Lisboa', uf: '' });
    expect(lerNaturalidade('Rio - XX')).toEqual({ cidade: 'Rio - XX', uf: '' });
    expect(juntarNaturalidade(' Campinas ', 'SP')).toBe('Campinas - SP');
    expect(juntarNaturalidade('', 'SP')).toBe('');
  });
});

describe('link da reunião', () => {
  it('só https vira link', async () => {
    const { linkHttps } = await import('../src');
    expect(linkHttps(' https://meet.google.com/abc-defg-hij ')).toBe(
      'https://meet.google.com/abc-defg-hij',
    );
    expect(linkHttps('http://meet.google.com/x')).toBeNull();
    expect(linkHttps('javascript:alert(1)')).toBeNull();
    expect(linkHttps('https://a b')).toBeNull();
    expect(linkHttps(null)).toBeNull();
  });
});
