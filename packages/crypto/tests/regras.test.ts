import { describe, expect, it } from 'vitest';
import { fraquezaDaSenha } from '../src/regras';

describe('senha nova fácil de adivinhar', () => {
  it.each([
    'curta',
    '12345678',
    '15031985',
    '01/02/1990',
    'aaaaaaaa',
    'abababab',
    'abcdefgh',
    '87654321',
    'qwertyui',
    'senha123',
    'Senha@2024',
    'psicologa1',
    'Psicóloga!',
    'psixia2026',
  ])('recusa %s', (senha) => {
    expect(fraquezaDaSenha(senha)).not.toBeNull();
  });

  it.each([
    'uma senha de teste',
    'senha de teste 123',
    'café com leite às 7',
    'Girassol-azul-42',
    '418520963174',
    'senha123 do consultório da ana',
  ])('aceita %s', (senha) => {
    expect(fraquezaDaSenha(senha)).toBeNull();
  });
});
