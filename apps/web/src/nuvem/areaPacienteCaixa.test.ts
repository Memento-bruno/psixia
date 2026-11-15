// Área do paciente (ADR 0029), ponta a ponta: o banco da psicóloga, o servidor da agenda (SQLite do
// Node no lugar do Durable Object) e o paciente (o mesmo código da página dele), com um Google de
// mentira. Só dados INVENTADOS.
import { DatabaseSync } from 'node:sqlite';
import {
  aceitarConvite,
  adicionarPsicologa,
  clienteCaixa,
  itemRespondido,
  novoCofre,
  sincronizar,
} from '@psixia/area-paciente';
import {
  type CartaParaPaciente,
  lerCarta,
  lerConviteLink,
  TITULO_MEU_CADASTRO,
} from '@psixia/core';
import { prontoCaixa } from '@psixia/crypto/caixa';
import {
  abrirParaPaciente,
  LIMITE_ENVELOPE_CAIXA,
  lerFragmento,
  novasChavesPaciente,
  selarChaveParaAgenda,
  selarParaPaciente,
  selarResposta,
} from '@psixia/crypto/envelope';
import { aplicarMigracoes, type Banco as BancoApp } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  type Banco,
  executar,
  fraseAssinada,
  LIMITE_ENVELOPE,
  MAX_PARA_PSICOLOGA,
  type PedidoAssinado,
  paraBase64Url,
  preparar,
} from '../../../../servidor/agenda/agendas';
import { codigoDaConta, esquecerChaves } from '../../../../servidor/agenda/login';
import {
  COOKIE_PACIENTE,
  ESCOPOS_PACIENTE,
  MAX_AGENDAS_POR_CHAMADA,
} from '../../../../servidor/agenda/paciente';
import { apiPaciente, areaPaciente } from '../../../../servidor/agenda/worker';
import { prepararAgendaPublica } from '../banco/agendaPublica';
import {
  convidarArea,
  desligarArea,
  envelopesParaEnviar,
  marcarEntregues,
  receberCaixaDaAgenda,
  receberChaveDaAgenda,
  situacaoArea,
} from '../banco/areaPaciente';
import { criarPaciente, type DadosPaciente } from '../banco/pacientes';
import { ligarConta } from '../banco/reservaAgenda';

const T0 = Date.UTC(2026, 10, 16, 12, 0);
const SEGREDO = 'segredo-de-teste-que-nao-vale-nada-0123456789';
const GOOGLE = { id: 'cliente-google.apps.googleusercontent.com', segredo: 'x' };
const ORIGEM = 'https://agenda.exemplo';
const SUB = '109876543210';

// ─── Um Google de mentira ────────────────────────────────────────────────────────────────────

const b64 = (o: unknown) => paraBase64Url(new TextEncoder().encode(JSON.stringify(o)));
let rsa: CryptoKeyPair;
let jwk: JsonWebKey;
type Par = { publica: string; privada: CryptoKey };
let ed: Par;
beforeAll(async () => {
  await prontoCaixa();
  rsa = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  jwk = await crypto.subtle.exportKey('jwk', rsa.publicKey);
  const k = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  ed = {
    publica: paraBase64Url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey))),
    privada: k.privateKey,
  };
});
afterEach(() => esquecerChaves());

async function idToken(nonce: string) {
  const seg = Math.floor(Date.now() / 1000);
  const cab = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
  const corpo = b64({
    iss: 'https://accounts.google.com',
    aud: GOOGLE.id,
    sub: SUB,
    email: 'maria.inventada@example.com',
    name: 'Maria Inventada Silva',
    nonce,
    iat: seg,
    exp: seg + 3600,
  });
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    rsa.privateKey,
    new TextEncoder().encode(`${cab}.${corpo}`),
  );
  return `${cab}.${corpo}.${paraBase64Url(new Uint8Array(sig))}`;
}

function googleFalso(nonce: () => string, escopo: string, pedidos: string[]) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    pedidos.push(`${u} ${init?.body ?? ''}`);
    if (u.includes('certs')) return Response.json({ keys: [{ ...jwk, kid: 'k1' }] });
    return Response.json({
      id_token: await idToken(nonce()),
      access_token: 'acesso-do-drive-de-mentira',
      expires_in: 3599,
      scope: escopo,
    });
  }) as typeof fetch;
}

// ─── O servidor da agenda ────────────────────────────────────────────────────────────────────

function novoDO(): Banco {
  const db = new DatabaseSync(':memory:');
  const b: Banco = { exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[] };
  preparar(b);
  return b;
}

let relogio = T0;
async function assinado(acao: PedidoAssinado['acao'], apelido: string, corpo: unknown) {
  relogio += 1000;
  const texto = JSON.stringify(corpo);
  const frase = await fraseAssinada(acao, apelido, relogio, texto);
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, ed.privada, new TextEncoder().encode(frase)),
  );
  return { acao, apelido, ts: relogio, corpo: texto, assinatura: paraBase64Url(sig) };
}

const PUBLICACAO = {
  perfil: {
    nome: 'Ana Inventada Souza',
    titulo: 'Psicóloga',
    crp: '06/000000',
    apresentacao: null,
    cor: null,
  },
  modo: 'livres_e_bloqueios',
  regras: { antecedenciaHoras: 12, diasAFrente: 30 },
  whatsapp: '5511988887777',
  modelo: 'Olá! Sou {nome}. Gostaria de reservar o horário de {dia}, às {hora}.',
  links: [{ id: 'principal', ativo: true }],
  mascara: { v: 1, duracao: 50, dias: [{ data: '2026-11-18', h: [[480, 'L']] }] },
};

async function agendaNoServidor(apelido: string, chaveCaixa: string) {
  const b = novoDO();
  relogio = T0;
  await executar(
    b,
    'criar',
    await assinado('criar', apelido, { chaveAssinatura: ed.publica, chaveCaixa }),
    relogio,
  );
  await executar(b, 'publicar', await assinado('publicar', apelido, PUBLICACAO), relogio);
  return b;
}

type Caixa = {
  aceitos: string[];
  recusados: string[];
  respostas: { id: string; codigo: string; envelope: string }[];
};
const buscar = async (b: Banco, apelido: string, caixa: unknown, agora = relogio) =>
  (
    (await executar(b, 'buscar', await assinado('buscar', apelido, { caixa }), agora)) as {
      caixa: Caixa;
    }
  ).caixa;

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
          const banco = bancos[n];
          try {
            if (!banco) return Response.json({ existe: false });
            return Response.json(await executar(banco, acao, d, T0));
          } catch (e) {
            const x = e as { codigo: string; status: number; message: string };
            return Response.json({ erro: x.codigo, mensagem: x.message }, { status: x.status });
          }
        },
      }),
    },
    ...extra,
  } as unknown as Parameters<typeof apiPaciente>[1];
}

// ─── O banco da psicóloga ────────────────────────────────────────────────────────────────────

const MARIA: DadosPaciente = {
  nome: 'Maria Inventada Silva',
  nascimento: '1990-03-07',
  sexo: null,
  escolaridade: null,
  formacao: null,
  profissao: 'Arquiteta',
  nacionalidade: null,
  naturalidade: null,
  cpf: null,
  email: 'maria.inventada@example.com',
  celular: null,
  valor_sessao_centavos: null,
  status: 'ativo',
  contato_nome: null,
  contato_telefone: null,
};

async function bancoDaAna(): Promise<{ app: BancoApp; chaveCaixa: string; maria: string }> {
  const app = abrirBancoNode();
  aplicarMigracoes(app);
  const c = await prepararAgendaPublica(app, 'ana-souza', 'Psicóloga');
  const maria = criarPaciente(app, MARIA);
  return { app, chaveCaixa: c.chaveCaixa, maria };
}

/** O paciente entra na área pelo Google; devolve o cookie da sessão e a página da volta. */
async function entrar(env: ReturnType<typeof envDe>, ctx: { nonce: string }, adicionar = '') {
  const agora = Date.now();
  const r1 = await areaPaciente(
    new Request(`${ORIGEM}/_/paciente/entrar?provedor=google&adicionar=${adicionar}`),
    env,
    agora,
  );
  expect(r1.status).toBe(302);
  const destino = new URL(r1.headers.get('Location') as string);
  ctx.nonce = destino.searchParams.get('nonce') as string;
  const ida = (r1.headers.get('Set-Cookie') as string).split(';')[0] as string;
  const r2 = await areaPaciente(
    new Request(
      `${ORIGEM}/_/paciente/volta?code=codigo-de-mentira&state=${destino.searchParams.get('state')}`,
      { headers: { Cookie: ida } },
    ),
    env,
    agora,
  );
  const sessao = r2.headers.getSetCookie().find((c) => c.startsWith(`${COOKIE_PACIENTE}=`));
  return { destino, r2, cookie: (sessao ?? '').split(';')[0] as string, html: await r2.text() };
}

const api = (
  env: ReturnType<typeof envDe>,
  cookie: string,
  caminho: 'caixa' | 'enviar' | 'sair',
  corpo: unknown,
  origem = ORIGEM,
) =>
  apiPaciente(
    new Request(`${ORIGEM}/api/paciente/${caminho}`, {
      method: 'POST',
      headers: { Cookie: cookie, Origin: origem, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    }),
    env,
    Date.now(),
  );

type CaixaPaciente = {
  existe: boolean;
  nome?: string;
  chaveCaixa?: string;
  envelopes?: { id: string; envelope: string }[];
};
const caixaDe = async (env: ReturnType<typeof envDe>, cookie: string, agendas: string[]) =>
  (
    (await (await api(env, cookie, 'caixa', { agendas })).json()) as {
      agendas: Record<string, CaixaPaciente>;
    }
  ).agendas;

// ─── Os testes ───────────────────────────────────────────────────────────────────────────────

describe('login da área do paciente', () => {
  it('pede a pasta do Psixia no Drive (não sensível) e devolve o acesso só dentro da página', async () => {
    const ctx = { nonce: '' };
    const pedidos: string[] = [];
    const env = envDe(
      {},
      {
        BUSCAR_LOGIN: googleFalso(
          () => ctx.nonce,
          `openid ${ESCOPOS_PACIENTE.google.split(' ').slice(3).join(' ')}`,
          pedidos,
        ),
      },
    );
    const { destino, r2, cookie, html } = await entrar(env, ctx, 'ana-souza');
    expect(destino.origin).toBe('https://accounts.google.com');
    expect(destino.searchParams.get('scope')?.split(' ').sort()).toEqual([
      'email',
      'https://www.googleapis.com/auth/drive.appdata',
      'https://www.googleapis.com/auth/drive.file',
      'openid',
      'profile',
    ]);
    expect(destino.searchParams.get('redirect_uri')).toBe(`${ORIGEM}/_/paciente/volta`);
    expect(destino.searchParams.get('code_challenge_method')).toBe('S256');
    // Nada além da pasta do app: nem o Drive inteiro, nem agenda ou contatos (a lista acima é
    // exata), e o mesmo vale para a Microsoft.
    expect(ESCOPOS_PACIENTE.microsoft.split(' ').sort()).toEqual([
      'Files.ReadWrite.AppFolder',
      'email',
      'openid',
      'profile',
    ]);
    expect(r2.status).toBe(200);
    expect(r2.headers.get('Location')).toBeNull();
    expect(r2.headers.get('Cache-Control')).toBe('no-store');
    expect(r2.headers.get('Content-Security-Policy')).toContain("script-src 'self'");
    expect(r2.headers.get('Content-Security-Policy')).toContain('https://www.googleapis.com');
    expect(html).toContain('"acesso":"acesso-do-drive-de-mentira"');
    expect(html).toContain('"adicionar":"ana-souza"');
    expect(html).toContain('"semDrive":false');
    expect(cookie).toMatch(new RegExp(`^${COOKIE_PACIENTE}=`));
    // O cookie da sessão não leva nome, e-mail nem o acesso.
    expect(cookie).not.toMatch(/Maria|maria\.inventada|acesso-do-drive/);
    const completo = r2.headers.getSetCookie().join('\n');
    expect(completo).toContain('HttpOnly');
    expect(completo).toContain('Secure');
  });

  it('quem desmarca o Drive na tela do Google entra, mas a página sabe', async () => {
    const ctx = { nonce: '' };
    const env = envDe({}, { BUSCAR_LOGIN: googleFalso(() => ctx.nonce, 'openid email', []) });
    const { html } = await entrar(env, ctx);
    expect(html).toContain('"semDrive":true');
  });

  it('login que falha volta para /paciente com aviso; provedor desligado não sai', async () => {
    const env = envDe({});
    const r = await areaPaciente(
      new Request(`${ORIGEM}/_/paciente/volta?code=x&state=y`),
      env,
      Date.now(),
    );
    expect(r.headers.get('Location')).toBe('/paciente?erro=login');
    expect(r.headers.get('Set-Cookie')).toContain('Max-Age=0');
    const ms = await areaPaciente(
      new Request(`${ORIGEM}/_/paciente/entrar?provedor=microsoft`),
      env,
      Date.now(),
    );
    expect(ms.headers.get('Location')).toBe('/paciente');
    const pagina = await areaPaciente(new Request(`${ORIGEM}/paciente`), env, Date.now());
    expect(pagina.status).toBe(200);
    expect(await pagina.text()).toContain('"provedores":["google"]');
  });
});

describe('caixa de passagem', () => {
  it('ponta a ponta: chave pela agenda, "Meu cadastro" ida e volta, nada legível no servidor', async () => {
    const log = vi.spyOn(console, 'log');
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const servidor = await agendaNoServidor('ana-souza', chaveCaixa);
    const ctx = { nonce: '' };
    const env = envDe(
      { 'ana-souza': servidor },
      { BUSCAR_LOGIN: googleFalso(() => ctx.nonce, ESCOPOS_PACIENTE.google, []) },
    );
    // A Maria já marcou horário com login e a Ana confirmou (ADR 0028): a conta está ligada.
    const codigo = await codigoDaConta(
      SEGREDO,
      'ana-souza',
      'google',
      'https://accounts.google.com',
      SUB,
    );
    ligarConta(app, maria, codigo);

    // 1. A Maria entra na área pela agenda e deixa a chave dela, selada para a agenda.
    const { cookie } = await entrar(env, ctx, 'ana-souza');
    const chaves = await novasChavesPaciente();
    const c1 = (await caixaDe(env, cookie, ['ana-souza', 'nao-existe']))['ana-souza'];
    expect(c1).toMatchObject({ existe: true, nome: 'Ana Inventada Souza', envelopes: [] });
    const k1 = await selarChaveParaAgenda(c1?.chaveCaixa as string, chaves.publica);
    const dep = await api(env, cookie, 'enviar', {
      agenda: 'ana-souza',
      envelopes: [{ id: 'chave-maria-0001', envelope: k1 }],
    });
    expect(await dep.json()).toEqual({ ok: true, guardados: 1 });

    // 2. O app da Ana busca: liga a área e libera o "Meu cadastro".
    const b1 = await buscar(servidor, 'ana-souza', { enviar: [], confirmar: [] });
    expect(b1.respostas).toHaveLength(1);
    expect(b1.respostas[0]?.codigo).toBe(codigo);
    const r1 = await receberCaixaDaAgenda(app, b1.respostas);
    expect(r1).toMatchObject({ tratados: ['chave-maria-0001'], ligados: 1 });
    expect(situacaoArea(app, maria)).toMatchObject({ ligado: true, temEndereco: true, aEnviar: 1 });

    // 3. Na busca seguinte: confirma a chave e leva a carta.
    const fila = envelopesParaEnviar(app);
    const b2 = await buscar(servidor, 'ana-souza', { enviar: fila, confirmar: r1.tratados });
    expect(b2.aceitos).toEqual(fila.map((e) => e.id));
    expect(b2.respostas).toHaveLength(0);
    marcarEntregues(app, b2.aceitos);
    expect(situacaoArea(app, maria).aEnviar).toBe(0);

    // 4. A Maria abre a carta, responde o cadastro e apaga a carta da caixa.
    const c2 = (await caixaDe(env, cookie, ['ana-souza']))['ana-souza'];
    expect(c2?.envelopes).toHaveLength(1);
    const env1 = c2?.envelopes?.[0] as { id: string; envelope: string };
    const carta = lerCarta((await abrirParaPaciente(chaves, env1.envelope)).dados) as Extract<
      CartaParaPaciente,
      { tipo: 'liberar' }
    >;
    expect(carta.pedido.titulo).toBe(TITULO_MEU_CADASTRO);
    expect(carta.valores?.['cad.profissao']).toEqual({ texto: 'Arquiteta' });
    const resposta = await selarResposta(carta.pedido.k, carta.pedido.id, {
      tipo: 'cadastro',
      valores: { 'cad.profissao': { texto: 'Professora' } },
    });
    await api(env, cookie, 'enviar', {
      agenda: 'ana-souza',
      apagar: [env1.id],
      envelopes: [{ id: 'resposta-maria-0001', envelope: resposta }],
    });
    expect((await caixaDe(env, cookie, ['ana-souza']))['ana-souza']?.envelopes).toEqual([]);

    // 5. O app recebe a resposta como no link do 0026 e já manda outro "Meu cadastro".
    const b3 = await buscar(servidor, 'ana-souza', { enviar: [], confirmar: [] });
    const r3 = await receberCaixaDaAgenda(app, b3.respostas);
    expect(r3.resultados.map((x) => x.resultado)).toEqual(['recebido']);
    expect(r3.resultados[0]?.titulo).toBe(TITULO_MEU_CADASTRO);
    expect(situacaoArea(app, maria).aEnviar).toBe(1);
    await buscar(servidor, 'ana-souza', { enviar: [], confirmar: r3.tratados });
    expect(servidor.exec("SELECT * FROM caixa WHERE para = 'psicologa'")).toHaveLength(0);

    // O servidor nunca viu nome, e-mail, profissão nem a conta Google.
    const tudo = JSON.stringify([
      servidor.exec('SELECT * FROM caixa'),
      servidor.exec('SELECT * FROM contadores'),
      b1,
      b2,
      b3,
    ]);
    for (const x of ['Maria', 'maria.inventada', SUB, 'Professora', 'Arquiteta', 'cadastro'])
      expect(tudo).not.toContain(x);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Maria|Professora|Arquiteta/);
    log.mockRestore();
  });

  it('chave de conta que ela ainda não ligou é ignorada e sai do servidor', async () => {
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const servidor = await agendaNoServidor('ana-souza', chaveCaixa);
    const chaves = await novasChavesPaciente();
    await executar(
      servidor,
      'depositarPaciente',
      {
        codigo: 'Z'.repeat(43),
        envelopes: [
          {
            id: 'chave-estranha-01',
            envelope: await selarChaveParaAgenda(chaveCaixa, chaves.publica),
          },
        ],
      },
      relogio,
    );
    const b1 = await buscar(servidor, 'ana-souza', {});
    const r = await receberCaixaDaAgenda(app, b1.respostas);
    expect(r).toMatchObject({ tratados: ['chave-estranha-01'], ligados: 0 });
    expect(situacaoArea(app, maria).ligado).toBe(false);
    await buscar(servidor, 'ana-souza', { confirmar: r.tratados });
    expect(servidor.exec('SELECT * FROM caixa')).toHaveLength(0);
  });

  it('convite aceito pela caixa grava o código dito pelo servidor; área desligada não volta pela chave', async () => {
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const servidor = await agendaNoServidor('ana-souza', chaveCaixa);
    const chaves = await novasChavesPaciente();
    const codigo = 'M'.repeat(43);
    const { fragmento } = await convidarArea(app, maria, 'ana-souza');
    const convite = lerConviteLink(await lerFragmento(fragmento));
    // A página diz um código qualquer; vale o que o servidor diz (o da sessão de quem mandou).
    const aceite = await selarResposta(convite.k, convite.id, {
      tipo: 'vinculo',
      chave: chaves.publica,
      codigo: 'X'.repeat(43),
    });
    await executar(
      servidor,
      'depositarPaciente',
      { codigo, envelopes: [{ id: 'aceite-maria-01', envelope: aceite }] },
      relogio,
    );
    const b1 = await buscar(servidor, 'ana-souza', {});
    const r1 = await receberCaixaDaAgenda(app, b1.respostas);
    expect(r1.resultados.map((x) => x.resultado)).toEqual(['recebido']);
    expect(envelopesParaEnviar(app).map((e) => e.codigo)).toEqual([codigo]);

    // Desligada pela Ana: a chave que chega depois (mesmo de conta ligada) não religa.
    ligarConta(app, maria, codigo);
    await desligarArea(app, maria);
    const k1 = await selarChaveParaAgenda(chaveCaixa, chaves.publica);
    expect(await receberChaveDaAgenda(app, codigo, k1)).toBe('ignorado');
    expect(situacaoArea(app, maria).ligado).toBe(false);
  });

  it('chave nova da mesma conta (ele perdeu a pasta escondida) troca a chave e reenvia o cadastro', async () => {
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const codigo = 'M'.repeat(43);
    ligarConta(app, maria, codigo);
    const velha = await novasChavesPaciente();
    const nova = await novasChavesPaciente();
    expect(
      await receberChaveDaAgenda(
        app,
        codigo,
        await selarChaveParaAgenda(chaveCaixa, velha.publica),
      ),
    ).toBe('ligado');
    expect(
      await receberChaveDaAgenda(
        app,
        codigo,
        await selarChaveParaAgenda(chaveCaixa, velha.publica),
      ),
    ).toBe('igual');
    expect(
      await receberChaveDaAgenda(app, codigo, await selarChaveParaAgenda(chaveCaixa, nova.publica)),
    ).toBe('ligado');
    const fila = envelopesParaEnviar(app);
    expect(fila).toHaveLength(2);
    await expect(abrirParaPaciente(nova, fila[1]?.envelope as string)).resolves.toBeTruthy();
    // Selada para outra agenda: ignorada.
    const outra = await bancoDaAna();
    expect(
      await receberChaveDaAgenda(
        app,
        codigo,
        await selarChaveParaAgenda(outra.chaveCaixa, nova.publica),
      ),
    ).toBe('ignorado');
  });

  it('cada conta só vê o que é dela; a sessão é da mesma origem', async () => {
    const servidor = await agendaNoServidor('ana-souza', 'B'.repeat(43));
    const ctx = { nonce: '' };
    const env = envDe(
      { 'ana-souza': servidor },
      { BUSCAR_LOGIN: googleFalso(() => ctx.nonce, ESCOPOS_PACIENTE.google, []) },
    );
    const { cookie } = await entrar(env, ctx);
    const chaves = await novasChavesPaciente();
    const outra = await novasChavesPaciente();
    const codigo = await codigoDaConta(
      SEGREDO,
      'ana-souza',
      'google',
      'https://accounts.google.com',
      SUB,
    );
    const para = async (k: string, id: string, c: string) => ({
      id,
      codigo: c,
      envelope: await selarParaPaciente(k, { tipo: 'desligar' }),
    });
    const b = await buscar(servidor, 'ana-souza', {
      enviar: [
        await para(chaves.publica, 'carta-maria-01', codigo),
        await para(outra.publica, 'carta-joao-001', 'J'.repeat(43)),
        { id: 'carta-ruim-001', codigo, envelope: 'texto aberto' },
      ],
    });
    expect(b.aceitos).toEqual(['carta-maria-01', 'carta-joao-001']);
    expect(b.recusados).toEqual(['carta-ruim-001']);
    const minha = (await caixaDe(env, cookie, ['ana-souza']))['ana-souza'];
    expect(minha?.envelopes?.map((e) => e.id)).toEqual(['carta-maria-01']);
    // Apagar a carta de outra conta não apaga.
    await api(env, cookie, 'enviar', { agenda: 'ana-souza', apagar: ['carta-joao-001'] });
    expect(servidor.exec("SELECT id FROM caixa WHERE id = 'carta-joao-001'")).toHaveLength(1);
    // O mesmo envio de novo (a resposta se perdeu) não duplica.
    const de_novo = await buscar(servidor, 'ana-souza', {
      enviar: [await para(chaves.publica, 'carta-maria-01', codigo)],
    });
    expect(de_novo.aceitos).toEqual(['carta-maria-01']);
    expect(servidor.exec('SELECT id FROM caixa')).toHaveLength(2);

    // Outra origem, sem cookie, agendas demais.
    expect((await api(env, cookie, 'caixa', { agendas: [] }, 'https://mal.exemplo')).status).toBe(
      403,
    );
    expect((await api(env, '', 'caixa', { agendas: ['ana-souza'] })).status).toBe(401);
    const muitas = Array.from({ length: MAX_AGENDAS_POR_CHAMADA + 1 }, (_, i) => `agenda-${i}`);
    expect((await api(env, cookie, 'caixa', { agendas: muitas })).status).toBe(413);
    const sair = await api(env, cookie, 'sair', {});
    expect(sair.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });

  it('tetos: tamanho, quantidade por envio, fila esperando a psicóloga e 30 dias', async () => {
    const servidor = await agendaNoServidor('ana-souza', 'B'.repeat(43));
    expect(LIMITE_ENVELOPE).toBe(LIMITE_ENVELOPE_CAIXA);
    const codigo = 'M'.repeat(43);
    const depositar = (envelopes: unknown[], agora = relogio) =>
      executar(servidor, 'depositarPaciente', { codigo, envelopes }, agora);
    const k1 = (n: number) => ({
      id: `chave-teste-${String(n).padStart(4, '0')}`,
      envelope: `PSIXIA-K1.${'A'.repeat(100)}`,
    });
    await expect(
      depositar([{ id: 'grande-demais', envelope: `PSIXIA-K1.${'A'.repeat(LIMITE_ENVELOPE)}` }]),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    await expect(
      depositar([{ id: 'para-mim-mesmo', envelope: 'PSIXIA-P1.AAAA' }]),
    ).rejects.toMatchObject({ codigo: 'invalido' });
    await expect(depositar([1, 2, 3, 4, 5, 6].map(k1))).rejects.toMatchObject({ codigo: 'grande' });
    for (let i = 0; i < MAX_PARA_PSICOLOGA / 5; i++)
      await depositar([0, 1, 2, 3, 4].map((j) => k1(i * 5 + j)));
    await expect(depositar([k1(999)])).rejects.toMatchObject({ codigo: 'cheia' });
    // Em 30 dias a caixa se limpa sozinha.
    const depois = relogio + 31 * 86_400_000;
    await expect(depositar([k1(999)], depois)).resolves.toMatchObject({ guardados: 1 });
    expect(servidor.exec('SELECT id FROM caixa')).toHaveLength(1);
  });

  it('apagar a agenda apaga a caixa', async () => {
    const servidor = await agendaNoServidor('ana-souza', 'B'.repeat(43));
    await executar(
      servidor,
      'depositarPaciente',
      {
        codigo: 'M'.repeat(43),
        envelopes: [{ id: 'chave-teste-0001', envelope: `PSIXIA-K1.${'A'.repeat(100)}` }],
      },
      relogio,
    );
    await executar(servidor, 'excluir', await assinado('excluir', 'ana-souza', {}), relogio);
    expect(servidor.exec('SELECT id FROM caixa')).toHaveLength(0);
  });
});

describe('a página do paciente (pacote da área)', () => {
  /** O fetch da página: /api/paciente/* no Worker, com o cookie da sessão. */
  const buscarDaPagina = (env: ReturnType<typeof envDe>, cookie: string) =>
    (async (url: string | URL | Request, init?: RequestInit) =>
      apiPaciente(
        new Request(`${ORIGEM}${String(url)}`, {
          ...init,
          headers: { ...(init?.headers as Record<string, string>), Cookie: cookie, Origin: ORIGEM },
        }),
        env,
        Date.now(),
      )) as typeof fetch;

  it('convite: aceita, recebe o "Meu cadastro", responde e o diário segue aberto', async () => {
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const servidor = await agendaNoServidor('ana-souza', chaveCaixa);
    const ctx = { nonce: '' };
    const env = envDe(
      { 'ana-souza': servidor },
      { BUSCAR_LOGIN: googleFalso(() => ctx.nonce, ESCOPOS_PACIENTE.google, []) },
    );
    const { cookie } = await entrar(env, ctx);
    const cliente = clienteCaixa(buscarDaPagina(env, cookie));
    let cofre = await novoCofre();

    // Aceita o convite (o link que a Ana mandou pelo WhatsApp).
    const { fragmento } = await convidarArea(app, maria, 'ana-souza');
    const convite = lerConviteLink(await lerFragmento(fragmento));
    const aceito = await aceitarConvite(cofre, cliente, convite);
    cofre = aceito.cofre;
    expect(aceito.nome).toBe('Ana Inventada Souza');
    expect(cofre.psicologas.map((p) => p.agenda)).toEqual(['ana-souza']);

    // O app da Ana busca, liga e libera o "Meu cadastro"; na busca seguinte, leva a carta.
    const b1 = await buscar(servidor, 'ana-souza', {});
    const r1 = await receberCaixaDaAgenda(app, b1.respostas);
    expect(r1.resultados.map((x) => x.resultado)).toEqual(['recebido']);
    const b2 = await buscar(servidor, 'ana-souza', {
      enviar: envelopesParaEnviar(app),
      confirmar: r1.tratados,
    });
    marcarEntregues(app, b2.aceitos);

    // A página sincroniza: grava o cofre e só então apaga a carta da caixa.
    const s1 = await sincronizar(cofre, cliente);
    expect(s1).toMatchObject({ mudou: true, novas: 1 });
    expect(servidor.exec("SELECT id FROM caixa WHERE para = 'paciente'")).toHaveLength(1);
    await s1.confirmar();
    expect(servidor.exec("SELECT id FROM caixa WHERE para = 'paciente'")).toHaveLength(0);
    cofre = s1.cofre;
    const item = cofre.psicologas[0]?.itens?.[0];
    expect(item?.pedido.titulo).toBe(TITULO_MEU_CADASTRO);
    expect(item?.valores?.['cad.profissao']).toEqual({ texto: 'Arquiteta' });
    // Já ligada: não manda a chave de novo.
    expect(cofre.psicologas[0]?.ligada).toBe(true);

    // Responde e o item sai da lista.
    const resposta = await selarResposta(item?.pedido.k as string, item?.pedido.id as string, {
      tipo: 'cadastro',
      valores: { 'cad.profissao': { texto: 'Professora' } },
    });
    await cliente.enviar('ana-souza', { envelopes: [{ id: 'resposta-0001', envelope: resposta }] });
    cofre = itemRespondido(cofre, 'ana-souza', item?.pedido.id as string);
    expect(cofre.psicologas[0]?.itens).toBeUndefined();
    const b3 = await buscar(servidor, 'ana-souza', {});
    expect(
      (await receberCaixaDaAgenda(app, b3.respostas)).resultados.map((x) => x.resultado),
    ).toEqual(['recebido']);
  });

  it('pela agenda: manda a chave uma vez; o servidor nunca sabe a lista dele', async () => {
    const { app, chaveCaixa, maria } = await bancoDaAna();
    const servidor = await agendaNoServidor('ana-souza', chaveCaixa);
    const ctx = { nonce: '' };
    const env = envDe(
      { 'ana-souza': servidor },
      { BUSCAR_LOGIN: googleFalso(() => ctx.nonce, ESCOPOS_PACIENTE.google, []) },
    );
    const { cookie } = await entrar(env, ctx, 'ana-souza');
    const cliente = clienteCaixa(buscarDaPagina(env, cookie));
    let cofre = adicionarPsicologa(await novoCofre(), { agenda: 'ana-souza', nome: 'Ana' }).cofre;
    const s1 = await sincronizar(cofre, cliente);
    expect(s1.cofre.psicologas[0]?.nome).toBe('Ana Inventada Souza');
    await s1.confirmar();
    cofre = s1.cofre;
    const s2 = await sincronizar(cofre, cliente);
    await s2.confirmar();
    // Só uma chave na caixa (a segunda visita, no mesmo dia, não manda de novo).
    expect(servidor.exec("SELECT id FROM caixa WHERE para = 'psicologa'")).toHaveLength(1);
    const codigo = await codigoDaConta(
      SEGREDO,
      'ana-souza',
      'google',
      'https://accounts.google.com',
      SUB,
    );
    ligarConta(app, maria, codigo);
    const b = await buscar(servidor, 'ana-souza', {});
    expect((await receberCaixaDaAgenda(app, b.respostas)).ligados).toBe(1);
  });
});
