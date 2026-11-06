import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mostrarListaDeContas,
  navegadorDoIphone,
  provaDoCodigo,
  RECUSA_OUTRO_NAVEGADOR,
  renovarGoogle,
  renovarMicrosoft,
  sortearCodigo,
  voltaSemPedido,
} from './conta';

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

const ESTADO = 'S'.repeat(43);
const UA = {
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  // O iPad se apresenta como Mac; só a tela de toque o denuncia.
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  android:
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  windows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

describe('volta do login sem o pedido neste navegador (golpe do link)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function espiarFetch() {
    const f = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{"ok":true}'));
    vi.stubGlobal('fetch', f);
    return f;
  }
  const volta = (q: string) => new URLSearchParams(q);

  it('reconhece o iPhone e o iPad (também o iPad que diz ser Mac)', () => {
    expect(navegadorDoIphone(UA.iphone, 5)).toBe('iPhone');
    expect(navegadorDoIphone(UA.ipad, 5)).toBe('iPad');
    expect(navegadorDoIphone(UA.ipad, 0)).toBeNull(); // Mac de verdade
    expect(navegadorDoIphone(UA.android, 5)).toBeNull();
    expect(navegadorDoIphone(UA.windows, 0)).toBeNull();
  });

  it('fora do iPhone e do iPad, recusa e não manda nada', async () => {
    const f = espiarFetch();
    for (const [ua, toques] of [
      [UA.android, 5],
      [UA.windows, 0],
      [UA.ipad, 0],
    ] as const) {
      const r = voltaSemPedido(ESTADO, volta(`code=C&state=${ESTADO}`), ua, toques);
      expect(r).toEqual({ texto: RECUSA_OUTRO_NAVEGADOR });
    }
    await Promise.resolve();
    expect(f).not.toHaveBeenCalled();
  });

  it('no iPhone, avisa e só manda depois do toque, com a prova e sem o código de 6 números', async () => {
    const f = espiarFetch();
    const r = voltaSemPedido(ESTADO, volta(`code=codigo-do-google&state=${ESTADO}`), UA.iphone, 5);
    expect(r.texto).toContain('Só continue se você acabou de tocar em Entrar no Psixia');
    expect(r.texto).toContain('Nunca passe o código abaixo para ninguém, nem por WhatsApp.');
    expect(r.confirmar).toBeTypeOf('function');
    await Promise.resolve();
    expect(f).not.toHaveBeenCalled();

    const fim = await r.confirmar?.();
    const numero = fim && 'codigo' in fim ? fim.codigo : '';
    expect(numero).toMatch(/^\d{6}$/);
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] ?? [];
    expect(url).toBe(`/api/recado?estado=${ESTADO}`);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      codigo: 'codigo-do-google',
      prova: await provaDoCodigo(ESTADO, numero),
    });
    expect(String(init?.body)).not.toContain(numero);
  });

  it('a ponte fora do ar: avisa e não mostra código', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 503 })),
    );
    const r = voltaSemPedido(ESTADO, volta(`code=C&state=${ESTADO}`), UA.iphone, 5);
    expect(await r.confirmar?.()).toEqual({
      erro: expect.stringContaining('não deu para avisá-lo'),
    });
  });

  it('erro do login, "state" errado ou sem código: só o texto, nada vai para a ponte', async () => {
    const f = espiarFetch();
    expect(
      voltaSemPedido(ESTADO, volta(`error=access_denied&state=${ESTADO}`), UA.iphone, 5).confirmar,
    ).toBeUndefined();
    expect(
      voltaSemPedido('curto', volta('code=C&state=curto'), UA.iphone, 5).confirmar,
    ).toBeUndefined();
    expect(
      voltaSemPedido(ESTADO, volta(`access_token=T&state=${ESTADO}`), UA.iphone, 5).confirmar,
    ).toBeUndefined();
    await Promise.resolve();
    expect(f).not.toHaveBeenCalled();
  });

  it('o código sorteado tem sempre 6 números', () => {
    const vistos = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const c = sortearCodigo();
      expect(c).toMatch(/^\d{6}$/);
      vistos.add(c);
    }
    expect(vistos.size).toBeGreaterThan(490);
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
