// O recado do login no Worker (servidor/ponte.ts): só sai com o código que o Safari mostrou.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import servidor, { provaDoCodigo as provaDoServidor } from '../../../../servidor/ponte';
import { PonteFalsa } from '../../tests/ponte-falsa';
import { provaDoCodigo } from './conta';

const SITE = 'https://psixia.teste';
const ESTADO = 'A'.repeat(43);
const CODIGO = '482915';

function pedido(
  ponte: PonteFalsa,
  metodo: 'GET' | 'POST',
  caminho: string,
  corpo?: unknown,
  cabecalhos: Record<string, string> = { 'Sec-Fetch-Site': 'same-origin' },
) {
  return ponte.fetch(
    new Request(`${SITE}${caminho}`, {
      method: metodo,
      headers: { 'Content-Type': 'application/json', ...cabecalhos },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    }),
  );
}

async function deixar(ponte: PonteFalsa, estado = ESTADO, codigo = CODIGO) {
  return pedido(ponte, 'POST', `/api/recado?estado=${estado}`, {
    codigo: 'codigo-do-google',
    prova: await provaDoCodigo(estado, codigo),
  });
}

const abrir = (ponte: PonteFalsa, numero: string, estado = ESTADO) =>
  pedido(ponte, 'POST', `/api/recado/abrir?estado=${estado}`, { numero });

describe('recado do login', () => {
  it('a página de volta e o Worker calculam a mesma prova', async () => {
    expect(await provaDoCodigo(ESTADO, CODIGO)).toBe(await provaDoServidor(ESTADO, CODIGO));
    expect(await provaDoCodigo(ESTADO, CODIGO)).toMatch(/^[0-9a-f]{64}$/);
    expect(await provaDoCodigo(ESTADO, CODIGO)).not.toBe(await provaDoCodigo(ESTADO, '482916'));
  });

  it('a leitura pelo "state" só diz que chegou: o código do login não sai', async () => {
    const ponte = new PonteFalsa();
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({});
    expect((await deixar(ponte)).status).toBe(200);
    const r = await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`);
    const texto = await r.text();
    expect(JSON.parse(texto)).toEqual({ chegou: true });
    expect(texto).not.toContain('codigo-do-google');
    // E continua lá (ler pelo "state" não gasta o recado).
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({
      chegou: true,
    });
  });

  it('com o código certo, entrega uma vez só e apaga', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    const r = await abrir(ponte, CODIGO);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ codigo: 'codigo-do-google' });
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size).toBe(0);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
  });

  it('5 códigos errados apagam o recado (nem o certo abre depois)', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    for (const restam of [4, 3, 2, 1]) {
      const r = await abrir(ponte, '000000');
      expect(r.status).toBe(403);
      expect(await r.json()).toEqual({ error: 'numero', restam });
    }
    const ultima = await abrir(ponte, '000000');
    expect(await ultima.json()).toEqual({ error: 'numero', restam: 0 });
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size).toBe(0);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${ESTADO}`)).json()).toEqual({});
  });

  it('o código de outro login não abre este', async () => {
    const ponte = new PonteFalsa();
    const outro = 'B'.repeat(43);
    await deixar(ponte, ESTADO, CODIGO);
    await deixar(ponte, outro, '111111');
    expect((await abrir(ponte, '111111')).status).toBe(403);
    expect((await abrir(ponte, CODIGO, outro)).status).toBe(403);
  });

  it('sem a prova (ou com uma prova malformada), nada é guardado', async () => {
    const ponte = new PonteFalsa();
    for (const corpo of [
      { codigo: 'x' },
      { codigo: 'x', prova: CODIGO },
      { codigo: 'x', prova: 'z'.repeat(64) },
      { prova: 'a'.repeat(64) },
    ]) {
      const r = await pedido(ponte, 'POST', `/api/recado?estado=${ESTADO}`, corpo);
      expect(r.status).toBe(400);
    }
    expect(ponte.caixas.get(ESTADO)?.armazem.dados.size ?? 0).toBe(0);
  });

  it('só a primeira gravação vale', async () => {
    const ponte = new PonteFalsa();
    expect((await deixar(ponte, ESTADO, CODIGO)).status).toBe(200);
    expect((await deixar(ponte, ESTADO, '222222')).status).toBe(409);
    expect((await abrir(ponte, '222222')).status).toBe(403);
    expect((await abrir(ponte, CODIGO)).status).toBe(200);
  });

  it('vence em 10 minutos', async () => {
    const ponte = new PonteFalsa();
    const antes = Date.now();
    await deixar(ponte);
    const alarme = ponte.caixas.get(ESTADO)?.armazem.alarme ?? 0;
    expect(alarme - antes).toBeGreaterThanOrEqual(10 * 60_000);
    expect(alarme - antes).toBeLessThan(10 * 60_000 + 5_000);
    await ponte.vencer(ESTADO);
    expect((await abrir(ponte, CODIGO)).status).toBe(404);
  });

  it('o código vai no corpo e tem 6 números; o "state" de teste e um "state" errado são recusados', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    for (const numero of ['12345', '1234567', 'abcdef', '']) {
      expect((await abrir(ponte, numero)).status).toBe(400);
    }
    // Formato errado não gasta tentativa.
    expect((await abrir(ponte, CODIGO)).status).toBe(200);
    expect((await abrir(ponte, CODIGO, 'curto')).status).toBe(400);
    const teste = '0'.repeat(43);
    expect(await (await pedido(ponte, 'GET', `/api/recado?estado=${teste}`)).json()).toEqual({});
    expect((await abrir(ponte, CODIGO, teste)).status).toBe(400);
    expect(ponte.caixas.has(teste)).toBe(false);
  });

  it('pedido de outro site é recusado', async () => {
    const ponte = new PonteFalsa();
    await deixar(ponte);
    const r = await pedido(
      ponte,
      'POST',
      `/api/recado/abrir?estado=${ESTADO}`,
      { numero: CODIGO },
      { Origin: 'https://golpe.teste', 'Sec-Fetch-Site': 'cross-site' },
    );
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: 'origem' });
  });
});

describe('ponte da Microsoft (26/11)', () => {
  const ESCOPO = 'https://graph.microsoft.com/Calendars.ReadWrite offline_access';
  const VOLTA = `${SITE}/app/entrar/microsoft/`;
  const semNada = { ASSETS: { fetch: async () => new Response('', { status: 404 }) } };
  const ligada = { ...semNada, MICROSOFT_PONTE: '1' };
  let microsoft: ReturnType<typeof vi.fn>;
  let logs: string[];
  beforeEach(() => {
    logs = [];
    vi.spyOn(console, 'log').mockImplementation((m: string) => void logs.push(String(m)));
    microsoft = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({
        access_token: 'ACESSO-SECRETO',
        refresh_token: 'RENOVACAO-SECRETA',
        expires_in: 3600,
        scope: ESCOPO,
      }),
    );
    vi.stubGlobal('fetch', microsoft);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const pedir = (
    env: Record<string, unknown>,
    corpo: unknown,
    cabecalhos: Record<string, string> = { 'Sec-Fetch-Site': 'same-origin' },
  ) =>
    servidor.fetch(
      new Request(`${SITE}/api/microsoft/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...cabecalhos },
        body: JSON.stringify(corpo),
      }),
      env as never,
    );
  const codigo = { tipo: 'codigo', codigo: 'C', verificador: 'V', volta: VOLTA, escopo: ESCOPO };

  it('desligada até o endereço de volta estar cadastrado no Entra', async () => {
    const estado = (env: Record<string, unknown>) =>
      servidor
        .fetch(new Request(`${SITE}/api/microsoft/estado`), env as never)
        .then((r) => r.json());
    expect(await estado(semNada)).toEqual({ pronto: false });
    expect(await estado({ ...semNada, MICROSOFT_PONTE: '0' })).toEqual({ pronto: false });
    expect(await estado(ligada)).toEqual({ pronto: true });
    expect((await pedir(semNada, codigo)).status).toBe(503);
    expect(microsoft).not.toHaveBeenCalled();
  });

  it('troca o código como cliente público, sem Origin, e nunca escreve tokens no log', async () => {
    const r = await pedir(ligada, codigo);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({
      access_token: 'ACESSO-SECRETO',
      refresh_token: 'RENOVACAO-SECRETA',
    });
    const [url, init] = microsoft.mock.calls[0] ?? [];
    expect(url).toBe('https://login.microsoftonline.com/common/oauth2/v2.0/token');
    const form = new URLSearchParams(String(init?.body));
    expect(Object.fromEntries(form)).toEqual({
      client_id: '977b9d38-27c7-4a94-95bf-40ed054935f4',
      scope: ESCOPO,
      grant_type: 'authorization_code',
      code: 'C',
      code_verifier: 'V',
      redirect_uri: VOLTA,
    });
    expect(new Headers(init?.headers).has('Origin')).toBe(false);
    expect(logs.join('\n')).not.toContain('SECRET');
    expect(logs.join('\n')).toContain('"renovacao":true');
  });

  it('renova; com a chave do cadastro "Web", ela vai junto', async () => {
    await pedir(
      { ...ligada, MICROSOFT_CLIENT_SECRET: 'CHAVE' },
      {
        tipo: 'renovar',
        renovacao: 'RT',
        escopo: ESCOPO,
      },
    );
    const form = new URLSearchParams(String(microsoft.mock.calls[0]?.[1]?.body));
    expect(form.get('grant_type')).toBe('refresh_token');
    expect(form.get('refresh_token')).toBe('RT');
    expect(form.get('client_secret')).toBe('CHAVE');
  });

  it('recusa outro site, outra permissão e outro endereço de volta', async () => {
    expect((await pedir(ligada, codigo, { Origin: 'https://golpe.example' })).status).toBe(403);
    for (const escopo of [
      'https://graph.microsoft.com/Mail.Read offline_access',
      'https://graph.microsoft.com/Files.ReadWrite.All',
      '',
      42,
    ])
      expect((await pedir(ligada, { ...codigo, escopo })).status, String(escopo)).toBe(400);
    for (const volta of ['https://golpe.example/app/entrar/microsoft/', `${SITE}/app/entrar/`])
      expect((await pedir(ligada, { ...codigo, volta })).status, volta).toBe(400);
    expect((await pedir(ligada, { tipo: 'renovar', escopo: ESCOPO })).status).toBe(400);
    expect(microsoft).not.toHaveBeenCalled();
  });

  it('a Microsoft recusando passa o erro adiante, com o número no log', async () => {
    microsoft.mockImplementation(async () =>
      Response.json(
        {
          error: 'invalid_grant',
          error_description: 'AADSTS700082: expired',
          error_codes: [700082],
        },
        { status: 400 },
      ),
    );
    const r = await pedir(ligada, { tipo: 'renovar', renovacao: 'RT', escopo: ESCOPO });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toBe('invalid_grant');
    expect(logs.join('\n')).toContain('700082');
  });
});
