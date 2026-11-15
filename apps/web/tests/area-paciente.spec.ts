// Área do paciente (ADR 0029), de ponta a ponta no navegador do paciente: o convite que a
// psicóloga mandou, o login com o Google (de mentira), o cofre e o PDF no Drive (de mentira), o
// "Meu cadastro" que chega pela caixa da agenda e a resposta que volta para ela. O lado da
// psicóloga roda no Node com o mesmo banco do app (o cartão na ficha vem na fase seguinte); o
// servidor da agenda e a página do paciente rodam de verdade. Só dados inventados.

import { type BrowserContext, expect, test } from '@playwright/test';
import { aplicarMigracoes, type Banco } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { googleFalso as driveFalso } from '../../../packages/area-paciente/tests/driveFalso';
import { esquecerChaves } from '../../../servidor/agenda/login';
import { esquecerMemoria, rotear } from '../../../servidor/agenda/worker';
import { assinarPedidoAgenda, prepararAgendaPublica } from '../src/banco/agendaPublica';
import {
  convidarArea,
  envelopesParaEnviar,
  marcarEntregues,
  receberCaixaDaAgenda,
} from '../src/banco/areaPaciente';
import { criarPaciente } from '../src/banco/pacientes';
import { AGENDA, redirecionar, servidorDaAgenda } from './servidorAgenda';

const GOOGLE_ID = 'app-de-teste.apps.googleusercontent.com';
const ACESSO = 'acesso-do-drive-de-mentira';
const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const json64 = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

/** O Google de mentira: a tela de login, as chaves e a troca do código (com o acesso ao Drive). */
async function googleFalso() {
  const chave = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', chave.publicKey);
  let nonce = '';
  let escopos = '';
  const buscar = (async (url: string | URL | Request) => {
    const u = String(url);
    if (u.includes('certs')) return Response.json({ keys: [{ ...jwk, kid: 'k1' }] });
    const seg = Math.floor(Date.now() / 1000);
    const cab = json64({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
    const corpo = json64({
      iss: 'https://accounts.google.com',
      aud: GOOGLE_ID,
      sub: '109876543210',
      email: 'maria.inventada@example.com',
      name: 'Maria Inventada Silva',
      nonce,
      iat: seg,
      exp: seg + 3600,
    });
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      chave.privateKey,
      new TextEncoder().encode(`${cab}.${corpo}`),
    );
    return Response.json({
      id_token: `${cab}.${corpo}.${b64url(new Uint8Array(sig))}`,
      access_token: ACESSO,
      expires_in: 3599,
      scope: escopos,
    });
  }) as typeof fetch;
  return {
    buscar,
    async ligar(contexto: BrowserContext) {
      await contexto.route('https://accounts.google.com/**', async (route) => {
        const u = new URL(route.request().url());
        nonce = u.searchParams.get('nonce') ?? '';
        escopos = u.searchParams.get('scope') ?? '';
        const volta = new URL(u.searchParams.get('redirect_uri') ?? '');
        volta.searchParams.set('code', 'codigo-de-mentira');
        volta.searchParams.set('state', u.searchParams.get('state') ?? '');
        await route.fulfill(redirecionar(volta.toString()));
      });
    },
  };
}

/** O Drive de mentira atrás de https://www.googleapis.com, com o CORS do Google. */
async function ligarDrive(contexto: BrowserContext) {
  const drive = driveFalso(ACESSO);
  const cors = {
    'access-control-allow-origin': AGENDA,
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'GET, POST, PATCH',
  };
  await contexto.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const headers = await req.allHeaders();
    const corpo = req.postDataBuffer();
    const tipo = headers['content-type'] ?? '';
    const r = await drive.buscar(req.url(), {
      method: req.method(),
      headers,
      ...(corpo
        ? {
            body: tipo.startsWith('multipart')
              ? new Blob([new Uint8Array(corpo)])
              : corpo.toString('utf8'),
          }
        : {}),
    });
    await route.fulfill({
      status: r.status,
      headers: { ...cors, 'content-type': r.headers.get('content-type') ?? 'application/json' },
      body: Buffer.from(await r.arrayBuffer()),
    });
  });
  return drive;
}

/** A busca assinada do app da psicóloga ("publicar e buscar"), com o banco dela aqui no Node. */
async function buscarComoApp(
  env: Record<string, unknown>,
  app: Banco,
  caixa: Record<string, unknown>,
) {
  const corpo = JSON.stringify({ caixa });
  const ts = Date.now();
  const { apelido, assinatura } = await assinarPedidoAgenda(app, 'buscar', corpo, ts);
  const r = await rotear(
    new Request(`${AGENDA}/api/agendas/${apelido}/buscar`, {
      method: 'POST',
      headers: { 'X-Psixia-Ts': String(ts), 'X-Psixia-Assinatura': assinatura },
      body: corpo,
    }),
    env as never,
  );
  expect(r.status).toBe(200);
  return (
    (await r.json()) as {
      caixa: {
        aceitos: string[];
        respostas: { id: string; codigo: string; envelope: string }[];
      };
    }
  ).caixa;
}

async function criarAgendaComoApp(env: Record<string, unknown>, app: Banco, c: unknown) {
  for (const [acao, metodo, corpo] of [
    ['criar', 'POST', c],
    [
      'publicar',
      'PUT',
      {
        perfil: {
          nome: 'Joana Inventada Araújo',
          titulo: 'Psicóloga',
          crp: '06/123456',
          apresentacao: null,
          cor: null,
        },
        modo: 'livres_e_bloqueios',
        regras: { antecedenciaHoras: 12, diasAFrente: 30 },
        whatsapp: null,
        modelo: 'Olá! Sou {nome}. Gostaria de reservar o horário de {dia}, às {hora}.',
        links: [{ id: 'principal', ativo: true }],
        mascara: { v: 1, duracao: 50, dias: [] },
      },
    ],
  ] as const) {
    const texto = JSON.stringify(corpo);
    const ts = Date.now();
    const { apelido, assinatura } = await assinarPedidoAgenda(app, acao, texto, ts);
    const r = await rotear(
      new Request(`${AGENDA}/api/agendas/${apelido}`, {
        method: metodo,
        headers: { 'X-Psixia-Ts': String(ts), 'X-Psixia-Assinatura': assinatura },
        body: texto,
      }),
      env as never,
    );
    expect(r.status, `${acao}: ${await r.clone().text()}`).toBe(200);
    await new Promise((ok) => setTimeout(ok, 5));
  }
}

test('convite, login com o Drive, "Meu cadastro" pela caixa e PDF no Drive dele', async ({
  page,
}) => {
  test.setTimeout(180_000);
  esquecerChaves();
  esquecerMemoria();
  const google = await googleFalso();
  const srv = servidorDaAgenda(page, {
    SERVIDOR_SEGREDO: 'segredo-do-servidor-de-teste-com-32-letras-ou-mais',
    LOGIN_GOOGLE_ID: GOOGLE_ID,
    LOGIN_GOOGLE_SEGREDO: 'segredo-do-app-de-teste',
    BUSCAR_LOGIN: google.buscar,
  });

  // A psicóloga (no Node, com o banco do app): agenda criada e convite para a Maria.
  const app = abrirBancoNode();
  aplicarMigracoes(app);
  const config = await prepararAgendaPublica(app, 'joana-inventada', 'Psicóloga');
  await criarAgendaComoApp(srv.env, app, {
    chaveAssinatura: config.chaveAssinatura,
    chaveCaixa: config.chaveCaixa,
  });
  const maria = criarPaciente(app, {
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
  });
  const { fragmento } = await convidarArea(app, maria, 'joana-inventada');

  // O paciente, no navegador dele.
  const contexto = page.context();
  await srv.ligar(contexto);
  await google.ligar(contexto);
  const drive = await ligarDrive(contexto);
  const erros: string[] = [];
  const fora: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') erros.push(m.text());
  });
  page.on('request', (r) => {
    const u = r.url();
    if (
      !u.startsWith(AGENDA) &&
      !u.startsWith('https://accounts.google.com/') &&
      !u.startsWith('https://www.googleapis.com/') &&
      !u.startsWith('data:') &&
      !u.startsWith('blob:')
    )
      fora.push(u);
  });

  await page.goto(`${AGENDA}/paciente#${fragmento}`);
  await expect(page.getByRole('heading', { name: 'Você recebeu um convite' })).toBeVisible();
  // O convite sai do endereço (não fica no histórico).
  await expect(page).toHaveURL(`${AGENDA}/paciente`);
  await page.getByRole('link', { name: 'Entrar com Google' }).click();
  await expect(page.getByText('Pronto! Você entrou na área de Joana Inventada Araújo')).toBeVisible(
    {
      timeout: 30_000,
    },
  );
  await expect(page).toHaveURL(`${AGENDA}/paciente`);
  await expect(page.getByRole('heading', { name: 'Joana Inventada Araújo' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Quase lá' })).toBeVisible();
  // O cofre (a chave e a lista) foi para a pasta escondida do Drive dele.
  expect(
    drive.arquivos.filter((a) => a.parents.includes('appDataFolder')).map((a) => a.name),
  ).toEqual(['psixia-paciente.json']);

  // O app da psicóloga busca: liga a área e libera o "Meu cadastro"; na busca seguinte, leva.
  const b1 = await buscarComoApp(srv.env, app, {});
  const r1 = await receberCaixaDaAgenda(app, b1.respostas);
  expect(r1.resultados.map((x) => x.resultado)).toEqual(['recebido']);
  const b2 = await buscarComoApp(srv.env, app, {
    enviar: envelopesParaEnviar(app),
    confirmar: r1.tratados,
  });
  marcarEntregues(app, b2.aceitos);

  // O paciente atualiza e responde.
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await page.getByRole('button', { name: /Meu cadastro/ }).click();
  const profissao = page.getByLabel('Profissão');
  await expect(profissao).toHaveValue('Arquiteta');
  await profissao.fill('Professora');
  await page.getByRole('button', { name: 'Enviar respostas' }).click();
  await expect(page.getByText('“Meu cadastro” foi para Joana Inventada Araújo')).toBeVisible();
  await expect(page.getByText('Uma cópia em PDF ficou no seu Google Drive')).toBeVisible();
  await expect(page.getByRole('button', { name: /Meu cadastro/ })).toHaveCount(0);

  // O PDF está na pasta visível Psixia/<psicóloga>.
  const pastas = drive.arquivos.filter((a) => a.mimeType === 'application/vnd.google-apps.folder');
  expect(pastas.map((a) => a.name).sort()).toEqual(['Joana Inventada Araújo', 'Psixia']);
  const pdf = drive.arquivos.find((a) => a.mimeType === 'application/pdf');
  expect(new TextDecoder().decode(pdf?.corpo.slice(0, 5))).toBe('%PDF-');

  // Meus documentos lista o PDF.
  await page.getByRole('button', { name: 'Meus documentos' }).click();
  await expect(page.getByRole('button', { name: /Meu cadastro.*\.pdf/ })).toBeVisible();

  // A resposta chega ao app como as do link (rascunho para ela aceitar).
  const b3 = await buscarComoApp(srv.env, app, {});
  const r3 = await receberCaixaDaAgenda(app, b3.respostas);
  expect(r3.resultados.map((x) => `${x.titulo}: ${x.resultado}`)).toEqual([
    'Meu cadastro: recebido',
  ]);

  // O servidor da agenda nunca viu nome, profissão ou e-mail.
  const servidor = JSON.stringify(srv.bancos.get('joana-inventada')?.b.exec('SELECT * FROM caixa'));
  for (const x of ['Maria', 'Professora', 'Arquiteta', 'maria.inventada'])
    expect(servidor).not.toContain(x);
  expect(fora).toEqual([]);
  expect(erros).toEqual([]);
});
