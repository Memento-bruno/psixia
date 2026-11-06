import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
    expect(location.replace).toHaveBeenCalledWith('../#/agenda');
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
