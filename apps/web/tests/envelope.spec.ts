// Envelope cifrado (ADR 0026), com duas páginas: a psicóloga cria o pedido na ficha, o paciente
// responde no navegador DELE (outro contexto, sem nada do app) e a resposta volta pelo link.
// Confere também que nada em texto claro vai ao servidor nem fica no localStorage da psicóloga.
import { type Browser, expect, type Page, type TestInfo, test } from '@playwright/test';
import { nav, tocarEntrarComGoogle, usarExemplo } from './apoio';

const PRINTS = process.env.PRINTS_ENVELOPE;

async function print(page: Page, nome: string, info: TestInfo) {
  if (!PRINTS) return;
  const aparelho = info.project.name.startsWith('celular') ? 'celular' : 'pc';
  await page.screenshot({ path: `${PRINTS}/${nome}-${aparelho}.png`, fullPage: true });
}

async function abrirDeCasa(page: Page) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
  await page.getByRole('tab', { name: 'De casa' }).click();
}

/** Cria o pedido do tipo e devolve o link que vai na mensagem. */
async function criarPedido(page: Page, tipo: RegExp, escolher?: () => Promise<void>) {
  await page.getByRole('button', { name: tipo }).click();
  if (escolher) await escolher();
  await page.getByRole('button', { name: 'Criar o link' }).click();
  const mensagem = await page.getByTestId('mensagem-pedido').inputValue();
  const link = mensagem.match(/https?:\/\/\S+\/responder\/#\S+/)?.[0];
  expect(link).toBeTruthy();
  return { mensagem, link: link as string };
}

/** O navegador do paciente: outro contexto, com o celular, sem nada da psicóloga. */
async function paginaDoPaciente(browser: Browser, info: TestInfo) {
  const {
    baseURL,
    locale,
    timezoneId,
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
  } = info.project.use;
  const contexto = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    ...(locale ? { locale } : {}),
    ...(timezoneId ? { timezoneId } : {}),
    ...(viewport ? { viewport } : {}),
    ...(userAgent ? { userAgent } : {}),
    ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    ...(isMobile ? { isMobile } : {}),
    ...(hasTouch ? { hasTouch } : {}),
  });
  const page = await contexto.newPage();
  const pedidos: string[] = [];
  page.on('request', (r) => pedidos.push(r.url()));
  return { page, pedidos, fechar: () => contexto.close() };
}

async function respostaDoPaciente(page: Page) {
  await expect(page.getByRole('heading', { name: 'Respostas prontas' })).toBeVisible();
  return page.getByRole('textbox', { name: 'Texto da resposta protegida' }).inputValue();
}

test('tarefa: o paciente responde em outra página, volta pelo link e entra uma vez só', async ({
  page,
  browser,
}, info) => {
  await usarExemplo(page);
  await abrirDeCasa(page);
  await print(page, '1-de-casa', info);
  const { link, mensagem } = await criarPedido(page, /Tarefa entre sessões/, async () => {
    await page.getByLabel('Tarefa').selectOption({ label: 'Registro de pensamentos' });
  });
  // O link leva o primeiro nome e as perguntas, mais nada do paciente.
  expect(mensagem).toContain('Olá, Juliana!');
  expect(link).not.toContain('Castro');
  await print(page, '2-mandar-pedido', info);

  const paciente = await paginaDoPaciente(browser, info);
  await paciente.page.goto(link);
  await expect(
    paciente.page.getByRole('heading', { name: 'Registro de pensamentos' }),
  ).toBeVisible();
  await expect(paciente.page.getByText('Olá, Juliana!')).toBeVisible();
  // A mensagem e a página do paciente dizem o mesmo último dia (a mensagem dizia um dia a mais).
  const ate = /O link vale até (\d{2}\/\d{2}\/\d{4})\./.exec(mensagem)?.[1];
  await expect(paciente.page.getByText(`Vale até ${ate}.`)).toBeVisible();
  await paciente.page
    .getByLabel('O que estava acontecendo?')
    .fill('Fila inventada no mercado, muito cheia');
  await paciente.page.getByLabel('O que você sentiu?').fill('Impaciência');
  await print(paciente.page, '3-paciente-respondendo', info);
  await paciente.page.getByRole('button', { name: 'Enviar respostas' }).click();
  const volta = await respostaDoPaciente(paciente.page);
  await print(paciente.page, '4-paciente-pronto', info);
  expect(volta).toMatch(/#\/receber\/PSIXIA-R1\./);
  expect(volta).not.toContain('mercado');
  // Nada foi para fora do site, e nenhum pedido ao servidor levou o pedido ou a resposta.
  for (const u of paciente.pedidos) {
    expect(new URL(u).origin).toBe(new URL(info.project.use.baseURL ?? '').origin);
    expect(u).not.toContain('#');
    expect(u).not.toContain('PSIXIA-R1');
  }
  await paciente.fechar();

  // A psicóloga abre o link de volta: a resposta entra sozinha.
  await page.goto(volta);
  await expect(page.getByText('Tarefa recebida')).toBeVisible();
  await expect(page).toHaveURL(/#\/receber$/);
  await print(page, '5-recebido', info);
  // A mesma resposta de novo: ignorada.
  await page.getByLabel('Link ou mensagem do paciente').fill(`Oi! ${volta} obrigada`);
  await page.getByRole('button', { name: 'Receber', exact: true }).click();
  await expect(page.getByText('já tinha sido recebida')).toBeVisible();

  await page.getByRole('link', { name: 'Abrir na ficha' }).first().click();
  const pedido = page.getByRole('listitem').filter({ hasText: 'Registro de pensamentos' });
  await expect(pedido.getByText('Recebido')).toBeVisible();
  await pedido.getByRole('button', { name: 'Ver resposta' }).click();
  await expect(pedido).toContainText('Fila inventada no mercado');

  // A resposta aparece no cartão da próxima sessão.
  await page.getByRole('tab', { name: 'Atendimento' }).click();
  const deCasa = page.getByRole('region', { name: 'De casa desde a última sessão' });
  await expect(deCasa).toContainText('Registro de pensamentos');

  // Nada da resposta nem do link no localStorage da psicóloga.
  const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  expect(guardado).not.toContain('mercado');
  expect(guardado).not.toContain('PSIXIA-R1');
});

test('cadastro e anamnese: chega como rascunho e a psicóloga aceita campo a campo', async ({
  page,
  browser,
}, info) => {
  await usarExemplo(page);
  await abrirDeCasa(page);
  const { link } = await criarPedido(page, /Cadastro e anamnese/);

  const paciente = await paginaDoPaciente(browser, info);
  await paciente.page.goto(link);
  await paciente.page.getByLabel('Profissão').fill('Ilustradora inventada');
  await paciente.page.getByLabel('Contato de emergência: nome').fill('Pessoa Inventada');
  await paciente.page.getByRole('button', { name: 'Enviar respostas' }).click();
  const volta = await respostaDoPaciente(paciente.page);
  await paciente.fechar();

  await abrirDeCasa(page);
  await page.getByRole('link', { name: 'Receber respostas' }).click();
  await page.getByLabel('Link ou mensagem do paciente').fill(volta);
  await page.getByRole('button', { name: 'Receber', exact: true }).click();
  await expect(page.getByText('revise e aceite campo a campo')).toBeVisible();
  await page.getByRole('link', { name: 'Abrir na ficha' }).click();
  await page.getByRole('button', { name: 'Revisar e aceitar' }).click();
  await print(page, '6-revisar-cadastro', info);
  await page.getByRole('button', { name: 'Aceitar: Profissão' }).click();
  await page.getByRole('button', { name: 'Ignorar: Contato de emergência: nome' }).click();
  await expect(page.getByText('Tudo revisado')).toBeVisible();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  await expect(page.getByText('Ilustradora inventada').first()).toBeVisible();
  await expect(page.getByText('Pessoa Inventada')).toHaveCount(0);
});

test('diário de humor: fica no navegador do paciente, vai cifrado e vira gráfico na ficha', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  await usarExemplo(page);
  await abrirDeCasa(page);
  const { link } = await criarPedido(page, /Diário de humor/);

  const paciente = await paginaDoPaciente(browser, info);
  await paciente.page.goto(link);
  await paciente.page.getByRole('button', { name: 'Bem', exact: true }).click();
  await paciente.page.getByLabel('Horas de sono').fill('7');
  await paciente.page.getByRole('button', { name: 'Guardar o dia' }).click();
  await expect(paciente.page.getByText('Dia guardado neste aparelho.')).toBeVisible();
  // Recarregar não perde o dia: está no navegador dele.
  await paciente.page.reload();
  await expect(paciente.page.getByRole('region', { name: /Dias guardados \(1\)/ })).toBeVisible();
  await print(paciente.page, '7-diario-paciente', info);
  await paciente.page.getByRole('button', { name: 'Enviar respostas' }).click();
  const volta = await respostaDoPaciente(paciente.page);
  await paciente.fechar();

  // O link de volta aberto com o app fechado (como ao tocar no link do WhatsApp): abre bloqueado,
  // entra pela conta e a resposta entra.
  await page.evaluate(async () => {
    const sw = (await navigator.serviceWorker?.ready)?.active;
    sw?.postMessage({ tipo: 'psixia-esquecer' });
  });
  await page.goto('about:blank');
  const app = page;
  await app.goto(volta);
  const bloqueado = app.getByRole('heading', { name: 'Psixia bloqueado' });
  const recebido = app.getByText('Diário recebido');
  await expect(bloqueado.or(recebido)).toBeVisible({ timeout: 30_000 });
  if (await bloqueado.isVisible()) await tocarEntrarComGoogle(app);
  await expect(recebido).toBeVisible({ timeout: 90_000 });
  await app.getByRole('link', { name: 'Abrir na ficha' }).click();
  const diario = app.getByRole('region', { name: 'Diário de humor' });
  await expect(diario).toContainText('humor médio 4 de 5');
  await expect(diario.getByRole('img', { name: /Humor:/ })).toBeVisible();
  await print(app, '8-diario-ficha', info);
});

test('link do pedido cortado não abre o formulário', async ({ browser }, info) => {
  const paciente = await paginaDoPaciente(browser, info);
  await paciente.page.goto('/responder/#isto-nao-e-um-pedido');
  await expect(paciente.page.getByRole('heading', { name: 'Não deu para abrir' })).toBeVisible();
  await paciente.fechar();
});

test('termo: o paciente lê, digita nome e CPF, desenha a rubrica; o documento fica assinado', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120_000);
  await usarExemplo(page);
  // Psicóloga e modelo de termo INVENTADOS, direto no banco (o atalho dos testes de tela).
  await page.evaluate(async () => {
    const pedir = (
      window as unknown as { pedirAoBanco: (t: string, d: unknown) => Promise<unknown> }
    ).pedirAoBanco;
    await pedir('salvarProfissional', {
      dados: {
        nome: 'Psicóloga Inventada',
        crp: '06/123456',
        cpf: null,
        telefone: null,
        email: null,
        cidade: 'São Paulo',
        uf: 'SP',
        cnpj: null,
        nascimento: null,
        logradouro: null,
        numero: null,
        cep: null,
      },
    });
    await pedir('salvarModeloDocumento', {
      dados: {
        tipo: 'documento',
        nome: 'Termo de consentimento (exemplo)',
        titulo: 'Termo de consentimento',
        texto: 'Eu, {paciente}, concordo com o atendimento psicológico online. Texto inventado.',
      },
    });
  });
  await abrirDeCasa(page);
  const { link } = await criarPedido(page, /Termo para assinar/, async () => {
    await page
      .getByLabel('Modelo do termo')
      .selectOption({ label: 'Termo de consentimento (exemplo)' });
  });

  const paciente = await paginaDoPaciente(browser, info);
  await paciente.page.goto(link);
  await expect(paciente.page.getByText('Eu, Juliana Castro, concordo')).toBeVisible();
  await paciente.page.getByLabel('Li o texto acima e concordo com ele.').check();
  await paciente.page.getByLabel('Seu nome completo').fill('Juliana Castro');
  await paciente.page.getByLabel('Seu CPF').fill('529.982.247-25');
  const quadro = paciente.page.getByTestId('rubrica');
  await quadro.scrollIntoViewIfNeeded();
  const caixa = await quadro.boundingBox();
  if (!caixa) throw new Error('sem quadro');
  await paciente.page.mouse.move(caixa.x + 30, caixa.y + caixa.height * 0.6);
  await paciente.page.mouse.down();
  for (let i = 1; i <= 12; i++)
    await paciente.page.mouse.move(
      caixa.x + 30 + i * 18,
      caixa.y + caixa.height * (0.6 - 0.25 * Math.sin(i / 2)),
    );
  await paciente.page.mouse.up();
  await print(paciente.page, '9-termo-paciente', info);
  await paciente.page.getByRole('button', { name: 'Enviar respostas' }).click();
  const volta = await respostaDoPaciente(paciente.page);
  await paciente.fechar();

  await abrirDeCasa(page);
  await page.getByRole('link', { name: 'Receber respostas' }).click();
  await page.getByLabel('Link ou mensagem do paciente').fill(volta);
  await page.getByRole('button', { name: 'Receber', exact: true }).click();
  await expect(page.getByText('Termo assinado e guardado')).toBeVisible();
  await page.getByRole('link', { name: 'Abrir na ficha' }).click();
  await page.getByRole('button', { name: 'Ver resposta' }).click();
  await expect(
    page.getByText(/Assinado por Juliana Castro \(CPF 529\.982\.247-25\)/),
  ).toBeVisible();
  await expect(page.getByRole('img', { name: 'Rubrica do paciente' })).toBeVisible();
  await print(page, '10-termo-assinado', info);
  await page.getByRole('tab', { name: 'Documentos' }).click();
  await expect(page.getByText('Termo de consentimento').first()).toBeVisible();
});
