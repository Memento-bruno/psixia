import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { obterIdentidade, salvarIdentidade } from './identidade';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

describe('identidade da clínica', () => {
  it('começa sem cor (a do Psixia) e guarda a cor escolhida, normalizada', () => {
    const b = novo();
    expect(obterIdentidade(b)).toEqual({ cor: null });
    salvarIdentidade(b, { cor: '#2E8B57' });
    expect(obterIdentidade(b)).toEqual({ cor: '#2e8b57' });
    salvarIdentidade(b, { cor: null });
    expect(obterIdentidade(b)).toEqual({ cor: null });
  });

  it('recusa o que não é cor', () => {
    expect(() => salvarIdentidade(novo(), { cor: 'verde' })).toThrow('Cor inválida');
  });
});
