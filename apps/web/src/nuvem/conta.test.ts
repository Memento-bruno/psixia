import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  escoposDoLogin,
  GOOGLE_VERIFICADO,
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

describe('permissões do login (publicação, 18/11)', () => {
  const SENSIVEIS = /calendar\.readonly|calendar\.events|gmail/;
  it('sem a verificação do Google, entrar pela conta Google pede só a pasta do app', () => {
    expect(GOOGLE_VERIFICADO).toBe(false);
    expect(escoposDoLogin('conta', 'google')).toBe('https://www.googleapis.com/auth/drive.appdata');
    expect(escoposDoLogin('nuvem', 'google')).not.toMatch(SENSIVEIS);
  });
  it('a agenda e o e-mail continuam pedindo as permissões deles, à parte', () => {
    expect(escoposDoLogin('agenda', 'google')).toContain('calendar.readonly');
    expect(escoposDoLogin('email', 'google')).toContain('gmail.send');
  });
  it('a Microsoft continua ligando a agenda junto com a conta', () => {
    expect(escoposDoLogin('conta', 'microsoft')).toContain('Calendars.ReadWrite');
  });
});

/** Storage na memória, com a mesma interface do navegador. */
function armazenamento(inicial: Record<string, string> = {}): Storage {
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
  JSON.stringify(Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i) ?? '')]));

describe('acessos à conta só na memória (06/11)', () => {
  let local: Storage;
  let sessao: Storage;
  beforeEach(() => {
    vi.resetModules();
    local = armazenamento();
    sessao = armazenamento();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', sessao);
    vi.stubGlobal('location', {
      origin: 'https://psixia.test',
      pathname: '/app/',
      hash: '#/agenda',
      search: '',
      replace: vi.fn(),
      assign: vi.fn(),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const acesso = {
    provedor: 'microsoft' as const,
    token: 'ACESSO-SECRETO',
    expiraEm: Date.now() + 3_600_000,
    renovacao: 'RENOVACAO-SECRETA',
  };

  it('guardarAcesso nunca grava o acesso nem a renovação em armazenamento do navegador', async () => {
    const c = await import('./conta');
    for (const f of ['nuvem', 'agenda', 'email', 'conta'] as const) c.guardarAcesso(acesso, f);
    for (const s of [local, sessao]) expect(tudo(s)).not.toContain('SECRET');
    // Só o nome da conta fica lembrado (para a próxima entrada).
    expect(local.getItem('psixia.nuvem.provedor')).toBe('"microsoft"');
    expect(c.acessoGuardado('nuvem', 'microsoft')?.token).toBe('ACESSO-SECRETO');
    expect(c.acessoGuardado('agenda', 'microsoft')?.token).toBe('ACESSO-SECRETO');
    expect((await c.acessoValido('email', 'microsoft'))?.renovacao).toBe('RENOVACAO-SECRETA');
  });

  it('o bloqueio esquece todos os acessos da memória', async () => {
    const c = await import('./conta');
    c.guardarAcesso(acesso, 'conta');
    c.guardarAcesso(acesso, 'email');
    c.esquecerAcessos();
    expect(c.acessoGuardado('nuvem', 'microsoft')).toBeNull();
    expect(c.acessoGuardado('agenda', 'microsoft')).toBeNull();
    expect(await c.acessoValido('email', 'microsoft')).toBeNull();
  });

  it('esquecerToken tira da memória só os acessos daquele token', async () => {
    const c = await import('./conta');
    c.guardarAcesso(acesso, 'conta');
    c.guardarAcesso({ ...acesso, token: 'OUTRO' }, 'email');
    c.esquecerToken('ACESSO-SECRETO');
    expect(c.acessoGuardado('nuvem', 'microsoft')).toBeNull();
    expect(c.acessoGuardado('agenda', 'microsoft')).toBeNull();
    expect(c.acessoGuardado('email', 'microsoft')?.token).toBe('OUTRO');
  });

  it('apaga os acessos que versões antigas deixaram no sessionStorage', async () => {
    const velho = JSON.stringify(acesso);
    sessao.setItem('psixia.nuvem.acesso', velho);
    sessao.setItem('psixia.agenda.acesso.google', velho);
    sessao.setItem('psixia.email.acesso.microsoft', velho);
    sessao.setItem('psixia.painel.filtro', '{}');
    const c = await import('./conta');
    c.apagarAcessosAntigos();
    expect(tudo(sessao)).not.toContain('SECRET');
    expect(sessao.getItem('psixia.painel.filtro')).toBe('{}');
    // E não volta a ler de lá.
    sessao.setItem('psixia.nuvem.acesso', velho);
    expect(c.acessoGuardado('nuvem', 'microsoft')).toBeNull();
  });

  it('login "nesta janela": a volta deixa só o código, e o app troca ao abrir', async () => {
    const c = await import('./conta');
    // O pedido que entrarNestaJanela deixou (com o verificador do PKCE).
    local.setItem(
      'psixia.entrar.ESTADO',
      JSON.stringify({
        provedor: 'microsoft',
        verificador: 'VERIFICADOR',
        modo: 'aqui',
        finalidade: 'conta',
        criadoEm: Date.now(),
      }),
    );
    sessao.setItem('psixia.nuvem.volta', '"#/agenda"');
    vi.stubGlobal('history', { replaceState: vi.fn() });
    (location as unknown as { search: string }).search = '?code=CODIGO&state=ESTADO';
    const buscar = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({
        access_token: 'ACESSO-SECRETO',
        refresh_token: 'RENOVACAO-SECRETA',
        expires_in: 3600,
      }),
    );
    vi.stubGlobal('fetch', buscar);
    await c.concluirLogin();
    // A página de volta não troca o código: nenhum acesso passa pelo armazenamento da aba.
    expect(buscar).not.toHaveBeenCalled();
    expect(location.replace).toHaveBeenCalledWith('https://psixia.test/app/#/agenda');
    expect(tudo(sessao)).not.toContain('SECRET');
    expect(tudo(local)).not.toContain('SECRET');

    // O app abre de novo (módulo novo) e troca o código pelo acesso, que fica só na memória.
    vi.resetModules();
    const app = await import('./conta');
    const r = await app.acessoQueVoltou('conta');
    expect(r?.acesso?.renovacao).toBe('RENOVACAO-SECRETA');
    expect(buscar).toHaveBeenCalledTimes(1);
    const corpo = String(buscar.mock.calls[0]?.[1]?.body);
    expect(corpo).toContain('code=CODIGO');
    expect(corpo).toContain('code_verifier=VERIFICADOR');
    expect(app.acessoGuardado('nuvem', 'microsoft')?.token).toBe('ACESSO-SECRETO');
    expect(tudo(sessao)).toBe('[]');
    expect(tudo(local)).not.toContain('SECRET');
    // Uma vez só.
    expect(await app.acessoQueVoltou('conta')).toBeNull();
  });
});

describe('revogarNoGoogle', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('revoga cada token uma vez e nunca falha (sem internet, a limpeza segue)', async () => {
    const buscar = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => {
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', buscar);
    const { revogarNoGoogle } = await import('./conta');
    await expect(revogarNoGoogle(['a', 'b', 'a'])).resolves.toBeUndefined();
    expect(buscar).toHaveBeenCalledTimes(2);
    expect(buscar.mock.calls[0]?.[0]).toBe('https://oauth2.googleapis.com/revoke');
    expect(String(buscar.mock.calls[0]?.[1]?.body)).toBe('token=a');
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
    await expect(renovarGoogle('r', 'nuvem')).resolves.toBeNull();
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
      await expect(
        renovarGoogle('r', 'nuvem'),
        `${status} ${JSON.stringify(corpo)}`,
      ).rejects.toThrow();
    }
    vi.stubGlobal('fetch', responder(200, { access_token: 'novo', expires_in: 3600 }));
    await expect(renovarGoogle('r', 'nuvem')).resolves.toMatchObject({
      token: 'novo',
      renovacao: 'r',
    });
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

describe('renovação que dura: entrar de novo só se a conta recusar (26/11)', () => {
  let local: Storage;
  let sessao: Storage;
  let estados: Record<string, boolean>;
  let buscar: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.resetModules();
    local = armazenamento();
    sessao = armazenamento();
    vi.stubGlobal('localStorage', local);
    vi.stubGlobal('sessionStorage', sessao);
    vi.stubGlobal('location', {
      origin: 'https://psixia.test',
      pathname: '/app/',
      hash: '#/agenda',
      search: '',
      replace: vi.fn(),
      assign: vi.fn(),
    });
    estados = { '/api/google/estado': true, '/api/microsoft/estado': true };
    buscar = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url in estados) return Response.json({ pronto: estados[url] });
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', buscar);
  });
  afterEach(() => vi.unstubAllGlobals());

  /** O endereço de login que entrarNestaJanela abriu. */
  async function loginDe(
    provedor: 'google' | 'microsoft',
    reconectar: boolean,
    finalidade: 'conta' | 'agenda' | 'email',
  ) {
    const c = await import('./conta');
    await c.entrarNestaJanela(provedor, reconectar, finalidade);
    const chamadas = (location.assign as ReturnType<typeof vi.fn>).mock.calls;
    return new URL(String(chamadas[chamadas.length - 1]?.[0]));
  }

  it('Google: reconectando sem renovação neste aparelho, pede "consent" (senão vem sem ela)', async () => {
    for (const f of ['conta', 'agenda', 'email'] as const) {
      const u = await loginDe('google', true, f);
      expect(u.searchParams.get('prompt'), f).toContain('consent');
      expect(u.searchParams.get('access_type')).toBe('offline');
    }
  });

  it('Google: com a renovação deste aparelho guardada, reabrir o app entra direto', async () => {
    const c = await import('./conta');
    c.guardarAcesso(
      {
        provedor: 'google',
        token: 'A',
        expiraEm: Date.now() + 3_600_000,
        renovacao: 'R',
        escopos: 'https://www.googleapis.com/auth/drive.appdata',
      },
      'conta',
    );
    // Só uma marca fica no navegador, nunca a renovação.
    expect(tudo(local)).not.toContain('"R"');
    expect(c.temRenovacao('google', 'conta')).toBe(true);
    expect((await loginDe('google', true, 'conta')).searchParams.get('prompt')).toBeNull();
    // A agenda é outro acesso: sem a renovação dela, pede.
    expect((await loginDe('google', true, 'agenda')).searchParams.get('prompt')).toContain(
      'consent',
    );
    // O primeiro login sempre pede.
    expect((await loginDe('google', false, 'conta')).searchParams.get('prompt')).toContain(
      'consent',
    );
  });

  it('Google recusou a renovação: a marca sai e o próximo login pede "consent"', async () => {
    const c = await import('./conta');
    c.marcarRenovacao('google', 'nuvem', true);
    buscar.mockImplementationOnce(async () =>
      Response.json({ error: 'invalid_grant' }, { status: 400 }),
    );
    expect(await c.renovarGoogle('R', 'nuvem')).toBeNull();
    expect(c.temRenovacao('google', 'conta')).toBe(false);
    expect((await loginDe('google', true, 'conta')).searchParams.get('prompt')).toContain(
      'consent',
    );
  });

  it('Microsoft com a ponte: volta em entrar/microsoft/ e troca o código pela ponte', async () => {
    const u = await loginDe('microsoft', true, 'agenda');
    expect(u.origin + u.pathname).toBe(
      'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    );
    expect(u.searchParams.get('redirect_uri')).toBe('https://psixia.test/app/entrar/microsoft/');
    expect(u.searchParams.get('scope')).toContain('offline_access');
    const estado = u.searchParams.get('state') ?? '';
    const pedido = JSON.parse(local.getItem(`psixia.entrar.${estado}`) ?? '{}');
    expect(pedido).toMatchObject({
      ponte: true,
      volta: 'https://psixia.test/app/entrar/microsoft/',
    });

    // A volta, na página entrar/microsoft/: o app troca o código ao abrir.
    vi.resetModules();
    vi.stubGlobal('history', { replaceState: vi.fn() });
    Object.assign(location, {
      pathname: '/app/entrar/microsoft/',
      search: `?code=CODIGO&state=${estado}`,
    });
    const c = await import('./conta');
    await c.concluirLogin();
    expect(location.replace).toHaveBeenCalledWith('https://psixia.test/app/#/agenda');
    buscar.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/microsoft/token') {
        const corpo = JSON.parse(String(init?.body));
        expect(corpo).toMatchObject({
          tipo: 'codigo',
          codigo: 'CODIGO',
          volta: 'https://psixia.test/app/entrar/microsoft/',
        });
        return Response.json({ access_token: 'ACESSO', refresh_token: 'RT1', expires_in: 3600 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.resetModules();
    Object.assign(location, { pathname: '/app/', search: '' });
    const app = await import('./conta');
    const r = await app.acessoQueVoltou('agenda');
    // A renovação da ponte fica marcada: só a ponte a renova.
    expect(r?.acesso?.renovacao).toBe(`${app.PREFIXO_PONTE_MS}RT1`);
    expect(app.temRenovacao('microsoft', 'agenda')).toBe(true);
    expect(tudo(local)).not.toContain('RT1');
  });

  it('Microsoft sem a ponte ligada: continua o login de antes, em entrar/', async () => {
    estados['/api/microsoft/estado'] = false;
    const u = await loginDe('microsoft', false, 'conta');
    expect(u.searchParams.get('redirect_uri')).toBe('https://psixia.test/app/entrar/');
  });

  it('Microsoft: a renovação da ponte se renova pela ponte, sem a marca, e a nova vem marcada', async () => {
    const c = await import('./conta');
    buscar.mockImplementation(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/microsoft/token');
      const corpo = JSON.parse(String(init?.body));
      expect(corpo).toEqual({
        tipo: 'renovar',
        renovacao: 'RT1',
        escopo: c.escoposDoLogin('conta', 'microsoft'),
      });
      return Response.json({ access_token: 'NOVO', refresh_token: 'RT2', expires_in: 3600 });
    });
    const novo = await c.renovarMicrosoft(`${c.PREFIXO_PONTE_MS}RT1`, 'conta');
    expect(novo).toMatchObject({ token: 'NOVO', renovacao: `${c.PREFIXO_PONTE_MS}RT2` });
    // Sem renovação nova na resposta, fica a que havia.
    buscar.mockImplementation(async () =>
      Response.json({ access_token: 'NOVO2', expires_in: 3600 }),
    );
    expect((await c.renovarMicrosoft(`${c.PREFIXO_PONTE_MS}RT2`, 'conta'))?.renovacao).toBe(
      `${c.PREFIXO_PONTE_MS}RT2`,
    );
  });

  it('Microsoft pela ponte: recusa esquece; ponte fora do ar ou sem internet é passageiro', async () => {
    const c = await import('./conta');
    c.marcarRenovacao('microsoft', 'agenda', true);
    for (const [status, corpo] of [
      [503, { error: 'sem_ponte' }],
      [502, { error: 'temporarily_unavailable' }],
      [429, { error: 'muitos_pedidos' }],
    ] as const) {
      buscar.mockImplementation(async () => Response.json(corpo, { status }));
      await expect(c.renovarMicrosoft('ponte:RT', 'agenda'), String(status)).rejects.toThrow();
    }
    buscar.mockImplementation(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(c.renovarMicrosoft('ponte:RT', 'agenda')).rejects.toThrow();
    expect(c.temRenovacao('microsoft', 'agenda')).toBe(true);
    buscar.mockImplementation(async () =>
      Response.json({ error: 'invalid_grant', error_codes: [700082] }, { status: 400 }),
    );
    expect(await c.renovarMicrosoft('ponte:RT', 'agenda')).toBeNull();
    expect(c.temRenovacao('microsoft', 'agenda')).toBe(false);
  });

  it('o endereço de volta é o mesmo de qualquer página do app', async () => {
    const c = await import('./conta');
    for (const pathname of ['/app/', '/app/index.html', '/app/entrar/', '/app/entrar/microsoft/']) {
      Object.assign(location, { pathname });
      expect(c.enderecoDeVolta(), pathname).toBe('https://psixia.test/app/entrar/');
      expect(c.enderecoDeVolta('microsoft'), pathname).toBe(
        'https://psixia.test/app/entrar/microsoft/',
      );
    }
  });
});
