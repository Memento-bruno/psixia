import { describe, expect, it } from 'vitest';
import { mostrarListaDeContas } from './conta';

describe('mostrarListaDeContas', () => {
  it('sempre mostra na primeira vez', () => {
    for (const p of ['google', 'microsoft'] as const)
      for (const f of ['nuvem', 'agenda', 'conta', 'email'] as const)
        expect(mostrarListaDeContas(p, f, false)).toBe(true);
  });
  it('a Microsoft sempre pede a conta, mesmo ao reconectar', () => {
    for (const f of ['nuvem', 'agenda', 'conta', 'email'] as const)
      expect(mostrarListaDeContas('microsoft', f, true)).toBe(true);
  });
  it('ligar a agenda ou o e-mail pede a conta, mesmo ao reconectar', () => {
    expect(mostrarListaDeContas('google', 'agenda', true)).toBe(true);
    expect(mostrarListaDeContas('google', 'email', true)).toBe(true);
  });
  it('o Google reabrindo o app entra direto', () => {
    expect(mostrarListaDeContas('google', 'conta', true)).toBe(false);
    expect(mostrarListaDeContas('google', 'nuvem', true)).toBe(false);
  });
});
