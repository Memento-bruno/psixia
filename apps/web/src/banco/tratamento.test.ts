import { describe, expect, it } from 'vitest';
import { tituloDe } from './tratamento';

describe('tratamento', () => {
  it('título padrão segue o gênero; o escolhido vence', () => {
    expect(tituloDe({ genero: 'f', titulo: null })).toBe('Psicóloga');
    expect(tituloDe({ genero: 'm', titulo: null })).toBe('Psicólogo');
    expect(tituloDe({ genero: 'm', titulo: 'Psi' })).toBe('Psi');
  });
});
