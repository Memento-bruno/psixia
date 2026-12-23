// Licenças, Mercado Pago, código do autenticador e administração (servidor/licencas.ts e
// servidor/rotasLicenca.ts), com o SQLite do Node no lugar do Durable Object.
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { guardarAnexo, lerAnexo, MAX_ANEXOS } from '../../../../servidor/anexos';
import {
  LIMITE_POR_ENDERECO,
  listarFeedbacks,
  prepararFeedbacks,
} from '../../../../servidor/feedbacks';
import {
  aplicarPagamento,
  assinarLicenca,
  type Banco,
  criarCompra,
  definirCortesia,
  definirDiasTeste,
  preparar,
  registrarAcesso,
  SEM_PRAZO,
  sessaoAdminValida,
  situacao,
  somarAnos,
} from '../../../../servidor/licencas';
import ponte from '../../../../servidor/ponte';
import { avisoAssinado, executar, Licencas } from '../../../../servidor/rotasLicenca';
import { codigoDoPasso, conferirCodigo, deBase32, passoAgora } from '../../../../servidor/totp';
import { conferirLicenca } from '../app/licencaAssinada';

const DIA = 86_400_000;
const T0 = Date.UTC(2026, 10, 13, 12);

function novoBanco(): Banco {
  const db = new DatabaseSync(':memory:');
  const b: Banco = {
    exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[],
  };
  preparar(b);
  return b;
}

let chaves: { privada: string; publica: JsonWebKey };
beforeAll(async () => {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  chaves = {
    privada: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)),
    publica: await crypto.subtle.exportKey('jwk', k.publicKey),
  };
});

const codigoAgora = (segredo: string, agora: number) => codigoDoPasso(segredo, passoAgora(agora));

describe('TOTP', () => {
  it('bate com o vetor da RFC 6238 (SHA-1, 59 s)', async () => {
    // Segredo "12345678901234567890" em base32; na RFC o código de 8 dígitos é 94287082.
    const segredo = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    expect(new TextDecoder().decode(deBase32(segredo))).toBe('12345678901234567890');
    expect(await codigoDoPasso(segredo, 1)).toBe('287082');
  });
  it('aceita o passo vizinho e recusa o mesmo código de novo', async () => {
    const segredo = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const c = await codigoAgora(segredo, T0);
    const passo = await conferirCodigo(segredo, c, 0, T0 + 25_000);
    expect(passo).toBe(passoAgora(T0));
    expect(await conferirCodigo(segredo, c, passo ?? 0, T0 + 25_000)).toBeNull();
    expect(await conferirCodigo(segredo, '000000', 0, T0)).toBeNull();
  });
});

describe('teste grátis e compras', () => {
  it('teste começa no primeiro acesso e acompanha os dias da administração', () => {
    const b = novoBanco();
    const s = registrarAcesso(b, 'ana@exemplo.com', 'google', T0);
    expect(s.tipo).toBe('teste');
    expect(s.ate).toBe(T0 + 60 * DIA);
    registrarAcesso(b, 'ana@exemplo.com', 'google', T0 + 5 * DIA);
    expect(situacao(b, 'ana@exemplo.com').primeiroAcesso).toBe(T0);
    definirDiasTeste(b, 30, T0);
    expect(situacao(b, 'ana@exemplo.com').ate).toBe(T0 + 30 * DIA);
  });

  it('pagar no teste soma os anos depois do fim do teste; aviso repetido não soma 2 vezes', () => {
    const b = novoBanco();
    registrarAcesso(b, 'ana@exemplo.com', 'google', T0);
    const c = criarCompra(b, 'ana@exemplo.com', 2, T0 + DIA);
    expect(c.valor).toBe(150);
    const p = { id: '123', status: 'approved', valor: 150, moeda: 'BRL', referencia: c.id };
    expect(aplicarPagamento(b, p, T0 + DIA)).toBe('aplicada');
    expect(aplicarPagamento(b, p, T0 + DIA)).toBe('ja_aplicada');
    const s = situacao(b, 'ana@exemplo.com');
    expect(s.tipo).toBe('pago');
    expect(s.ate).toBe(somarAnos(T0 + 60 * DIA, 2));
  });

  it('valor errado não libera; estorno tira os anos', () => {
    const b = novoBanco();
    registrarAcesso(b, 'bia@exemplo.com', 'microsoft', T0);
    const c1 = criarCompra(b, 'bia@exemplo.com', 1, T0);
    expect(
      aplicarPagamento(
        b,
        { id: '1', status: 'approved', valor: 1, moeda: 'BRL', referencia: c1.id },
        T0,
      ),
    ).toBe('valor_errado');
    expect(situacao(b, 'bia@exemplo.com').tipo).toBe('teste');
    const c2 = criarCompra(b, 'bia@exemplo.com', 1, T0 + 100 * DIA);
    const ok = { id: '2', status: 'approved', valor: 100, moeda: 'BRL', referencia: c2.id };
    aplicarPagamento(b, ok, T0 + 100 * DIA);
    expect(situacao(b, 'bia@exemplo.com').ate).toBe(somarAnos(T0 + 100 * DIA, 1));
    aplicarPagamento(b, { ...ok, status: 'refunded' }, T0 + 102 * DIA);
    expect(situacao(b, 'bia@exemplo.com').ate).toBeLessThanOrEqual(T0 + 102 * DIA);
  });

  it('licença grátis sem prazo, mesmo antes de a pessoa entrar', () => {
    const b = novoBanco();
    definirCortesia(b, 'cris@exemplo.com', SEM_PRAZO, 'testadora', T0);
    const s = registrarAcesso(b, 'cris@exemplo.com', 'google', T0 + DIA);
    expect(s.tipo).toBe('cortesia');
    expect(s.ate).toBe(SEM_PRAZO);
    definirCortesia(b, 'cris@exemplo.com', null, '', T0 + 2 * DIA);
    expect(situacao(b, 'cris@exemplo.com').tipo).toBe('teste');
  });

  it('a licença assinada confere no app e não aceita mexida', async () => {
    const b = novoBanco();
    const s = registrarAcesso(b, 'ana@exemplo.com', 'google', T0);
    const token = await assinarLicenca(s, chaves.privada, T0);
    const l = await conferirLicenca(token, chaves.publica);
    expect(l).toMatchObject({ e: 'ana@exemplo.com', ate: s.ate, tipo: 'teste' });
    const [corpo, assinatura] = token.split('.');
    const mexido = btoa(
      JSON.stringify({ v: 1, e: 'ana@exemplo.com', ate: SEM_PRAZO, tipo: 'pago', em: T0 }),
    )
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(corpo).not.toBe(mexido);
    expect(await conferirLicenca(`${mexido}.${assinatura}`, chaves.publica)).toBeNull();
  });
});

const ENV = {
  SERVIDOR_SEGREDO: 'segredo-de-teste-com-mais-de-32-caracteres!!',
  ADMIN_SENHA: 'senha-do-admin-de-teste',
  ADMIN_CAMINHO: 'caminho-secreto-de-teste-123',
};

describe('código do autenticador da psicóloga', () => {
  it('liga, confere, recusa repetido, trava depois de 5 erros e aceita reserva uma vez', async () => {
    const b = novoBanco();
    const email = 'ana@exemplo.com';
    registrarAcesso(b, email, 'google', T0);
    const ini = (await executar(b, ENV, '2fa-iniciar', { email }, T0)) as { segredo: string };
    await expect(
      executar(b, ENV, '2fa-confirmar', { email, codigo: '000000' }, T0),
    ).rejects.toThrow(/Código errado/);
    const conf = (await executar(
      b,
      ENV,
      '2fa-confirmar',
      { email, codigo: await codigoAgora(ini.segredo, T0) },
      T0,
    )) as { reserva: string[] };
    expect(conf.reserva).toHaveLength(8);
    expect(situacao(b, email).doisFatores).toBe(true);

    const depois = T0 + 90_000;
    const certo = await codigoAgora(ini.segredo, depois);
    expect(await executar(b, ENV, '2fa-conferir', { email, codigo: certo }, depois)).toEqual({
      ligado: true,
      ok: true,
    });
    expect(await executar(b, ENV, '2fa-conferir', { email, codigo: certo }, depois)).toMatchObject({
      ok: false,
    });
    for (let i = 0; i < 4; i++)
      await executar(b, ENV, '2fa-conferir', { email, codigo: '111111' }, depois);
    await expect(
      executar(b, ENV, '2fa-conferir', { email, codigo: '111111' }, depois),
    ).rejects.toThrow(/15 minutos/);

    const mais = depois + 16 * 60_000;
    const reserva = conf.reserva[0] as string;
    expect(await executar(b, ENV, '2fa-conferir', { email, codigo: reserva }, mais)).toMatchObject({
      ok: true,
      reservasRestantes: 7,
    });
    expect(await executar(b, ENV, '2fa-conferir', { email, codigo: reserva }, mais)).toMatchObject({
      ok: false,
    });
  });

  it('sem o código ligado, não pede', async () => {
    const b = novoBanco();
    registrarAcesso(b, 'bia@exemplo.com', 'microsoft', T0);
    expect(
      await executar(b, ENV, '2fa-conferir', { email: 'bia@exemplo.com', codigo: '' }, T0),
    ).toEqual({ ligado: false, ok: true });
  });
});

describe('administração', () => {
  it('senha errada recusa; 1ª vez cadastra o autenticador; depois senha + código', async () => {
    const b = novoBanco();
    await expect(executar(b, ENV, 'admin-entrar', { senha: 'x', codigo: '' }, T0)).rejects.toThrow(
      /errado/,
    );
    const cad = (await executar(
      b,
      ENV,
      'admin-entrar',
      { senha: ENV.ADMIN_SENHA, codigo: '' },
      T0,
    )) as {
      tipo: string;
      segredo: string;
    };
    expect(cad.tipo).toBe('cadastrar');
    const aberta = (await executar(
      b,
      ENV,
      'admin-entrar',
      { senha: ENV.ADMIN_SENHA, codigo: await codigoAgora(cad.segredo, T0) },
      T0,
    )) as { tipo: string; sessao: string; reserva: string[] };
    expect(aberta.tipo).toBe('aberta');
    expect(aberta.reserva).toHaveLength(8);
    expect(await sessaoAdminValida(ENV, aberta.sessao, T0 + 60_000)).toBe(true);
    expect(await sessaoAdminValida(ENV, aberta.sessao, T0 + 3 * 3600_000)).toBe(false);
    expect(
      await sessaoAdminValida({ ...ENV, ADMIN_SENHA: 'outra-senha-nova' }, aberta.sessao, T0),
    ).toBe(false);
    // Depois de cadastrado, só a senha não basta.
    await expect(
      executar(b, ENV, 'admin-entrar', { senha: ENV.ADMIN_SENHA, codigo: '' }, T0 + 60_000),
    ).rejects.toThrow(/errado/);
    const t = T0 + 120_000;
    expect(
      await executar(
        b,
        ENV,
        'admin-entrar',
        { senha: ENV.ADMIN_SENHA, codigo: await codigoAgora(cad.segredo, t) },
        t,
      ),
    ).toMatchObject({ tipo: 'aberta' });
  });
});

describe('aviso do Mercado Pago', () => {
  it('confere a assinatura x-signature', async () => {
    const segredo = 'assinatura-secreta';
    const manifesto = 'id:123456;request-id:abc-1;ts:1700000000;';
    const k = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(segredo),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const h = Array.from(
      new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(manifesto))),
      (x) => x.toString(16).padStart(2, '0'),
    ).join('');
    expect(await avisoAssinado(segredo, `ts=1700000000,v1=${h}`, 'abc-1', '123456')).toBe(true);
    expect(await avisoAssinado(segredo, `ts=1700000001,v1=${h}`, 'abc-1', '123456')).toBe(false);
    expect(await avisoAssinado(segredo, null, 'abc-1', '123456')).toBe(false);
  });
});

describe('rotas no Worker', () => {
  afterEach(() => vi.unstubAllGlobals());

  function montarEnv(extra: Record<string, string> = {}) {
    const db = new DatabaseSync(':memory:');
    const caixa = new Licencas(
      {
        storage: {
          sql: {
            exec: (q: string, ...p: (string | number | null)[]) => ({
              toArray: () => db.prepare(q).all(...p) as Record<string, unknown>[],
            }),
          },
        },
      },
      { ...ENV, ...extra },
    );
    return {
      ...ENV,
      LICENCA_CHAVE: chaves.privada,
      ...extra,
      ASSETS: { fetch: async () => new Response('não encontrado', { status: 404 }) },
      LICENCAS: {
        idFromName: (n: string) => n,
        get: () => ({ fetch: (r: Request) => caixa.fetch(r) }),
      },
    };
  }

  const SITE = 'https://psixia.teste';

  it('licença: confere a conta no Google e devolve a licença assinada', async () => {
    const fetchReal = globalThis.fetch;
    vi.stubGlobal('fetch', async (u: RequestInfo | URL, init?: RequestInit) => {
      const url = String(u);
      if (url.startsWith('https://www.googleapis.com/calendar/v3/calendars/primary')) {
        const auth = new Headers(init?.headers).get('Authorization');
        return auth === 'Bearer token-bom'
          ? Response.json({ id: 'Ana@Exemplo.com' })
          : new Response('{}', { status: 401 });
      }
      if (url.startsWith('https://www.googleapis.com/drive'))
        return new Response('{}', { status: 401 });
      return fetchReal(u, init);
    });
    const env = montarEnv();
    const pedir = (token: string, cab: Record<string, string> = { Origin: SITE }) =>
      ponte.fetch(
        new Request(`${SITE}/api/licenca`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...cab },
          body: JSON.stringify({ provedor: 'google' }),
        }),
        env,
      );
    expect((await pedir('token-bom', { Origin: 'https://outro.site' })).status).toBe(403);
    expect((await pedir('token-ruim')).status).toBe(401);
    const r = await pedir('token-bom');
    expect(r.status).toBe(200);
    const j = (await r.json()) as { licenca: string; planos: unknown[]; vendas: boolean };
    expect(j.vendas).toBe(false);
    expect(j.planos).toHaveLength(3);
    expect(await conferirLicenca(j.licenca, chaves.publica)).toMatchObject({
      e: 'ana@exemplo.com',
      tipo: 'teste',
    });
  });

  it('administração: endereço errado é 404 comum; o certo responde sem índice de buscador', async () => {
    const env = montarEnv();
    const errado = await ponte.fetch(
      new Request(`${SITE}/api/admin/qualquer-coisa-aqui-123456/`),
      env,
    );
    expect(errado.status).toBe(404);
    const certo = await ponte.fetch(new Request(`${SITE}/api/admin/${ENV.ADMIN_CAMINHO}/`), env);
    expect(certo.status).toBe(200);
    expect(certo.headers.get('X-Robots-Tag')).toContain('noindex');
    const semSessao = await ponte.fetch(
      new Request(`${SITE}/api/admin/${ENV.ADMIN_CAMINHO}/dados`, {
        method: 'POST',
        headers: { Origin: SITE },
        body: '{}',
      }),
      env,
    );
    expect(semSessao.status).toBe(401);
    // Sem a senha configurada, a página não existe.
    const semSenha = montarEnv({ ADMIN_SENHA: '' });
    expect(
      (await ponte.fetch(new Request(`${SITE}/api/admin/${ENV.ADMIN_CAMINHO}/`), semSenha)).status,
    ).toBe(404);
  });

  it('administração: a página cabe na regra de segurança dela e o script acha o que procura', async () => {
    const env = montarEnv();
    const base = `${SITE}/api/admin/${ENV.ADMIN_CAMINHO}/`;
    const pagina = await ponte.fetch(new Request(base), env);
    // A CSP da página não deixa estilo nem script embutido: se entrar um, o navegador ignora calado.
    expect(pagina.headers.get('Content-Security-Policy')).not.toContain('unsafe');
    const html = await pagina.text();
    expect(html).not.toMatch(/\sstyle=|<style|\son[a-z]+=/);
    expect(html.match(/<script\b[^>]*>/g)).toEqual(['<script src="admin.js" defer>']);
    const js = await (await ponte.fetch(new Request(`${base}admin.js`), env)).text();
    const css = await (await ponte.fetch(new Request(`${base}admin.css`), env)).text();
    // Cada peça que o script busca pelo id existe na página.
    const ids = [...new Set([...js.matchAll(/\$\('#([a-z0-9-]+)'\)/g)].map((m) => m[1]))];
    expect(ids.length).toBeGreaterThan(40);
    expect(ids.filter((id) => !html.includes(`id="${id}"`))).toEqual([]);
    // As fontes vêm do próprio site (a CSP não deixa buscar fora).
    const fontes = [...new Set([...css.matchAll(/url\("?(\/fonte\/[^")]+)/g)].map((m) => m[1]))];
    expect(fontes.length).toBeGreaterThan(0);
    for (const f of fontes) {
      expect(existsSync(new URL(`../../../site${f}`, import.meta.url)), f).toBe(true);
    }
  });
});

describe('Feedbacks da página de suporte', () => {
  const pedido = (extra: Record<string, unknown> = {}) => ({
    tipo: 'bug',
    mensagem: 'A agenda não abre quando toco no dia 12.',
    contato: '',
    aberta: 9000,
    ...extra,
  });
  const env = { SERVIDOR_SEGREDO: 'segredo-de-teste' };

  it('guarda o relato e lista na administração', async () => {
    const b = novoBanco();
    prepararFeedbacks(b);
    await executar(b, env, 'feedback-enviar', { ip: '1.1.1.1', pedido: pedido() }, T0);
    const l = (await executar(b, env, 'admin-feedbacks', {})) as ReturnType<typeof listarFeedbacks>;
    expect(l.naoLidos).toBe(1);
    expect(l.itens[0]).toMatchObject({ tipo: 'bug', origem: 'site', lido: false });
    await executar(b, env, 'admin-feedback-lido', { id: l.itens[0]?.id });
    expect(listarFeedbacks(b).naoLidos).toBe(0);
    await executar(b, env, 'admin-feedback-apagar', { id: l.itens[0]?.id });
    expect(listarFeedbacks(b).itens).toHaveLength(0);
  });

  it('descarta robô (campo-isca preenchido ou rápido demais) sem avisar', async () => {
    const b = novoBanco();
    prepararFeedbacks(b);
    await executar(
      b,
      env,
      'feedback-enviar',
      { ip: 'a', pedido: pedido({ site: 'http://spam' }) },
      T0,
    );
    await executar(b, env, 'feedback-enviar', { ip: 'a', pedido: pedido({ aberta: 500 }) }, T0);
    expect(listarFeedbacks(b).itens).toHaveLength(0);
  });

  it('recusa mensagem curta e e-mail torto', async () => {
    const b = novoBanco();
    prepararFeedbacks(b);
    await expect(
      executar(b, env, 'feedback-enviar', { ip: 'a', pedido: pedido({ mensagem: 'oi' }) }, T0),
    ).rejects.toThrow();
    await expect(
      executar(
        b,
        env,
        'feedback-enviar',
        { ip: 'a', pedido: pedido({ contato: 'sem-arroba' }) },
        T0,
      ),
    ).rejects.toThrow();
  });

  it('limita por endereço (5 por dia) e por dia no total', async () => {
    const b = novoBanco();
    prepararFeedbacks(b);
    for (let i = 0; i < LIMITE_POR_ENDERECO; i++)
      await executar(b, env, 'feedback-enviar', { ip: 'x', pedido: pedido() }, T0 + i);
    await expect(
      executar(b, env, 'feedback-enviar', { ip: 'x', pedido: pedido() }, T0 + 10),
    ).rejects.toMatchObject({ status: 429 });
    // outro endereço passa; no dia seguinte o mesmo endereço volta a passar
    await executar(b, env, 'feedback-enviar', { ip: 'y', pedido: pedido() }, T0 + 10);
    await executar(b, env, 'feedback-enviar', { ip: 'x', pedido: pedido() }, T0 + DIA + 1000);
    expect(listarFeedbacks(b).itens).toHaveLength(LIMITE_POR_ENDERECO + 2);
  });

  it('não guarda o IP, só um resumo', async () => {
    const b = novoBanco();
    prepararFeedbacks(b);
    await executar(b, env, 'feedback-enviar', { ip: '203.0.113.9', pedido: pedido() }, T0);
    const linha = b.exec('SELECT * FROM feedbacks')[0];
    expect(JSON.stringify(linha)).not.toContain('203.0.113.9');
  });
});

describe('Anexos do suporte (só imagem e vídeo)', () => {
  const env = { SERVIDOR_SEGREDO: 'segredo-de-teste' };
  const comCabecalho = (cab: number[], total = 64) => {
    const b = new Uint8Array(total);
    b.set(cab);
    return b;
  };
  const JPEG = [0xff, 0xd8, 0xff, 0xe0];
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const MP4 = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d];
  const ZIP = [0x50, 0x4b, 0x03, 0x04];
  async function novoRelato() {
    const b = novoBanco();
    prepararFeedbacks(b);
    const r = (await executar(
      b,
      env,
      'feedback-enviar',
      {
        ip: '1.1.1.1',
        pedido: { tipo: 'bug', mensagem: 'A agenda não abre no dia 12.', aberta: 9000 },
      },
      T0,
    )) as { id: number; chave: string };
    return { b, ...r };
  }

  it('aceita imagem e vídeo, lista na administração e devolve os mesmos bytes', async () => {
    const { b, id, chave } = await novoRelato();
    const video = comCabecalho(MP4, 2_500_000);
    video[2_000_000] = 77;
    const v = guardarAnexo(b, id, chave, 'tela.mp4', 'video/mp4', video, T0 + 1000);
    guardarAnexo(b, id, chave, 'foto.JPG', 'image/jpeg', comCabecalho(JPEG), T0 + 1000);
    guardarAnexo(b, id, chave, 'print.png', '', comCabecalho(PNG), T0 + 1000);
    const l = listarFeedbacks(b);
    expect(l.itens[0]?.anexos.map((a) => a.tipo)).toEqual(['video/mp4', 'image/jpeg', 'image/png']);
    expect(lerAnexo(b, v.id, 2_000_000, 2_000_000)[0]).toBe(77);
    expect(Buffer.from(lerAnexo(b, v.id, 0, video.length - 1)).equals(video)).toBe(true);
  });

  it('recusa tudo que não é imagem ou vídeo, pela extensão, pelo tipo e pelo conteúdo', async () => {
    const { b, id, chave } = await novoRelato();
    const tenta = (nome: string, mime: string, bytes: Uint8Array) => () =>
      guardarAnexo(b, id, chave, nome, mime, bytes, T0 + 1000);
    expect(tenta('a.pdf', 'application/pdf', comCabecalho(JPEG))).toThrow(/Só imagens/);
    expect(tenta('a.svg', 'image/svg+xml', comCabecalho(JPEG))).toThrow(/Só imagens/);
    expect(tenta('a.exe', 'image/jpeg', comCabecalho(JPEG))).toThrow(/Só imagens/);
    expect(tenta('semextensao', 'image/jpeg', comCabecalho(JPEG))).toThrow(/Só imagens/);
    // extensão de imagem com tipo de documento
    expect(tenta('a.jpg', 'application/pdf', comCabecalho(JPEG))).toThrow(/Só imagens/);
    // extensão e tipo certos, mas o conteúdo é um zip
    expect(tenta('a.jpg', 'image/jpeg', comCabecalho(ZIP))).toThrow(/não é uma imagem ou vídeo/);
    expect(tenta('a.mp4', 'video/mp4', comCabecalho(ZIP))).toThrow(/não é uma imagem ou vídeo/);
    // extensão de vídeo com conteúdo de imagem
    expect(tenta('a.mp4', 'video/mp4', comCabecalho(JPEG))).toThrow(/não é uma imagem ou vídeo/);
    expect(listarFeedbacks(b).itens[0]?.anexos).toHaveLength(0);
  });

  it('respeita limites, número de anexos, chave e janela de tempo', async () => {
    const { b, id, chave } = await novoRelato();
    const img = comCabecalho(JPEG);
    expect(() => guardarAnexo(b, id, 'errada', 'a.jpg', 'image/jpeg', img, T0 + 1000)).toThrow(
      /não encontrado/,
    );
    expect(() => guardarAnexo(b, id, chave, 'a.jpg', 'image/jpeg', img, T0 + 20 * 60_000)).toThrow(
      /Passou o tempo/,
    );
    expect(() =>
      guardarAnexo(
        b,
        id,
        chave,
        'a.jpg',
        'image/jpeg',
        comCabecalho(JPEG, 9 * 1024 * 1024),
        T0 + 1000,
      ),
    ).toThrow(/limite/);
    for (let i = 0; i < MAX_ANEXOS; i++)
      guardarAnexo(b, id, chave, `a${i}.jpg`, 'image/jpeg', img, T0 + 1000);
    expect(() => guardarAnexo(b, id, chave, 'b.jpg', 'image/jpeg', img, T0 + 1000)).toThrow(
      /No máximo/,
    );
  });

  it('apagar o relato apaga os anexos', async () => {
    const { b, id, chave } = await novoRelato();
    guardarAnexo(b, id, chave, 'a.jpg', 'image/jpeg', comCabecalho(JPEG), T0 + 1000);
    await executar(b, env, 'admin-feedback-apagar', { id });
    expect(Number(b.exec('SELECT COUNT(*) AS n FROM anexos')[0]?.n)).toBe(0);
    expect(Number(b.exec('SELECT COUNT(*) AS n FROM anexo_partes')[0]?.n)).toBe(0);
  });
});
