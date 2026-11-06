// Campanhas (pedido do Bruno, 29/10): a lista de quem contatar, o WhatsApp com o texto pronto, a
// pausa depois do contato, quem pediu para não receber e o aviso do Código de Ética.
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

/** Abre o cartão da categoria (31/10: as campanhas aparecem embaixo do cartão tocado). */
/**
 * A permissão de enviar e-mail dada antes: a renovação fica no banco cifrado (06/11: nunca no
 * sessionStorage) e a ponte do Google (simulada) a troca por um acesso novo.
 */
async function darPermissaoDeEmail(page: Page) {
  await page.route('**/api/google/token', (r) =>
    r.fulfill({ json: { access_token: 'falso', expires_in: 3600 } }),
  );
  await page.evaluate(async () => {
    const w = window as unknown as {
      pedirAoBanco: (t: string, d: unknown) => Promise<unknown>;
    };
    await w.pedirAoBanco('guardarRenovacaoDoEmail', {
      provedor: 'google',
      renovacao: 'renovacao-de-teste',
    });
  });
}

async function categoria(page: Page, nome: string) {
  const cartao = page.getByRole('list', { name: 'Categorias' }).getByRole('button', {
    name: new RegExp(`^${nome}`),
  });
  if ((await cartao.getAttribute('aria-expanded')) !== 'true') await cartao.click();
  await expect(cartao).toHaveAttribute('aria-expanded', 'true');
}

test('campanha de inativos: WhatsApp com texto pronto, contatado e quem não quer', async ({
  page,
  context,
}) => {
  // O WhatsApp abre em outra aba; aqui ele só responde, para o teste não sair para a internet.
  await context.route('https://wa.me/**', (r) => r.fulfill({ body: 'WhatsApp' }));
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await expect(page.getByRole('heading', { name: 'Campanhas', level: 1 })).toBeVisible();

  // Sem próxima sessão: quem veio há pouco e não marcou.
  await categoria(page, 'Evitar a saída');
  await page.getByRole('button', { name: /Marcar a próxima sessão/ }).click();
  const proxima = page.getByRole('region', { name: 'Marcar a próxima sessão' });
  await expect(proxima.getByRole('list', { name: 'Para contatar' })).toContainText(
    'Mariana Duarte',
  );

  await categoria(page, 'Recuperar');
  await page.getByRole('button', { name: /Retomar a terapia/ }).click();
  const campanha = page.getByRole('region', { name: 'Retomar a terapia' });
  const contatar = campanha.getByRole('list', { name: 'Para contatar' });
  await expect(contatar).toContainText('Gustavo Prado');
  await expect(contatar).toContainText('José Ângelo Prado');
  // Alta nunca entra.
  await expect(campanha).not.toContainText('Igor Tavares');

  const whats = campanha.getByRole('link', { name: 'WhatsApp para Gustavo Prado' });
  await expect(whats).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/5511900000033\?text=Ol%C3%A1%2C%20Gustavo!/,
  );
  await expect(campanha.getByRole('link', { name: 'E-mail para Gustavo Prado' })).toHaveAttribute(
    'href',
    /^mailto:gustavo@exemplo\.invalid\?subject=Lembrei%20de%20voc%C3%AA/,
  );
  // José não tem contato: o app aponta o cadastro.
  await expect(contatar.getByText(/completar cadastro/)).toBeVisible();

  const aba = context.waitForEvent('page');
  await whats.click();
  await (await aba).close();
  const contatados = campanha.getByRole('list', { name: 'Já contatados' });
  await expect(contatados).toContainText('Gustavo Prado');
  await expect(contatados).toContainText('Aguardando');
  await expect(contatar).not.toContainText('Gustavo Prado');
  await expect(page.getByRole('button', { name: /Retomar a terapia/ })).toContainText(
    '1 contatados, 0 voltaram',
  );

  await campanha
    .getByRole('button', { name: 'José Ângelo Prado não quer receber mensagens' })
    .click();
  const naoQuerem = campanha.getByRole('list', { name: 'Pediram para não receber' });
  await expect(naoQuerem).toContainText('José Ângelo Prado');
  await naoQuerem.getByRole('button', { name: 'Incluir de novo' }).click();
  await expect(contatar).toContainText('José Ângelo Prado');

  // Preço ou desconto no texto: o aviso do Código de Ética aparece.
  await campanha.getByRole('button', { name: 'Editar mensagem' }).click();
  const editor = page.getByRole('form', { name: 'Editar campanha' });
  await editor.getByLabel('Mensagem').fill('Olá, {nome}! Volte com 20% de desconto.');
  await expect(editor.getByRole('alert')).toContainText('art. 20');
  await editor.getByRole('button', { name: 'Voltar ao texto sugerido' }).click();
  await expect(editor.getByRole('alert')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);
});

test('envio em massa: e-mail pela conta (um por paciente) e fila do WhatsApp', async ({
  page,
  context,
}) => {
  await context.route('https://wa.me/**', (r) => r.fulfill({ body: 'WhatsApp' }));
  const enviados: string[] = [];
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  };
  await context.route('https://gmail.googleapis.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    enviados.push(r.request().postData() ?? '');
    await r.fulfill({ json: { id: 'x' }, headers: cors });
  });
  await usarExemplo(page);
  // Já com a permissão de enviar e-mail dada antes (o login em si é testado na Agenda).
  await darPermissaoDeEmail(page);
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();

  // As campanhas novas, separadas por objetivo.
  await categoria(page, 'Recuperar');
  await expect(page.getByRole('list', { name: 'Campanhas: Recuperar' })).toContainText(
    'Um alô depois de um tempo',
  );
  await categoria(page, 'Relacionamento');
  await expect(page.getByRole('list', { name: 'Campanhas: Relacionamento' })).toContainText(
    'Aviso de férias',
  );

  await categoria(page, 'Recuperar');
  await page.getByRole('button', { name: /Retomar a terapia/ }).click();
  const campanha = page.getByRole('region', { name: 'Retomar a terapia' });
  await campanha.getByRole('button', { name: 'E-mail para todos (1)' }).click();
  const envio = page.getByRole('region', { name: 'E-mail para todos' });
  await envio.getByLabel('Enviar pela conta').selectOption('google');
  await expect(envio.getByRole('list', { name: 'Quem vai receber' })).toContainText(
    'gustavo@exemplo.invalid',
  );
  await envio.getByRole('button', { name: 'Enviar 1 e-mail' }).click();
  await expect(envio).toContainText('Enviado');
  expect(enviados).toHaveLength(1);
  const raw = (JSON.parse(enviados[0] ?? '{}') as { raw: string }).raw;
  const mime = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  expect(mime).toContain('To: gustavo@exemplo.invalid');
  await envio.getByRole('button', { name: 'Fechar' }).click();
  await expect(campanha.getByRole('list', { name: 'Já contatados' })).toContainText(
    'Gustavo Prado',
  );

  await categoria(page, 'Evitar a saída');
  await page.getByRole('button', { name: /Marcar a próxima sessão/ }).click();
  const proxima = page.getByRole('region', { name: 'Marcar a próxima sessão' });
  await proxima.getByRole('button', { name: /WhatsApp em sequência/ }).click();
  const fila = page.getByRole('region', { name: 'WhatsApp em sequência' });
  await expect(fila).toContainText('Paciente 1 de 1: Mariana Duarte');
  const aba = context.waitForEvent('page');
  await fila.getByRole('link', { name: 'Abrir WhatsApp de Mariana' }).click();
  await (await aba).close();
  await expect(fila).toContainText('Fila concluída: 1 mensagem aberta');
});

test('lembrete da sessão de amanhã: quem agendou aparece com dia e horário', async ({ page }) => {
  await usarExemplo(page);
  // "Amanhã" no fuso do navegador (São Paulo), não no do computador que roda o teste: entre 21h e
  // meia-noite em São Paulo, no fuso UTC já é o dia seguinte.
  const amanha = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const ddmm = `${amanha.slice(8, 10)}/${amanha.slice(5, 7)}`;

  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Agendar nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('carlos');
  await dialogo
    .getByRole('list', { name: 'Pacientes ativos' })
    .getByRole('button', { name: /Carlos Eduardo Nunes/ })
    .click();
  await dialogo.getByLabel('Data').fill(amanha);
  await dialogo.getByLabel('Hora').fill('08:30');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pronto' }).click();

  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await categoria(page, 'Lembretes');
  await page.getByRole('button', { name: /Lembrete da sessão de amanhã/ }).click();
  const lembrete = page.getByRole('region', { name: 'Lembrete da sessão de amanhã' });
  const contatar = lembrete.getByRole('list', { name: 'Para contatar' });
  await expect(contatar).toContainText('Carlos Eduardo Nunes');
  await expect(contatar).toContainText('sessão amanhã às 08:30');
  await expect(lembrete.getByRole('blockquote')).toContainText(`amanhã, ${ddmm}, às 08:30.`);
  await expect(lembrete.getByRole('blockquote')).not.toContainText('{link}');
});

test('e-mail com visual: imagem com link, botão, prévia e envio com a imagem dentro', async ({
  page,
}) => {
  const enviados: string[] = [];
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  };
  await page.context().route('https://gmail.googleapis.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    enviados.push(r.request().postData() ?? '');
    await r.fulfill({ json: { id: 'x' }, headers: cors });
  });
  await usarExemplo(page);
  await darPermissaoDeEmail(page);
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();

  await categoria(page, 'Recuperar');
  await page.getByRole('button', { name: /Retomar a terapia/ }).click();
  const campanha = page.getByRole('region', { name: 'Retomar a terapia' });
  await campanha.getByRole('button', { name: 'Editar mensagem' }).click();
  const editor = page.getByRole('form', { name: 'Editar campanha' });
  await editor.getByLabel('E-mail com visual').check();
  const blocos = editor.getByRole('list', { name: 'Blocos do e-mail' });
  await expect(blocos.getByRole('listitem')).toHaveCount(2);

  await editor.getByRole('button', { name: '+ Imagem' }).click();
  // Um PNG de 1 pixel.
  await editor.locator('input[type=file]').setInputFiles({
    name: 'consultorio.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await editor.getByLabel('Link ao tocar na imagem (opcional)').fill('https://exemplo.com/agenda');
  await editor.getByRole('button', { name: '+ Botão' }).click();
  await editor.getByLabel('Link do botão').fill('nada');
  await expect(editor.getByRole('alert')).toContainText('Link inválido');
  await editor.getByLabel('Link do botão').fill('https://wa.me/5511900000000');
  await expect(editor.getByRole('alert')).toHaveCount(0);

  const previa = editor.frameLocator('iframe[title="Prévia do e-mail"]');
  await expect(previa.getByText('Olá, Gustavo!')).toBeVisible();
  await expect(previa.getByRole('link', { name: 'Agendar um horário' })).toHaveAttribute(
    'href',
    'https://wa.me/5511900000000',
  );
  await expect(previa.getByRole('link', { name: 'consultorio' })).toHaveAttribute(
    'href',
    'https://exemplo.com/agenda',
  );
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);

  // O botão E-mail da linha agora envia pela conta, com o visual.
  await campanha.getByRole('button', { name: 'E-mail para Gustavo Prado' }).click();
  const envio = page.getByRole('region', { name: 'E-mail para todos' });
  await envio.getByLabel('Enviar pela conta').selectOption('google');
  await envio.getByRole('button', { name: 'Enviar 1 e-mail' }).click();
  await expect(envio).toContainText('Enviado');
  const raw = (JSON.parse(enviados[0] ?? '{}') as { raw: string }).raw;
  const mime = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  expect(mime).toContain('Content-Type: multipart/related');
  expect(mime).toMatch(/Content-ID: <img\w+@psixia>/);
});

test('campanha nova com o público escolhido: filtros, contagem e paciente escolhido à mão', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();

  await page.getByRole('button', { name: 'Nova campanha' }).click();
  const editor = page.getByRole('form', { name: 'Nova campanha' });
  await editor.getByLabel('Nome da campanha').fill('Convite para o grupo');
  await expect(editor.getByLabel('Para quem')).toHaveValue('personalizado');
  const contagem = editor.getByTestId('contagem-publico');
  const ativos = Number((await contagem.textContent())?.match(/\d+/)?.[0]);
  expect(ativos).toBeGreaterThan(0);
  await expect(editor.getByRole('list', { name: 'Quem entra' })).not.toContainText('Gustavo Prado');

  // Só quem não tem sessão marcada: a contagem muda na hora.
  await editor.getByLabel('Só quem não tem sessão marcada').check();
  await expect(contagem).not.toHaveText(`${ativos} pacientes`);

  // Gustavo é inativo: entra escolhido à mão.
  await editor.getByLabel('Adicionar paciente pelo nome').fill('gustavo');
  await editor.getByRole('button', { name: 'Incluir Gustavo' }).click();
  await expect(editor.getByRole('list', { name: 'Quem entra' })).toContainText('Gustavo Prado');
  await editor.getByLabel('Só os pacientes que eu escolher').check();
  await expect(contagem).toHaveText('1 paciente');
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);

  const campanha = page.getByRole('region', { name: 'Convite para o grupo' });
  const contatar = campanha.getByRole('list', { name: 'Para contatar' });
  await expect(contatar).toContainText('Gustavo Prado');
  await expect(contatar).toContainText('escolhido por você');
  await categoria(page, 'Relacionamento');
  await expect(page.getByRole('list', { name: 'Campanhas: Relacionamento' })).toContainText(
    'Convite para o grupo',
  );
});

test('categorias em cartões: abre embaixo, cria, muda a campanha de categoria (fica lembrado)', async ({
  page,
}) => {
  await usarExemplo(page);
  const menu = nav(page).getByRole('link', { name: 'Campanhas' });
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();

  // Os grupos são cartões; o primeiro começa aberto e as campanhas dele aparecem embaixo.
  const cartoes = page.getByRole('list', { name: 'Categorias' });
  await expect(cartoes.getByRole('button')).toHaveCount(4);
  await expect(page.getByRole('list', { name: 'Campanhas: Lembretes' })).toBeVisible();
  const recuperar = cartoes.getByRole('button', { name: /^Recuperar/ });
  await expect(recuperar).toContainText('2 campanhas');
  await recuperar.click();
  await expect(recuperar).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('list', { name: 'Campanhas: Lembretes' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Campanhas: Recuperar' })).toContainText(
    'Retomar a terapia',
  );
  await expect(page.getByRole('region', { name: 'Retomar a terapia' })).toBeVisible();
  // Tocar de novo fecha.
  await recuperar.click();
  await expect(recuperar).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('list', { name: 'Campanhas: Recuperar' })).toHaveCount(0);
  // Fechar não reabre o primeiro (Lembretes): todos ficam recolhidos (Bruno, 02/11).
  await expect(page.getByRole('list', { name: /^Campanhas: / })).toHaveCount(0);
  const lembretes = cartoes.getByRole('button', { name: /^Lembretes/ });
  await lembretes.click();
  await expect(page.getByRole('list', { name: 'Campanhas: Lembretes' })).toContainText('Campanha');
  await lembretes.click();
  await expect(lembretes).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('list', { name: /^Campanhas: / })).toHaveCount(0);

  // Nova categoria pela campanha: Boas festas vai para "Datas festivas", e o cartão dela abre.
  await categoria(page, 'Relacionamento');
  await page.getByRole('button', { name: /Boas festas/ }).click();
  await page
    .getByRole('region', { name: 'Boas festas' })
    .getByRole('button', { name: 'Editar mensagem' })
    .click();
  const editor = page.getByRole('form', { name: 'Editar campanha' });
  await editor.getByLabel('Categoria', { exact: true }).selectOption('__nova__');
  await editor.getByLabel('Nome da categoria nova').fill('Datas festivas');
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Campanhas: Datas festivas' })).toContainText(
    'Boas festas',
  );

  // Organizar: renomear e subir.
  await page.getByRole('button', { name: 'Categorias', exact: true }).click();
  const painel = page.getByRole('form', { name: 'Categorias das campanhas' });
  await painel.getByLabel('Categoria 5').fill('Festas');
  await painel.getByRole('button', { name: 'Subir Festas' }).click();
  await painel.getByRole('button', { name: 'Salvar categorias' }).click();
  await expect(painel).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'Campanhas: Festas' })).toContainText('Boas festas');

  // Saindo e voltando, o cartão aberto continua o mesmo.
  const pacientes = nav(page).getByRole('link', { name: 'Pacientes' });
  if (await pacientes.count()) await pacientes.click();
  else await page.goto('/app/pacientes');
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible();
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();
  await expect(cartoes.getByRole('button', { name: /^Festas/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(page.getByRole('list', { name: 'Campanhas: Festas' })).toBeVisible();
});

test('WhatsApp automático pela API da Meta: custo na tela e envio sem confirmar um por um', async ({
  page,
}) => {
  const enviados: { to: string; template: { name: string } }[] = [];
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  };
  await page.context().route('https://graph.facebook.com/**', async (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    enviados.push(JSON.parse(r.request().postData() ?? '{}'));
    await r.fulfill({ json: { messages: [{ id: 'wamid.x' }] }, headers: cors });
  });
  await usarExemplo(page);
  const menu = nav(page).getByRole('link', { name: 'Campanhas' });
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();

  // Liga a conta da Meta (opcional).
  await page.getByRole('button', { name: /Ligar envio automático/ }).click();
  const conta = page.getByRole('form', { name: 'WhatsApp automático' });
  await conta.getByLabel('Identificação do número de telefone').fill('1234567890');
  await conta.getByLabel('Token de acesso permanente').fill('EAAG-token-de-teste-bem-comprido');
  await conta.getByRole('button', { name: 'Ligar' }).click();
  await expect(page.getByText('automático ligado (API da Meta)')).toBeVisible();

  // A campanha aponta para o modelo aprovado na Meta.
  await categoria(page, 'Recuperar');
  await page.getByRole('button', { name: /Retomar a terapia/ }).click();
  const campanha = page.getByRole('region', { name: 'Retomar a terapia' });
  await expect(campanha.getByRole('button', { name: /WhatsApp automático/ })).toBeDisabled();
  await campanha.getByRole('button', { name: 'Editar mensagem' }).click();
  const editor = page.getByRole('form', { name: 'Editar campanha' });
  await expect(editor.getByText(/Olá, \{\{1\}\}!/)).toBeVisible();
  await editor.getByLabel('Nome do modelo aprovado na Meta').fill('retomar_terapia');
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);

  // As duas opções lado a lado: a fila grátis e o automático.
  await expect(
    campanha.getByRole('button', { name: /WhatsApp em sequência, grátis/ }),
  ).toBeVisible();
  await campanha.getByRole('button', { name: 'WhatsApp automático (1)' }).click();
  const envio = page.getByRole('region', { name: 'WhatsApp automático' });
  await expect(envio.getByTestId('custo-whatsapp')).toContainText('1 mensagem');
  await expect(envio.getByTestId('custo-whatsapp')).toContainText('0,35');
  const enviar = envio.getByRole('button', { name: 'Enviar 1 mensagem' });
  await expect(enviar).toBeDisabled();
  await envio.getByLabel('Entendo que a Meta vai cobrar por estas mensagens.').check();
  await enviar.click();
  await expect(envio).toContainText('Enviado');
  expect(enviados).toHaveLength(1);
  expect(enviados[0]?.to).toBe('5511900000033');
  expect(enviados[0]?.template.name).toBe('retomar_terapia');
  await envio.getByRole('button', { name: 'Fechar' }).click();
  await expect(campanha.getByRole('list', { name: 'Já contatados' })).toContainText(
    'Gustavo Prado',
  );
});

test('celular: Campanhas não desliza para o lado e as explicações ficam no ⓘ', async ({
  page,
}, info) => {
  await usarExemplo(page);
  const menu = nav(page).getByRole('link', { name: 'Campanhas' });
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();

  // A explicação geral saiu da tela e está no ⓘ.
  const icone = page.getByRole('button', { name: 'Sobre as campanhas' });
  const caixa = page.getByRole('tooltip');
  await expect(page.getByText('Nada é enviado sem você confirmar.')).toBeVisible();
  await expect(caixa).toHaveCount(0);
  if (info.project.name === 'celular-chromium') await icone.tap();
  else await icone.hover();
  await expect(caixa).toContainText('Pacientes de alta não entram');

  if (info.project.name !== 'celular-chromium') return;
  const deslizam = () =>
    page.evaluate(() => {
      const largos: string[] = [];
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
        largos.push('página');
      for (const el of document.querySelectorAll('*')) {
        // A fileira de abas do menu é a única que rola para o lado, de propósito (31/10).
        if (el.classList.contains('abas-alto')) continue;
        const x = getComputedStyle(el).overflowX;
        if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth + 2)
          largos.push(`${el.tagName}.${String(el.className).slice(0, 60)}`);
      }
      return largos;
    });
  await page.getByRole('heading', { name: 'Campanhas', level: 1 }).tap();
  expect(await deslizam(), 'na lista').toEqual([]);
  await page.getByRole('button', { name: 'Nova campanha' }).click();
  await page.getByLabel('E-mail com visual').check();
  expect(await deslizam(), 'na campanha nova').toEqual([]);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await page.getByRole('button', { name: 'Categorias', exact: true }).click();
  expect(await deslizam(), 'nas categorias').toEqual([]);
  await page.getByRole('button', { name: /Ligar envio automático/ }).click();
  expect(await deslizam(), 'no WhatsApp automático').toEqual([]);
});
