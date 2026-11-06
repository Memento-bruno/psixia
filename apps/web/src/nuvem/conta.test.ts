import { afterEach, describe, expect, it, vi } from 'vitest';
import { mostrarListaDeContas, renovarGoogle, renovarMicrosoft } from './conta';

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

describe('renovar o acesso sem perder a renovação guardada', () => {
  const responder = (status: number, corpo: unknown) =>
    vi.fn(async () => new Response(JSON.stringify(corpo), { status }));
  afterEach(() => vi.unstubAllGlobals());

  it('Google pela ponte: só "invalid_grant" quer dizer que a renovação não vale mais', async () => {
    vi.stubGlobal('fetch', responder(400, { error: 'invalid_grant' }));
    await expect(renovarGoogle('r')).resolves.toBeNull();
    // A ponte sem o segredo (503), o Google fora do ar ou ocupado: passageiro, lança sem apagar.
    for (const [status, corpo] of [
      [503, { error: 'sem_chave' }],
      [503, { error: 'temporarily_unavailable' }],
      [400, { error: 'temporarily_unavailable' }],
      [502, { error: 'temporarily_unavailable' }],
      [429, { error: 'muitos_pedidos' }],
      [500, {}],
    ] as const) {
      vi.stubGlobal('fetch', responder(status, corpo));
      await expect(renovarGoogle('r'), `${status} ${JSON.stringify(corpo)}`).rejects.toThrow();
    }
    vi.stubGlobal('fetch', responder(200, { access_token: 'novo', expires_in: 3600 }));
    await expect(renovarGoogle('r')).resolves.toMatchObject({ token: 'novo', renovacao: 'r' });
  });

  it('Microsoft: 503 ou 429 é passageiro; a renovação recusada (400) é esquecida', async () => {
    vi.stubGlobal('fetch', responder(400, { error: 'invalid_grant' }));
    await expect(renovarMicrosoft('r', 'conta')).resolves.toBeNull();
    for (const status of [429, 500, 503]) {
      vi.stubGlobal('fetch', responder(status, { error: 'temporarily_unavailable' }));
      await expect(renovarMicrosoft('r', 'conta'), String(status)).rejects.toThrow();
    }
  });
});
