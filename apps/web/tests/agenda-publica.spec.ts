// Agenda pública (ADR 0028, fases 3 e 4): criar o link, publicar a máscara, links por canal, ligar
// e desligar, a página que o visitante abre (outro navegador, outro fuso), e a prova de privacidade: cada pedido que sai do app para o servidor da agenda é lido
// aqui, e nele só pode haver o perfil profissional, as escolhas da página e a grade de horários
// (data, minuto, livre/indisponível). O servidor da agenda roda de verdade (servidor/agenda), com o
// SQLite do Node no lugar do Durable Object. Só dados inventados.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import {
  diaPorExtensoPedido as diaFalado,
  horaFalada,
} from '../../../packages/core/src/fichaPedido';
import { type Banco, executar, preparar } from '../../../servidor/agenda/agendas';
import { esquecerMemoria, pagina, rotear } from '../../../servidor/agenda/worker';
import { nav, usarExemplo } from './apoio';

const AGENDA = 'https://psixia-agenda.brunofelixf.workers.dev';
/** Os arquivos estáticos da página pública (no Cloudflare, servidos sem o Worker). */
const PUBLICO = fileURLToPath(new URL('../../../servidor/agenda/publico', import.meta.url));
const TIPOS: Record<string, string> = {
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
};

type Pedido = { metodo: string; caminho: string; corpo: string };

/** O servidor da agenda de verdade, num banco em memória por apelido. */
function servidorDaAgenda(page: Page) {
  const bancos = new Map<string, { b: Banco; db: DatabaseSync }>();
  const pedidos: Pedido[] = [];
  const env = {
    APP_ORIGENS: 'http://localhost:4177,http://localhost:4178,http://localhost:4179',
    AGENDAS: {
      idFromName: (n: string) => n,
      get: (n: unknown) => ({
        fetch: async (r: Request) => {
          let x = bancos.get(String(n));
          if (!x) {
            const db = new DatabaseSync(':memory:');
            const b: Banco = {
              exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[],
            };
            preparar(b);
            x = { b, db };
            bancos.set(String(n), x);
          }
          const { acao, ...d } = (await r.json()) as { acao: string } & Record<string, unknown>;
          try {
            return Response.json(await executar(x.b, acao, d, Date.now()));
          } catch (e) {
            const err = e as { codigo?: string; message: string; status?: number };
            return Response.json(
              { erro: err.codigo ?? 'falha', mensagem: err.message },
              { status: err.status ?? 500 },
            );
          }
        },
      }),
    },
  };
  return {
    pedidos,
    bancos,
    async ligar(contexto: BrowserContext = page.context()) {
      await contexto.route(`${AGENDA}/**`, async (route) => {
        const req = route.request();
        const corpo = req.postData() ?? '';
        const url = new URL(req.url());
        const arquivo = join(PUBLICO, url.pathname);
        if (url.pathname !== '/' && arquivo.startsWith(PUBLICO) && existsSync(arquivo)) {
          await route.fulfill({
            body: readFileSync(arquivo),
            contentType: TIPOS[arquivo.split('.').pop() ?? ''] ?? 'application/octet-stream',
          });
          return;
        }
        if (!url.pathname.startsWith('/api/')) {
          const r = await pagina(new Request(req.url(), { headers: req.headers() }), env as never);
          await route.fulfill({
            status: r.status,
            headers: Object.fromEntries(r.headers),
            body: await r.text(),
          });
          return;
        }
        if (req.method() !== 'OPTIONS')
          pedidos.push({ metodo: req.method(), caminho: url.pathname, corpo });
        const resp = await rotear(
          new Request(req.url(), {
            method: req.method(),
            headers: req.headers(),
            ...(corpo && req.method() !== 'GET' ? { body: corpo } : {}),
          }),
          env as never,
        );
        await route.fulfill({
          status: resp.status,
          headers: Object.fromEntries(resp.headers),
          body: resp.status === 204 ? '' : await resp.text(),
        });
      });
    },
  };
}

/** Toda string do pedido, para conferir que nenhuma é de paciente ou de compromisso. */
function textos(x: unknown, saida: string[] = []): string[] {
  if (typeof x === 'string') saida.push(x);
  else if (Array.isArray(x)) for (const y of x) textos(y, saida);
  else if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      saida.push(k);
      textos(v, saida);
    }
  return saida;
}

const PERMITIDOS = new Set([
  // chaves
  'perfil',
  'nome',
  'titulo',
  'crp',
  'apresentacao',
  'cor',
  'modo',
  'regras',
  'antecedenciaHoras',
  'diasAFrente',
  'pedidosPorSemana',
  'guardaMeses',
  'apagar',
  'pedidos',
  'whatsapp',
  'modelo',
  'links',
  'id',
  'ativo',
  'mascara',
  'v',
  'duracao',
  'dias',
  'data',
  'h',
  'chaveAssinatura',
  'chaveCaixa',
  // valores
  'Joana Inventada Araújo',
  'Psicóloga',
  '06/123456',
  'livres_e_bloqueios',
  'so_livres',
  'principal',
  'L',
  'I',
]);

async function dadosProfissionais(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
}

test('cria o link, publica só a grade e controla links por canal', async ({ page }) => {
  test.setTimeout(180_000);
  const srv = servidorDaAgenda(page);
  await srv.ligar();
  await usarExemplo(page);
  await dadosProfissionais(page);
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();

  // Sem horário de atendimento, não dá para criar.
  const secao = page.getByRole('region', { name: 'Agenda pública' });
  await expect(secao.getByText(/Cadastre o horário de atendimento acima/)).toBeVisible();
  await expect(secao.getByRole('button', { name: 'Criar meu link' })).toBeDisabled();
  await page
    .getByRole('form', { name: 'Horário de atendimento' })
    .getByRole('button', { name: 'Salvar horário' })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Salvo.' })).toBeVisible();

  // O apelido sugerido vem do nome; um reservado é recusado pelo servidor.
  const endereco = secao.getByLabel('Endereço da sua agenda');
  await expect(endereco).toHaveValue('joana-inventada-araujo');
  await endereco.fill('psicologa');
  await secao.getByRole('button', { name: 'Criar meu link' }).click();
  await expect(secao.getByText('Este endereço não pode ser usado. Escolha outro.')).toBeVisible();
  await endereco.fill('joana-inventada');
  await secao.getByRole('button', { name: 'Criar meu link' }).click();

  const links = secao.getByRole('list', { name: 'Links da agenda' });
  await expect(links.getByRole('listitem', { name: 'Link principal' })).toContainText(
    `${AGENDA}/joana-inventada`,
  );
  await expect.poll(() => srv.pedidos.filter((p) => p.metodo === 'PUT').length).toBe(1);

  // A página pública (o que o visitante recebe) mostra a grade e nunca o WhatsApp nem o modelo.
  const ver = await rotearVer(srv, 'joana-inventada');
  expect(ver.perfil).toEqual({
    nome: 'Joana Inventada Araújo',
    titulo: 'Psicóloga',
    crp: '06/123456',
    apresentacao: null,
    cor: null,
  });
  expect(ver.whatsapp).toBeUndefined();
  expect(ver.modelo).toBeUndefined();

  // Um link para o Instagram; desligado, a página dele some, e o principal continua.
  await secao.getByLabel('Novo link para a mesma agenda').fill('Instagram');
  await secao.getByRole('button', { name: 'Gerar link' }).click();
  const insta = links.getByRole('listitem', { name: 'Instagram' });
  await expect(insta).toContainText(`${AGENDA}/joana-inventada/`);
  const idInsta = ((await insta.textContent()) ?? '').match(/joana-inventada\/([a-z0-9]{8})/)?.[1];
  expect(idInsta).toBeTruthy();
  await expect
    .poll(async () => (await rotearVer(srv, 'joana-inventada', idInsta)).desligado)
    .toBeUndefined();
  await insta.getByRole('button', { name: 'Desligar' }).click();
  await expect(insta).toContainText('Desligado');
  await expect
    .poll(async () => (await rotearVer(srv, 'joana-inventada', idInsta)).desligado)
    .toBe(true);
  expect((await rotearVer(srv, 'joana-inventada')).desligado).toBeUndefined();

  // O WhatsApp fica no servidor só para depois da ficha; o modelo só aceita as variáveis.
  const prefs = secao.getByRole('form', { name: 'Como a agenda aparece' });
  await prefs.getByLabel('WhatsApp para agendamento').fill('(11) 98888-7777');
  await prefs.getByLabel('Mensagem pronta do WhatsApp').fill('Olá, sou {nome}. CPF {cpf}');
  await prefs.getByRole('button', { name: 'Salvar' }).click();
  await expect(prefs.getByText(/Só dá para usar \{nome\}, \{dia\}, \{hora\}/)).toBeVisible();
  await prefs
    .getByLabel('Mensagem pronta do WhatsApp')
    .fill('Olá, sou {nome}. Quero {dia} {hora}.');
  await prefs.getByRole('button', { name: 'Salvar' }).click();
  await expect(prefs.getByRole('status')).toHaveText('Salvo.');

  // Prova de privacidade: em todos os pedidos, nenhuma string que não seja do perfil, das escolhas
  // da página ou da grade. Nada de paciente, sessão, título de compromisso, local ou link de vídeo.
  await secao.getByRole('button', { name: 'Publicar agora' }).click();
  await expect(secao.getByRole('status').first()).toContainText(/Publicada|Nada mudou/);
  const corpos = srv.pedidos.filter((p) => p.corpo).map((p) => JSON.parse(p.corpo) as unknown);
  expect(corpos.length).toBeGreaterThanOrEqual(3);
  let livres = 0;
  for (const c of corpos)
    for (const t of textos(c)) {
      if (t === 'L') livres++;
      const ok =
        PERMITIDOS.has(t) ||
        /^\d{4}-\d{2}-\d{2}$/.test(t) || // data da grade
        /^[a-z0-9]{8}$/.test(t) || // id do link
        /^5511988887777$/.test(t) || // WhatsApp
        t.startsWith('Olá, sou {nome}') ||
        t.startsWith('Olá! Sou {nome}') ||
        /^#[0-9a-fA-F]{6}$/.test(t) || // cor do consultório
        /^[A-Za-z0-9+/_-]{40,}={0,2}$/.test(t); // chaves públicas
      expect(ok, `texto inesperado indo para o servidor: ${t}`).toBe(true);
    }
  expect(livres).toBeGreaterThan(0);

  // O que ficou guardado no servidor também: nenhuma coluna com algo além disso.
  const guardado = JSON.stringify(
    srv.bancos.get('joana-inventada')?.db.prepare('SELECT * FROM agenda').all(),
  );
  expect(guardado).not.toMatch(/sess|paciente|consulta|meet|zoom|rua|avenida/i);

  // O visitante: outro navegador, em Lisboa. Vê o perfil, a grade e o aviso do fuso; toca num
  // horário livre e vê o aviso do pedido. Nenhum pedido sai para fora deste endereço, nenhum erro
  // de CSP, e o WhatsApp não está na página.
  esquecerMemoria();
  const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = test.info().project.use;
  const visitante = await page
    .context()
    .browser()
    ?.newContext({
      timezoneId: 'Europe/Lisbon',
      locale: 'pt-BR',
      ...(viewport ? { viewport } : {}),
      ...(isMobile !== undefined ? { isMobile } : {}),
      ...(hasTouch !== undefined ? { hasTouch } : {}),
      ...(userAgent ? { userAgent } : {}),
      ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    });
  if (!visitante) throw new Error('sem navegador');
  await srv.ligar(visitante);
  const v = await visitante.newPage();
  const fora: string[] = [];
  const erros: string[] = [];
  v.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(AGENDA) && !u.startsWith('data:') && !u.startsWith('https://wa.me/'))
      fora.push(u);
  });
  v.on('console', (m) => {
    if (m.type() === 'error') erros.push(m.text());
  });
  await v.goto(`${AGENDA}/joana-inventada`);
  await expect(v).toHaveTitle('Joana Inventada Araújo · Psicóloga · CRP 06/123456');
  await expect(v.getByRole('heading', { level: 1 })).toHaveText('Joana Inventada Araújo');
  await expect(v.locator('#fuso')).toContainText(/Horários de Brasília \(agora são \d\d:\d\d lá/);
  const navegar = v.getByRole('navigation', { name: 'Semanas' });
  if (await navegar.isVisible()) {
    const antes = await v.locator('#qual').textContent();
    await navegar.getByRole('button', { name: /Próxima/ }).click();
    await expect(v.locator('#qual')).not.toHaveText(antes ?? '');
    await navegar.getByRole('button', { name: /Anterior/ }).click();
    await expect(v.locator('#qual')).toHaveText(antes ?? '');
  }
  expect(await v.content()).not.toContain('988887777');
  // Rodapé de emergência e o aviso de privacidade da agenda (arquivo estático, sem script).
  await expect(v.getByText('Esta página não é um serviço de emergência.')).toBeVisible();
  const aviso = await v.context().newPage();
  await aviso.goto(
    `${AGENDA}${await v.getByRole('link', { name: 'Aviso de privacidade' }).getAttribute('href')}`,
  );
  await expect(aviso.getByRole('heading', { level: 1 })).toHaveText(
    'Aviso de privacidade da agenda',
  );
  await expect(aviso.getByText(/no máximo 30 dias/)).toBeVisible();
  await aviso.close();

  // Toca num horário livre: a ficha (com a libsodium) só carrega agora.
  const livre = v.locator('.semana.atual .h.livre').first();
  await expect(livre).toBeVisible();
  const quando = ((await livre.getAttribute('aria-label')) ?? '').replace(/, livre$/, '');
  const [data, min] = [await livre.getAttribute('data-data'), await livre.getAttribute('data-min')];
  await livre.click();
  const pedido = v.getByRole('dialog', { name: 'Pedir este horário' });
  await expect(pedido).toBeVisible();
  await expect(pedido).toContainText(`${quando}. Você vai pedir este horário pelo WhatsApp`);
  // Tudo errado de uma vez: os erros aparecem juntos, no campo.
  await pedido.getByLabel('Nome completo', { exact: true }).fill('Maria');
  await pedido.getByLabel('CPF').fill('111.111.111-11');
  await pedido.getByRole('button', { name: 'Pedir pelo WhatsApp' }).click();
  await expect(pedido.getByText('Digite nome e sobrenome, só com letras (até 120).')).toBeVisible();
  await expect(pedido.getByText('Este CPF não existe. Confira os números.')).toBeVisible();
  await expect(pedido.getByText('Digite o e-mail.')).toBeVisible();
  await expect(pedido.getByText('Digite o celular com DDD.')).toBeVisible();
  await expect(pedido.getByText('Para pedir o horário, marque a autorização.')).toBeVisible();
  // Menor de 18: os dados são do responsável, mais nome e nascimento do menor.
  await pedido.getByLabel('Para menor de 18 anos').check();
  await expect(pedido.getByRole('group', { name: 'Dados do responsável' })).toBeVisible();
  await pedido.getByLabel('Nome completo do responsável').fill('Maria Inventada Silva');
  await pedido.getByLabel('CPF').fill('52998224725');
  await expect(pedido.getByLabel('CPF')).toHaveValue('529.982.247-25');
  await pedido.getByLabel('E-mail').fill('maria@example.com');
  await pedido.getByLabel('Celular (WhatsApp)').fill('11977776666');
  await expect(pedido.getByLabel('Celular (WhatsApp)')).toHaveValue('(11) 97777-6666');
  await pedido.getByLabel('Nome completo do menor').fill('João Inventado Silva');
  await pedido.getByLabel('Nascimento do menor').fill('2015-03-02');
  await pedido
    .getByRole('checkbox', {
      name: /Autorizo que Joana Inventada Araújo, psicóloga \(CRP 06\/123456\).*apagados em até 6 meses/,
    })
    .check();
  await visitante.route('https://wa.me/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp (de mentira)</title>' }),
  );
  const antesDoPedido = srv.pedidos.length;
  await pedido.getByRole('button', { name: 'Pedir pelo WhatsApp' }).click();
  await expect(v.getByRole('heading', { name: 'Falta só mandar a mensagem' })).toBeVisible();
  const mensagem = `Olá, sou Maria. Quero ${diaFalado(data ?? '')} ${horaFalada(Number(min))}.`;
  await expect(v.locator('blockquote')).toHaveText(mensagem);
  const abrir = v.getByRole('link', { name: 'Abrir o WhatsApp' });
  await expect(abrir).toHaveAttribute(
    'href',
    `https://wa.me/5511988887777?text=${encodeURIComponent(mensagem)}`,
  );
  // O que foi ao servidor: só o pacote selado e o id; nada legível da ficha.
  const enviado = srv.pedidos.slice(antesDoPedido).find((p) => p.caminho.endsWith('/pedido'));
  expect(enviado).toBeTruthy();
  const corpoPedido = JSON.parse(enviado?.corpo ?? '{}') as Record<string, unknown>;
  expect(Object.keys(corpoPedido).sort()).toEqual(['envio', 'isca', 'link', 'pacote']);
  expect(enviado?.corpo).not.toMatch(/Maria|Jo[aã]o|52998224725|529\.982|example|97777|2015-03/);
  const guardadoNoServidor = JSON.stringify(
    srv.bancos.get('joana-inventada')?.db.prepare('SELECT * FROM pedidos').all(),
  );
  expect(guardadoNoServidor).not.toMatch(/Maria|Jo[aã]o|52998224725|example|97777/);
  // E segue sozinho para o WhatsApp.
  await expect(v).toHaveTitle('WhatsApp (de mentira)');
  expect(erros).toEqual([]);

  // O link do Instagram está desligado: a página dele diz "Agenda fechada" (com 404).
  await v.goto(`${AGENDA}/joana-inventada/${idInsta}`);
  await expect(v.getByRole('heading', { name: 'Agenda fechada' })).toBeVisible();
  expect(fora).toEqual([]);
  await visitante.close();

  // A psicóloga: Agenda › Pedidos de horário › Buscar agora. O pedido do menor chega aberto só aqui
  // (o servidor guardava selado), e "Cadastrar e agendar" cadastra o menor e agenda no horário pedido.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('link', { name: /Pedidos de horário/ }).click();
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  // A busca automática do app pode ter chegado antes; o que importa é o cartão aparecer.
  await expect(page.getByRole('status').filter({ hasText: /pedido novo/ })).toBeVisible();
  const novos = page.getByRole('region', { name: 'Pedidos em aberto' });
  const cartao = novos.getByRole('listitem', { name: 'João Inventado Silva' });
  await expect(cartao).toContainText('Maria Inventada Silva');
  await expect(cartao).toContainText('529.982.247-25');
  await expect(cartao).toContainText(`Pediu ${quandoNoApp(data ?? '', Number(min))}`);
  await cartao.getByRole('button', { name: 'Cadastrar e agendar' }).click();
  const agendar = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await expect(agendar).toContainText('João Inventado Silva');
  await agendar.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(agendar).toContainText('o horário está reservado');
  await agendar.getByRole('button', { name: 'Pronto' }).click();
  await expect(novos).toContainText('Nenhum pedido esperando resposta.');
  // Na busca seguinte, o servidor apaga o pacote que o app já guardou.
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  await expect
    .poll(() => srv.bancos.get('joana-inventada')?.db.prepare('SELECT * FROM pedidos').all().length)
    .toBe(0);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();

  // Apagar tira do servidor e deixa o endereço livre.
  page.once('dialog', (d) => void d.accept());
  await secao.getByRole('button', { name: 'Apagar agenda pública' }).click();
  await expect(secao.getByRole('button', { name: 'Criar meu link' })).toBeVisible();
  expect((await rotearVer(srv, 'joana-inventada')).desligado).toBe(true);
});

/** O que o visitante recebe (`desligado` quando a agenda ou o link estão fora do ar). */
async function rotearVer(
  srv: ReturnType<typeof servidorDaAgenda>,
  apelido: string,
  link?: string,
): Promise<Record<string, unknown>> {
  const b = srv.bancos.get(apelido)?.b;
  if (!b) return { desligado: true };
  return (await executar(b, 'ver', link ? { link } : {}, Date.now())) as Record<string, unknown>;
}

/** "terça-feira, 24/11 às 09:00", como a tela de pedidos escreve. */
function quandoNoApp(data: string, min: number) {
  const dias = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
  ];
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const h = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  return `${dias[new Date(a, m - 1, d).getDay()]}, ${data.slice(8, 10)}/${data.slice(5, 7)} às ${h}`;
}
