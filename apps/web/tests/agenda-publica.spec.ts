// Agenda pública (ADR 0028, fase 3): criar o link, publicar a máscara, links por canal, ligar e
// desligar, e a prova de privacidade: cada pedido que sai do app para o servidor da agenda é lido
// aqui, e nele só pode haver o perfil profissional, as escolhas da página e a grade de horários
// (data, minuto, livre/indisponível). O servidor da agenda roda de verdade (servidor/agenda), com o
// SQLite do Node no lugar do Durable Object. Só dados inventados.
import { DatabaseSync } from 'node:sqlite';
import { expect, type Page, test } from '@playwright/test';
import { type Banco, executar, preparar } from '../../../servidor/agenda/agendas';
import { rotear } from '../../../servidor/agenda/worker';
import { nav, usarExemplo } from './apoio';

const AGENDA = 'https://psixia-agenda.brunofelixf.workers.dev';

type Pedido = { metodo: string; caminho: string; corpo: string };

/** O servidor da agenda de verdade, num banco em memória por apelido. */
function servidorDaAgenda(page: Page) {
  const bancos = new Map<string, { b: Banco; db: DatabaseSync }>();
  const pedidos: Pedido[] = [];
  const env = {
    APP_ORIGENS: 'http://localhost:4177,http://localhost:4178',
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
    async ligar() {
      await page.context().route(`${AGENDA}/**`, async (route) => {
        const req = route.request();
        const corpo = req.postData() ?? '';
        const url = new URL(req.url());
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
  test.setTimeout(120_000);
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
