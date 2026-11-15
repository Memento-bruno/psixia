// Login do paciente e reserva automática na agenda pública (ADR 0028, fase 7), com o SQLite do Node
// no lugar do Durable Object, um Google e uma Microsoft de mentira (chaves RSA geradas aqui) e só
// dados INVENTADOS.
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type Banco,
  CODIGO,
  executar,
  fraseAssinada,
  instanteDeBrasilia,
  type PedidoAssinado,
  paraBase64Url,
  preparar,
} from '../../../../servidor/agenda/agendas';
import {
  COOKIE_LOGIN,
  codigoDaConta,
  conferirIdToken,
  cookieSessao,
  ErroLogin,
  ESCOPOS,
  esquecerChaves,
  inicioDoLogin,
  lerCookies,
  novaSessao,
  sessaoDaAgenda,
  voltaDoLogin,
} from '../../../../servidor/agenda/login';
import { esquecerMemoria, login, pagina, rotear } from '../../../../servidor/agenda/worker';

// Segunda, 16/11/2026, 09:00 em Brasília.
const T0 = Date.UTC(2026, 10, 16, 12, 0);
const SEGREDO = 'segredo-de-teste-que-nao-vale-nada-0123456789';
const GOOGLE = { id: 'cliente-google.apps.googleusercontent.com', segredo: 'x' };
const MICROSOFT = { id: '00000000-0000-4000-8000-000000000001', segredo: 'y' };
const CFG = { segredo: SEGREDO, google: GOOGLE, microsoft: MICROSOFT };
const TID = '9188040d-6c67-4c5b-b112-36a304b66dad';
const ORIGEM = 'https://agenda.exemplo';

// ─── Um Google e uma Microsoft de mentira ────────────────────────────────────────────────────

const b64 = (o: unknown) => paraBase64Url(new TextEncoder().encode(JSON.stringify(o)));
let chave: CryptoKeyPair;
let falsa: CryptoKeyPair;
let jwk: JsonWebKey;
beforeAll(async () => {
  const gerar = () =>
    crypto.subtle.generateKey(
      {
        name: 'RSASSA-PKCS1-v1_5',
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: 'SHA-256',
      },
      true,
      ['sign', 'verify'],
    ) as Promise<CryptoKeyPair>;
  chave = await gerar();
  falsa = await gerar();
  jwk = await crypto.subtle.exportKey('jwk', chave.publicKey);
});
afterEach(() => esquecerChaves());

async function idToken(
  claims: Record<string, unknown>,
  assinar: CryptoKey = chave.privateKey,
  kid = 'k1',
) {
  const cab = b64({ alg: 'RS256', kid, typ: 'JWT' });
  const corpo = b64(claims);
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    assinar,
    new TextEncoder().encode(`${cab}.${corpo}`),
  );
  return `${cab}.${corpo}.${paraBase64Url(new Uint8Array(sig))}`;
}

const claimsGoogle = (nonce: string, extra: Record<string, unknown> = {}) => ({
  iss: 'https://accounts.google.com',
  aud: GOOGLE.id,
  sub: '109876543210',
  email: 'maria.inventada@example.com',
  name: 'Maria Inventada Silva',
  nonce,
  iat: Math.floor(T0 / 1000),
  exp: Math.floor(T0 / 1000) + 3600,
  ...extra,
});

/** O fetch do Google/Microsoft: chaves públicas e troca do código pelo id_token. */
function provedorFalso(token: () => Promise<string>, pedidos: string[] = []) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    pedidos.push(`${u} ${init?.body ?? ''}`);
    if (u.includes('certs') || u.includes('keys'))
      return Response.json({ keys: [{ ...jwk, kid: 'k1' }] });
    return Response.json({ id_token: await token(), access_token: 'nao-usado' });
  }) as typeof fetch;
}

/** Faz a ida e devolve o necessário para a volta. */
async function ida(provedor: 'google' | 'microsoft' = 'google', apelido = 'ana-souza') {
  const { url, cookie } = await inicioDoLogin(CFG, provedor, apelido, '', ORIGEM, T0);
  const u = new URL(url);
  const valor = cookie.split(';')[0]?.split('=')[1] as string;
  return {
    u,
    cookie,
    valor,
    state: u.searchParams.get('state') as string,
    nonce: u.searchParams.get('nonce') as string,
  };
}

describe('login do paciente: só identidade', () => {
  it('pede só openid, e-mail e perfil, com state, nonce e PKCE', async () => {
    for (const p of ['google', 'microsoft'] as const) {
      const { u, cookie } = await ida(p);
      expect(u.searchParams.get('scope')).toBe(ESCOPOS);
      expect(ESCOPOS.split(' ').sort()).toEqual(['email', 'openid', 'profile']);
      expect(u.toString()).not.toMatch(
        /calendar|drive|contacts|gmail|Calendars|Files|Contacts|Mail/,
      );
      expect(u.searchParams.get('code_challenge_method')).toBe('S256');
      expect(u.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(u.searchParams.get('state')).toBeTruthy();
      expect(u.searchParams.get('nonce')).toBeTruthy();
      expect(u.searchParams.get('redirect_uri')).toBe(`${ORIGEM}/_/volta`);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain(`${COOKIE_LOGIN}=`);
    }
  });

  it('confere o id_token e devolve um código embaralhado por agenda', async () => {
    const i = await ida();
    const v = await voltaDoLogin(
      CFG,
      new URLSearchParams({ code: 'codigo-do-google', state: i.state }),
      i.valor,
      ORIGEM,
      T0,
      provedorFalso(() => idToken(claimsGoogle(i.nonce))),
    );
    expect(v.codigo).toMatch(CODIGO);
    expect(v).toMatchObject({ apelido: 'ana-souza', nome: 'Maria Inventada Silva' });
    // A mesma pessoa noutra agenda: outro código (nenhuma agenda reconhece a outra).
    const outra = await codigoDaConta(
      SEGREDO,
      'bia-lima',
      'google',
      'https://accounts.google.com',
      '109876543210',
    );
    expect(outra).not.toBe(v.codigo);
    expect(v.codigo).not.toContain('109876543210');
  });

  it('recusa token forjado, vencido, de outro app, repetido ou de outro emissor', async () => {
    const i = await ida();
    const tentar = (claims: Record<string, unknown>, k?: CryptoKey) =>
      conferirIdToken(
        'google',
        '',
        GOOGLE.id,
        i.nonce,
        T0,
        provedorFalso(() => idToken(claims, k)),
      );
    const conferir = async (claims: Record<string, unknown>, k?: CryptoKey) =>
      conferirIdToken(
        'google',
        await idToken(claims, k),
        GOOGLE.id,
        i.nonce,
        T0,
        provedorFalso(async () => ''),
      );
    await expect(tentar(claimsGoogle(i.nonce))).rejects.toThrow(ErroLogin);
    await expect(conferir(claimsGoogle(i.nonce), falsa.privateKey)).rejects.toThrow(ErroLogin);
    await expect(
      conferir(claimsGoogle(i.nonce, { exp: Math.floor(T0 / 1000) - 120 })),
    ).rejects.toThrow('vencido');
    await expect(conferir(claimsGoogle(i.nonce, { aud: 'outro-app' }))).rejects.toThrow(
      'outro app',
    );
    await expect(conferir(claimsGoogle('outro-nonce'))).rejects.toThrow('repetido');
    await expect(conferir(claimsGoogle(i.nonce, { iss: 'https://login.exemplo' }))).rejects.toThrow(
      'emissor',
    );
    // Microsoft: o emissor tem o diretório (tid) da conta.
    const ms = await conferirIdToken(
      'microsoft',
      await idToken({
        ...claimsGoogle(i.nonce),
        aud: MICROSOFT.id,
        tid: TID,
        iss: `https://login.microsoftonline.com/${TID}/v2.0`,
      }),
      MICROSOFT.id,
      i.nonce,
      T0,
      provedorFalso(async () => ''),
    );
    expect(ms.sub).toBe('109876543210');
    await expect(
      conferirIdToken(
        'microsoft',
        await idToken({
          ...claimsGoogle(i.nonce),
          aud: MICROSOFT.id,
          tid: TID,
          iss: 'https://login.microsoftonline.com/outro/v2.0',
        }),
        MICROSOFT.id,
        i.nonce,
        T0,
        provedorFalso(async () => ''),
      ),
    ).rejects.toThrow('emissor');
  });

  it('recusa volta sem a ida, com state trocado ou cookie adulterado', async () => {
    const i = await ida();
    const buscar = provedorFalso(() => idToken(claimsGoogle(i.nonce)));
    const volta = (state: string, valor: string | undefined, agora = T0) =>
      voltaDoLogin(CFG, new URLSearchParams({ code: 'c', state }), valor, ORIGEM, agora, buscar);
    await expect(volta(i.state, undefined)).rejects.toThrow(ErroLogin);
    await expect(volta('outro', i.valor)).rejects.toThrow(ErroLogin);
    await expect(volta(i.state, `${i.valor}x`)).rejects.toThrow(ErroLogin);
    await expect(volta(i.state, i.valor, T0 + 11 * 60_000)).rejects.toThrow('demorou');
  });

  it('a sessão de uma agenda não vale noutra e vence em 30 minutos', async () => {
    const agora = Date.now();
    const cookie = (await novaSessao(SEGREDO, 'ana-souza', 'C'.repeat(43), agora)).split(';')[0];
    expect(await sessaoDaAgenda(SEGREDO, cookie as string, 'ana-souza', agora)).toBe(
      'C'.repeat(43),
    );
    expect(await sessaoDaAgenda(SEGREDO, cookie as string, 'bia-lima', agora)).toBeNull();
    // Copiar o cookie de uma agenda para o nome da outra também não serve.
    const trocado = (cookie as string).replace(cookieSessao('ana-souza'), cookieSessao('bia-lima'));
    expect(await sessaoDaAgenda(SEGREDO, trocado, 'bia-lima', agora)).toBeNull();
    expect(
      await sessaoDaAgenda(SEGREDO, cookie as string, 'ana-souza', agora + 31 * 60_000),
    ).toBeNull();
    expect(await sessaoDaAgenda('outro-segredo', cookie as string, 'ana-souza', agora)).toBeNull();
  });
});

// ─── A reserva no Durable Object ─────────────────────────────────────────────────────────────

function novoBanco(): Banco {
  const db = new DatabaseSync(':memory:');
  const b: Banco = { exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[] };
  preparar(b);
  return b;
}

type Par = { publica: string; privada: CryptoKey };
let par: Par;
beforeAll(async () => {
  const k = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  par = {
    publica: paraBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))),
    privada: k.privateKey,
  };
});

let relogio = T0;
async function assinado(acao: PedidoAssinado['acao'], apelido: string, corpo: unknown) {
  relogio += 1000;
  const ts = relogio;
  const texto = JSON.stringify(corpo);
  const frase = await fraseAssinada(acao, apelido, ts, texto);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, par.privada, new TextEncoder().encode(frase)),
  );
  return { acao, apelido, ts, corpo: texto, assinatura: paraBase64Url(sig) };
}

const RESERVA = { ligada: true, maxFuturas: 2, cancelarHoras: 24 };
function publicacao(reserva: unknown = RESERVA) {
  return {
    perfil: {
      nome: 'Ana Inventada Souza',
      titulo: 'Psicóloga',
      crp: '06/000000',
      apresentacao: null,
      cor: null,
    },
    modo: 'livres_e_bloqueios',
    regras: { antecedenciaHoras: 12, diasAFrente: 30, ...(reserva ? { reserva } : {}) },
    whatsapp: '5511988887777',
    modelo: 'Olá! Sou {nome}. Gostaria de reservar o horário de {dia}, às {hora}.',
    links: [{ id: 'principal', ativo: true }],
    mascara: {
      v: 1,
      duracao: 50,
      dias: [
        { data: '2026-11-16', h: [[1080, 'L']] },
        {
          data: '2026-11-18',
          h: [
            [480, 'L'],
            [540, 'L'],
            [600, 'I'],
          ],
        },
        { data: '2026-11-19', h: [[480, 'L']] },
        { data: '2026-11-20', h: [[480, 'L']] },
      ],
    },
  };
}

async function agenda(apelido = 'ana-souza', reserva: unknown = RESERVA) {
  const b = novoBanco();
  relogio = T0;
  await executar(
    b,
    'criar',
    await assinado('criar', apelido, { chaveAssinatura: par.publica, chaveCaixa: 'B'.repeat(43) }),
    relogio,
  );
  await executar(b, 'publicar', await assinado('publicar', apelido, publicacao(reserva)), relogio);
  return b;
}

const MARIA = 'M'.repeat(43);
const JOAO = 'J'.repeat(43);
const pacote = 'P'.repeat(120);
const envio = (n: number) => `reserva-teste-${String(n).padStart(6, '0')}`;
const reservar = (b: Banco, codigo: string, data: string, min: number, n: number, agora = T0) =>
  executar(b, 'reservar', { codigo, data, min, envio: envio(n), pacote }, agora);
const buscar = async (b: Banco, apelido: string, corpo: Record<string, unknown> = {}) =>
  executar(b, 'buscar', await assinado('buscar', apelido, corpo), relogio) as Promise<{
    reservas: {
      id: string;
      codigo: string;
      data: string;
      min: number;
      cancelada_em: number | null;
    }[];
  }>;
const estado = async (b: Banco, data: string, min: number) => {
  const v = (await executar(b, 'ver', { link: '' }, T0)) as {
    mascara: { dias: { data: string; h: [number, string][] }[] };
  };
  return v.mascara.dias.find((d) => d.data === data)?.h.find(([m]) => m === min)?.[1];
};

describe('reserva automática', () => {
  it('conta sem o 1º horário confirmado não trava nada, nem com o app fechado', async () => {
    const b = await agenda();
    await expect(reservar(b, MARIA, '2026-11-18', 480, 1)).rejects.toMatchObject({
      codigo: 'sem_liberacao',
      status: 403,
    });
    expect(await executar(b, 'eu', { codigo: MARIA }, T0)).toMatchObject({
      liberada: false,
      reservaLigada: false,
      whatsapp: null,
      reservas: [],
    });
    expect(await estado(b, '2026-11-18', 480)).toBe('L');
  });

  it('conta liberada trava na hora (o app nem precisa abrir) e o horário some para todos', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    const r = (await reservar(b, MARIA, '2026-11-18', 480, 1)) as { reservada: string };
    expect(r.reservada).toBe(envio(1));
    expect(await estado(b, '2026-11-18', 480)).toBe('I');
    expect(await executar(b, 'eu', { codigo: MARIA }, T0)).toMatchObject({
      liberada: true,
      reservaLigada: true,
      whatsapp: '5511988887777',
      reservas: [
        {
          id: envio(1),
          data: '2026-11-18',
          min: 480,
          duracao: 50,
          cancelaAte: instanteDeBrasilia('2026-11-18', 480) - 24 * 3_600_000,
        },
      ],
    });
    // O mesmo envio de novo (a rede caiu): não duplica.
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    expect(b.exec('SELECT COUNT(*) AS n FROM reservas')[0]?.n).toBe(1);
  });

  it('dois pedidos ao mesmo horário: só um ganha', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA, JOAO] });
    const r = await Promise.allSettled([
      reservar(b, MARIA, '2026-11-18', 540, 1),
      reservar(b, JOAO, '2026-11-18', 540, 2),
    ]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(r.find((x) => x.status === 'rejected')).toMatchObject({
      reason: { codigo: 'ocupado', status: 409 },
    });
    // Indisponível, antecedência mínima e reserva desligada também são recusados.
    await expect(reservar(b, MARIA, '2026-11-18', 600, 3)).rejects.toMatchObject({
      codigo: 'ocupado',
    });
    await expect(reservar(b, MARIA, '2026-11-16', 1080, 4)).rejects.toMatchObject({
      codigo: 'antecedencia',
    });
    const desligada = await agenda('bia-lima', { ...RESERVA, ligada: false });
    await buscar(desligada, 'bia-lima', { liberar: [MARIA] });
    await expect(reservar(desligada, MARIA, '2026-11-18', 480, 5)).rejects.toMatchObject({
      codigo: 'sem_liberacao',
    });
  });

  it('respeita o limite de reservas futuras', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    await reservar(b, MARIA, '2026-11-19', 480, 2);
    await expect(reservar(b, MARIA, '2026-11-20', 480, 3)).rejects.toMatchObject({
      codigo: 'limite_reservas',
    });
  });

  it('liberação revogada para de valer na hora', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    await buscar(b, 'ana-souza', { revogar: [MARIA] });
    await expect(reservar(b, MARIA, '2026-11-19', 480, 2)).rejects.toMatchObject({
      codigo: 'sem_liberacao',
    });
    expect(await executar(b, 'eu', { codigo: MARIA }, T0)).toMatchObject({
      liberada: false,
      whatsapp: null,
    });
  });

  it('cancela dentro do prazo; fora dele, manda falar pelo WhatsApp', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    await reservar(b, MARIA, '2026-11-19', 480, 2);
    await executar(b, 'cancelar', { codigo: MARIA, id: envio(1), pacote }, T0);
    expect(await estado(b, '2026-11-18', 480)).toBe('L');
    // 19/11 às 8h, cancelado às 9h do dia 18: menos de 24 h.
    const tarde = instanteDeBrasilia('2026-11-18', 540);
    await expect(
      executar(b, 'cancelar', { codigo: MARIA, id: envio(2), pacote }, tarde),
    ).rejects.toMatchObject({ codigo: 'prazo' });
    // Ninguém cancela a reserva de outra conta.
    await buscar(b, 'ana-souza', { liberar: [JOAO] });
    await expect(
      executar(b, 'cancelar', { codigo: JOAO, id: envio(2), pacote }, T0),
    ).rejects.toMatchObject({ codigo: 'nao_encontrada' });
  });

  it('o app recebe reservas e cancelamentos uma vez cada', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    let r = await buscar(b, 'ana-souza');
    expect(r.reservas).toMatchObject([
      { id: envio(1), codigo: MARIA, data: '2026-11-18', min: 480, cancelada_em: null },
    ]);
    r = await buscar(b, 'ana-souza', { vistas: [{ id: envio(1), ate: 1 }] });
    expect(r.reservas).toEqual([]);
    await executar(b, 'cancelar', { codigo: MARIA, id: envio(1), pacote }, T0);
    r = await buscar(b, 'ana-souza');
    expect(r.reservas).toMatchObject([{ id: envio(1), cancelada_em: T0 }]);
    r = await buscar(b, 'ana-souza', { vistas: [{ id: envio(1), ate: 2 }] });
    expect(r.reservas).toEqual([]);
  });

  it('uma conta, várias psicólogas: cada agenda responde só pelo que é dela', async () => {
    const id = { iss: 'https://accounts.google.com', sub: '109876543210' };
    const codigoEm = (a: string) => codigoDaConta(SEGREDO, a, 'google', id.iss, id.sub);
    const a = await agenda('ana-souza');
    const bb = await agenda('bia-lima');
    const c = await agenda('cris-melo');
    const [ca, cb, cc] = await Promise.all([
      codigoEm('ana-souza'),
      codigoEm('bia-lima'),
      codigoEm('cris-melo'),
    ]);
    expect(new Set([ca, cb, cc]).size).toBe(3);
    await buscar(a, 'ana-souza', { liberar: [ca] });
    await buscar(bb, 'bia-lima', { liberar: [cb] });
    await buscar(bb, 'bia-lima', { revogar: [cb] });
    await reservar(a, ca, '2026-11-18', 480, 1);
    await expect(reservar(bb, cb, '2026-11-18', 480, 2)).rejects.toMatchObject({
      codigo: 'sem_liberacao',
    });
    await expect(reservar(c, cc, '2026-11-18', 480, 3)).rejects.toMatchObject({
      codigo: 'sem_liberacao',
    });
    // Liberar na agenda C depois não mexe em A nem em B.
    await buscar(c, 'cris-melo', { liberar: [cc] });
    await reservar(c, cc, '2026-11-18', 480, 4);
    expect(await executar(a, 'eu', { codigo: ca }, T0)).toMatchObject({ liberada: true });
    expect(await executar(bb, 'eu', { codigo: cb }, T0)).toMatchObject({ liberada: false });
    // O código de uma agenda não vale noutra.
    expect(await executar(c, 'eu', { codigo: ca }, T0)).toMatchObject({ liberada: false });
  });

  it('apagar a agenda apaga as contas e as reservas', async () => {
    const b = await agenda();
    await buscar(b, 'ana-souza', { liberar: [MARIA] });
    await reservar(b, MARIA, '2026-11-18', 480, 1);
    await executar(b, 'excluir', await assinado('excluir', 'ana-souza', {}), relogio);
    expect(b.exec('SELECT * FROM contas')).toEqual([]);
    expect(b.exec('SELECT * FROM reservas')).toEqual([]);
  });
});

// ─── Pelo Worker, como o navegador faz ───────────────────────────────────────────────────────

describe('rotas do login e da conta', () => {
  function envDe(bancos: Record<string, Banco>, extra: Record<string, unknown> = {}) {
    return {
      SERVIDOR_SEGREDO: SEGREDO,
      LOGIN_GOOGLE_ID: GOOGLE.id,
      LOGIN_GOOGLE_SEGREDO: GOOGLE.segredo,
      AGENDAS: {
        idFromName: (n: string) => n,
        get: (n: string) => ({
          fetch: async (r: Request) => {
            const { acao, ...d } = (await r.json()) as { acao: string } & Record<string, unknown>;
            try {
              return Response.json(await executar(bancos[n] as Banco, acao, d, T0));
            } catch (e) {
              const x = e as { codigo: string; status: number; message: string };
              return Response.json({ erro: x.codigo, mensagem: x.message }, { status: x.status });
            }
          },
        }),
      },
      ...extra,
    } as unknown as Parameters<typeof rotear>[1];
  }

  it('do botão "Entrar com Google" até reservar, sem nada da pessoa no servidor', async () => {
    esquecerMemoria();
    const log = vi.spyOn(console, 'log');
    const b = await agenda();
    const pedidosAoGoogle: string[] = [];
    let nonce = '';
    const env = envDe(
      { 'ana-souza': b },
      {
        BUSCAR_LOGIN: provedorFalso(() => {
          const seg = Math.floor(Date.now() / 1000);
          return idToken(claimsGoogle(nonce, { iat: seg, exp: seg + 3600 }));
        }, pedidosAoGoogle),
      },
    );
    // A página mostra o botão só do que está configurado (aqui, só o Google).
    const html = await (await pagina(new Request(`${ORIGEM}/ana-souza`), env, T0)).text();
    expect(html).toContain('/_/entrar?agenda=ana-souza&amp;provedor=google');
    expect(html).not.toContain('provedor=microsoft');
    expect(html).toContain('"login":["google"]');

    const agora = Date.now();
    const r1 = await login(
      new Request(`${ORIGEM}/_/entrar?agenda=ana-souza&provedor=google`),
      env,
      agora,
    );
    expect(r1.status).toBe(302);
    const destino = new URL(r1.headers.get('Location') as string);
    expect(destino.origin).toBe('https://accounts.google.com');
    nonce = destino.searchParams.get('nonce') as string;
    const ida = (r1.headers.get('Set-Cookie') as string).split(';')[0] as string;
    const r2 = await login(
      new Request(
        `${ORIGEM}/_/volta?code=codigo-de-mentira&state=${destino.searchParams.get('state')}`,
        { headers: { Cookie: ida } },
      ),
      env,
      agora,
    );
    expect(r2.status).toBe(302);
    const volta = r2.headers.get('Location') as string;
    expect(volta).toMatch(/^\/ana-souza#entrou=/);
    // Na troca, o segredo do app vai ao Google, mas nada pede agenda, Drive ou contatos.
    expect(pedidosAoGoogle.join('\n')).not.toMatch(/calendar|drive|contacts/i);
    const sessao = r2.headers
      .getSetCookie()
      .find((c) => c.startsWith(cookieSessao('ana-souza'))) as string;
    expect(sessao).toContain('HttpOnly');
    const cookie = sessao.split(';')[0] as string;
    const codigo = await sessaoDaAgenda(SEGREDO, cookie, 'ana-souza');
    expect(codigo).toMatch(CODIGO);

    const pedir = (caminho: string, metodo = 'GET', corpo?: unknown, origem = ORIGEM) =>
      rotear(
        new Request(`${ORIGEM}/api/agendas/ana-souza/${caminho}`, {
          method: metodo,
          headers: { Cookie: cookie, Origin: origem, 'Content-Type': 'application/json' },
          ...(corpo ? { body: JSON.stringify(corpo) } : {}),
        }),
        env,
      );
    expect(await (await pedir('eu')).json()).toMatchObject({ liberada: false });
    // A psicóloga libera (pelo app, assinado) e a pessoa reserva sozinha.
    await buscar(b, 'ana-souza', { liberar: [codigo] });
    const reserva = await pedir('reservar', 'POST', {
      data: '2026-11-18',
      min: 480,
      envio: envio(1),
      pacote,
    });
    expect(reserva.status).toBe(200);
    // Outra origem não usa a sessão; sem cookie, nada.
    expect(
      (await pedir('reservar', 'POST', { data: '2026-11-18', min: 540 }, 'https://mal.exemplo'))
        .status,
    ).toBe(403);
    const semCookie = await rotear(
      new Request(`${ORIGEM}/api/agendas/ana-souza/eu`, { headers: { Origin: ORIGEM } }),
      env,
    );
    expect(semCookie.status).toBe(401);
    // Sair apaga o cookie.
    expect((await pedir('sair', 'POST', {})).headers.get('Set-Cookie')).toContain('Max-Age=0');

    // O que o servidor guarda da pessoa: o código embaralhado e o horário. Nada de nome, e-mail
    // ou o número da conta, nem no banco nem nos registros.
    const tudo = JSON.stringify([
      b.exec('SELECT * FROM contas'),
      b.exec('SELECT * FROM reservas'),
      b.exec('SELECT * FROM agenda'),
      b.exec('SELECT * FROM contadores'),
    ]);
    for (const segredo of ['Maria', 'maria.inventada', '109876543210', 'example.com'])
      expect(tudo).not.toContain(segredo);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Maria|maria\.inventada|109876543210/);
    log.mockRestore();
    expect(lerCookies(cookie)[cookieSessao('ana-souza')]).not.toContain('Maria');
  });

  it('sem configuração, não há botão e /_/entrar volta para o início', async () => {
    esquecerMemoria();
    const b = await agenda();
    const env = envDe({ 'ana-souza': b }, { SERVIDOR_SEGREDO: undefined });
    const html = await (await pagina(new Request(`${ORIGEM}/ana-souza`), env, T0)).text();
    expect(html).not.toContain('/_/entrar');
    const r = await login(
      new Request(`${ORIGEM}/_/entrar?agenda=ana-souza&provedor=google`),
      env,
      Date.now(),
    );
    expect(r.headers.get('Location')).toBe('/');
  });

  it('login que falha vai para a página de aviso e apaga a ida', async () => {
    const env = envDe({});
    const r = await login(new Request(`${ORIGEM}/_/volta?code=x&state=y`), env, Date.now());
    expect(r.headers.get('Location')).toBe('/_/login-falhou.html');
    expect(r.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });
});
