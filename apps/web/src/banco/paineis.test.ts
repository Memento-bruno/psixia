import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { describe, expect, it } from 'vitest';
import { obterArrumacao, salvarArrumacao } from './paineis';

function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

describe('arrumação do painel no banco', () => {
  it('guarda e troca a arrumação numa linha só', () => {
    const b = novo();
    expect(obterArrumacao(b)).toBeNull();
    salvarArrumacao(b, [{ id: 'nuvem', visivel: true }], new Date('2026-10-23T10:00:00Z'));
    salvarArrumacao(b, [{ id: 'sessoes', visivel: false }], new Date('2026-10-23T11:00:00Z'));
    expect(obterArrumacao(b)).toEqual([{ id: 'sessoes', visivel: false }]);
    expect(b.all('SELECT id FROM paineis')).toHaveLength(1);
  });
});
