import { migrarChavesLocais } from '@psixia/ui';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Storage na memória, com a mesma interface do navegador. */
function armazenamento(inicial: Record<string, string>): Storage {
  const m = new Map(Object.entries(inicial));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const tudo = (s: Storage) =>
  Object.fromEntries(
    Array.from({ length: s.length }, (_, i) => s.key(i) as string).map((k) => [k, s.getItem(k)]),
  );

afterEach(() => vi.unstubAllGlobals());

describe('chaves antigas do navegador (psieasy.* → psixia.*)', () => {
  it('traz cada chave antiga uma vez, sem passar por cima da nova', () => {
    const local = armazenamento({
      'psieasy.tema': 'escuro',
      'psieasy.nuvem.provedor': '"google"',
      'psieasy.cor': 'velha',
      'psixia.cor': 'nova',
      'psixia.agenda.visao': 'semana',
      outra: 'fica',
    });
    const sessao = armazenamento({ 'psieasy.nuvem.acesso': '"token"' });
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', sessao);
    migrarChavesLocais();
    expect(tudo(local)).toEqual({
      'psixia.tema': 'escuro',
      'psixia.nuvem.provedor': '"google"',
      'psixia.cor': 'nova',
      'psixia.agenda.visao': 'semana',
      outra: 'fica',
    });
    expect(tudo(sessao)).toEqual({ 'psixia.nuvem.acesso': '"token"' });
    // Rodar de novo não muda nada.
    migrarChavesLocais();
    expect(local.getItem('psixia.tema')).toBe('escuro');
  });

  it('sem armazenamento no navegador, não quebra', () => {
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('sessionStorage', undefined);
    expect(() => migrarChavesLocais()).not.toThrow();
  });
});
