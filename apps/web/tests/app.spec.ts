import { expect, test } from '@playwright/test';
import {
  aceitarTermos,
  cifrado,
  desbloquear,
  entrarNoApp,
  nav,
  pularDigital,
  reabrir,
  simularGoogle,
  tocarEntrarComGoogle,
  usarExemplo,
} from './apoio';

test('primeira abertura: entra pela conta e cai na lista vazia, com a importação oferecida', async ({
  page,
}) => {
  const nuvem = await entrarNoApp(page);
  // Na pasta do app no Drive: a chave do consultório (pela conta) e os dados cifrados.
  expect([...nuvem.drive.values()].some((f) => f.nome.startsWith('v1/cofres/'))).toBe(true);
  expect([...nuvem.drive.values()].some((f) => f.nome.startsWith('v1/retratos/'))).toBe(true);
  await expect(page.getByText(/kit de recupera|24 palavras/i)).toHaveCount(0);
  await expect(nav(page).getByRole('link', { name: 'Pacientes' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible();
});

test('bloquear e abrir pela conta; os dados continuam lá depois de recarregar', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  // Sem senha nem palavras: só a conta (e a digital, quando ligada).
  await expect(page.getByLabel('Senha', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Microsoft/ })).toHaveCount(0);

  await page.reload();
  await desbloquear(page, 'Configurações');
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Ana Beatriz Lopes',
    { timeout: 20_000 },
  );
});

test('importa uma versão antiga (inventado) com a conferência OK', async ({ page }) => {
  await entrarNoApp(page);
  await page.locator('input[type=file]').first().setInputFiles('bancos-teste/minhaclinica.db');
  await expect(page.getByText(/Conferência OK, nada se perdeu/)).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('listitem'),
  ).not.toHaveCount(0);
});

test('busca pelo código com o "P" e sem acento', async ({ page }) => {
  await usarExemplo(page);
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  const busca = page.getByRole('searchbox', { name: 'Buscar paciente' });
  await busca.fill('P000112');
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Ana Beatriz Lopes');
  await page.getByRole('radio', { name: /Todos/ }).click();
  await busca.fill('jose');
  await expect(lista).toContainText('José Ângelo Prado');
});

test('filtro por situação', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('radio', { name: /Alta/ }).click();
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Igor Tavares');
});

test('pacientes em cartões ou lista, e a escolha fica no aparelho', async ({ page }) => {
  await usarExemplo(page);
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  const cartoes = page.getByRole('radio', { name: 'Cartões', exact: true });
  const emLista = page.getByRole('radio', { name: 'Lista', exact: true });
  // Cartões no primeiro uso: cada um mostra sessões, presença e última.
  await expect(cartoes).toHaveAttribute('aria-checked', 'true');
  await expect(lista.getByText('presença').first()).toBeVisible();
  await emLista.click();
  await expect(emLista).toHaveAttribute('aria-checked', 'true');
  await expect(lista.getByText('presença')).toHaveCount(0);
  await expect(lista).toContainText('Ana Beatriz Lopes');
  // Sai e volta: continua em lista.
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(emLista).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => localStorage.getItem('psixia.pacientes.exibicao'))).toBe(
    'lista',
  );
  await cartoes.click();
  await expect(lista.getByText('presença').first()).toBeVisible();
});

test('tema escuro fica guardado', async ({ page }) => {
  await entrarNoApp(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  const fundo = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  // Paleta nova (21/12): o fundo do tema escuro é o Raven Black.
  expect(fundo).toBe('rgb(11, 11, 11)');
});

test('financeiro usa a mesma conta da lista', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  // Carlos: sessão presente não paga + falta não paga (falta é cobrada por padrão) = R$ 300,00
  const devendo = page.getByRole('list', { name: 'Pacientes com valor a receber' });
  await expect(devendo.getByRole('listitem').filter({ hasText: 'Carlos' })).toContainText(
    'R$ 300,00',
  );
  // Lucas: falta justificada nunca é cobrada
  await expect(devendo.getByRole('listitem').filter({ hasText: 'Lucas' })).toHaveCount(0);
  // Cada caixa baixa a sua planilha.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exportar: Quem está devendo/ }).click();
  expect((await download).suggestedFilename()).toBe('psixia-quem-deve.csv');
  // Mês a mês do ano: 12 meses e o total.
  const tabela = page.getByRole('region', { name: /Mês a mês/ });
  // No computador é tabela (cabeçalho + 12 meses + total); no celular, lista (12 meses + total).
  const celular = test.info().project.name === 'celular-chromium';
  const meses = celular ? tabela.getByRole('listitem') : tabela.getByRole('row');
  await expect(meses).toHaveCount(celular ? 13 : 14);
  await expect(meses.last()).toContainText('Total');
  // Para a contabilidade (na própria tabela): a planilha de um mês com sessões, sem nada clínico.
  const planilha = page.waitForEvent('download');
  await tabela
    .getByRole('button', { name: /^Baixar para a contabilidade:/, disabled: false })
    .last()
    .click();
  expect((await planilha).suggestedFilename()).toMatch(/^Psixia contabilidade \d{4}-\d{2}\.csv$/);
  // Os gráficos novos.
  for (const nome of ['Acumulado no ano', /Faltas em/, 'Por dia da semana'])
    await expect(page.getByRole('region', { name: nome })).toBeVisible();
});

test('cadastra um paciente, com erro de CPF primeiro, e abre a ficha', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Novo paciente' })).toBeVisible();
  await page.getByLabel('Nome completo').fill('Teresa Inventada Silva');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('E-mail').fill('teresa@exemplo.com');
  // O valor da sessão fica em "Mais dados", fechado no cadastro rápido.
  await page.getByRole('button', { name: /Mais dados/ }).click();
  // O campo só aceita números e monta a máscara sozinho.
  await page.getByLabel('CPF').pressSequentially('5a2-9982247259');
  await expect(page.getByLabel('CPF')).toHaveValue('529.982.247-25');
  await page.getByLabel('CPF').fill('111.111.111-11');
  await page.getByLabel('Valor da sessão').fill('180');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText('CPF inválido')).toBeVisible();

  // Sem CPF também não passa (obrigatório, menos para estrangeiros).
  await page.getByLabel('CPF').fill('');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText(/Digite o CPF/)).toBeVisible();
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Teresa Inventada Silva' })).toBeVisible();
  // Próximo código depois do maior dos exemplos.
  await expect(page.getByText(/^P000152 · Ativo/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'WhatsApp', exact: true })).toHaveAttribute(
    'href',
    'https://wa.me/5511988887777',
  );
  // Botão verde da ficha (relatório de usabilidade, item 6): sem sessão marcada, convida para a próxima.
  await expect(page.getByRole('link', { name: 'Convidar no WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/5511988887777\?text=Ol%C3%A1%2C%20Teresa!/,
  );

  await page.getByRole('link', { name: 'Pacientes' }).first().click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Teresa Inventada Silva',
  );
});

test('registra sessão sem presença marcada e depois marca presente e paga', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  // A nova sessão fica no meio da ficha, na seção Atendimento.
  // Presença e pagamento começam em branco (no app antigo começavam em "Faltou").
  await expect(page.locator('form').getByRole('radio', { checked: true })).toHaveCount(0);
  await page.getByLabel('Data').fill('2026-01-05');
  await page.getByLabel('Valor').fill('150');
  await page.getByLabel('Evolução').fill('Texto inventado de teste.');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(page.getByText('Sessão registrada.')).toBeVisible();
  // O formulário volta ao começo para a próxima.
  await expect(page.getByLabel('Evolução')).toHaveValue('');

  await page.getByRole('tab', { name: /Sessões/ }).click();
  const sessoes = page.getByRole('list', { name: 'Sessões' });
  const nova = sessoes.getByRole('button').filter({ hasText: '05/01/2026' });
  await expect(nova).toContainText('Presença não marcada');
  await expect(nova).toContainText('A marcar');

  // A sessão abre ao lado da lista (no celular, por cima) e salva ali mesmo.
  await nova.click();
  await page.getByRole('radio', { name: 'Presente' }).click();
  await page.getByRole('radio', { name: 'Paga', exact: true }).click();
  await expect(page.getByText('Alterações não salvas')).toBeVisible();
  await page.getByRole('button', { name: 'Salvar sessão' }).click();
  await expect(nova).toContainText('Paga');

  await nova.click();
  // A sessão some logo depois do OK, e o teste pode acabar antes de o accept responder.
  page.once('dialog', (d) => void d.accept().catch(() => undefined));
  await page.getByRole('button', { name: 'Mandar para a lixeira' }).click();
  await expect(nova).toHaveCount(0);
});

test('não registra sessão vazia; escrevendo, o aviso some', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  const abaSessoes = page.getByRole('tab', { name: /Sessões/ });
  const antes = await abaSessoes.textContent();
  // Formulário intocado: avisa e não grava (relatório de usabilidade, item 5).
  await nova.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(nova.getByText(/Nada preenchido ainda/)).toBeVisible();
  await expect(nova.getByText('Sessão registrada.')).toHaveCount(0);
  await expect(abaSessoes).toHaveText(antes ?? '');
  // Escreveu algo: o aviso some e o rascunho continua sendo guardado sozinho.
  await nova.getByLabel('Evolução').fill('Texto inventado.');
  await expect(nova.getByText(/Nada preenchido ainda/)).toHaveCount(0);
});

test('ficha aberta antes da meia-noite: Registrar vazio depois dela também não grava', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um aparelho basta.');
  await page.clock.install({ time: new Date('2026-11-26T23:57:00-03:00') });
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await expect(nova.getByLabel('Data')).toHaveValue('2026-11-26');
  const abaSessoes = page.getByRole('tab', { name: /Sessões/ });
  const antes = await abaSessoes.textContent();
  // Passa da meia-noite com o formulário intocado (a data continua a de ontem).
  await page.clock.fastForward(6 * 60_000);
  await nova.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(nova.getByText(/Nada preenchido ainda/)).toBeVisible();
  await expect(nova.getByText('Sessão registrada.')).toHaveCount(0);
  await expect(abaSessoes).toHaveText(antes ?? '');
});

test('financeiro do paciente: marcar paga ou não paga não mexe no layout', async ({ page }) => {
  await usarExemplo(page);
  await page
    .getByRole('link', { name: /Carlos Eduardo Nunes/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Financeiro' }).click();
  // Tudo pago, como no print do Bruno; depois uma volta a "a receber".
  const tabela = page.getByRole('table', { name: 'Sessões do financeiro' });
  await tabela.getByLabel('Marcar todas').check();
  await page.getByRole('button', { name: 'Marcar como pagas' }).click();
  await page.getByRole('radio', { name: 'Todas' }).click();
  await expect(tabela.getByRole('button', { name: /Marcar como paga$/ })).toHaveCount(0);
  const valor = tabela.getByLabel(/^Valor de /).first();
  const cartao = page.getByRole('region', { name: 'Presença no ano' });
  // Espera o layout assentar (a lista recarrega depois de pagar em lote).
  const caixa = async () => JSON.stringify([await valor.boundingBox(), await cartao.boundingBox()]);
  let antes = '';
  await expect
    .poll(async () => {
      const agora = await caixa();
      const igual = agora === antes;
      antes = agora;
      return igual;
    })
    .toBe(true);
  await tabela
    .getByRole('button', { name: /Marcar como não paga$/ })
    .first()
    .click();
  await expect(tabela.getByRole('button', { name: /a receber\./ })).toHaveCount(1);
  await expect.poll(caixa).toBe(antes);
});

test('financeiro do paciente: tabela com pagar em lote, valor e presença na linha', async ({
  page,
}) => {
  await usarExemplo(page);
  await page
    .getByRole('link', { name: /Carlos Eduardo Nunes/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Financeiro' }).click();
  const tabela = page.getByRole('table', { name: 'Sessões do financeiro' });
  await expect(tabela.getByRole('row')).toHaveCount(3);
  await tabela.getByLabel('Marcar todas').check();
  await expect(page.getByText('2 sessões escolhidas · R$ 300,00')).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como pagas' }).click();
  await expect(page.getByText('Nada a receber.')).toBeVisible();

  await page.getByRole('radio', { name: 'Todas' }).click();
  await expect(tabela.getByRole('row')).toHaveCount(4);
  // A sessão de 7 dias atrás (os dados de exemplo contam a partir de hoje).
  const semana = new Date(Date.now() - 7 * 86_400_000).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  });
  const valor = tabela.getByLabel(new RegExp(`Valor de .*${semana}`));
  await valor.fill('200');
  await valor.press('Enter');
  await expect(page.getByText('R$ 500,00', { exact: true })).toBeVisible();

  const presenca = tabela.getByLabel(new RegExp(`Presença de .*${semana}`));
  await presenca.selectOption('falta_justificada');
  await expect(presenca).toHaveValue('falta_justificada');

  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(
    page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('listitem').filter({
      hasText: 'Carlos',
    }),
  ).not.toContainText('R$');
});

test('edita o cadastro e manda o paciente para a lixeira', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Mariana Duarte/ }).click();
  await page.getByRole('link', { name: 'Editar cadastro' }).click();
  await page.getByLabel('Profissão').fill('Professora');
  await page.locator('form').getByRole('radio', { name: 'Alta' }).click();
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText(/· Alta/)).toBeVisible();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  await expect(page.locator('dl').getByText('Professora', { exact: true }).last()).toBeVisible();

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Mandar para a lixeira' }).click();
  // No computador a lista fica sempre à mostra: espera a ficha fechar de verdade.
  await expect(page).toHaveURL(/#\/pacientes$/);
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
  await page.getByRole('radio', { name: /Todos/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).not.toContainText(
    'Mariana Duarte',
  );
});

test('recibo em PDF: pede os dados profissionais, gera sem sair do site e numera', async ({
  page,
  baseURL,
}) => {
  const deFora: string[] = [];
  page.on('request', (r) => {
    if (
      !r.url().startsWith(baseURL ?? 'http://localhost:4177') &&
      !r.url().startsWith('blob:') &&
      !cifrado(r.url())
    )
      deFora.push(r.url());
  });
  await usarExemplo(page);
  await page
    .getByRole('link', { name: /Carlos Eduardo Nunes/ })
    .first()
    .click();
  // A sessão mais antiga do Carlos está paga e com presença.
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page.getByRole('list', { name: 'Sessões' }).getByRole('button').last().click();
  await page.getByRole('button', { name: 'Recibo' }).click();
  await expect(page.getByRole('alert')).toContainText('Preencha seu nome e CRP');
  await page.getByRole('link', { name: 'Preencher agora' }).click();

  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByLabel('Cidade').fill('São Paulo');
  await page.getByLabel('UF').fill('SP');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();

  await page.goBack();
  await page.goBack();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page.getByRole('list', { name: 'Sessões' }).getByRole('button').last().click();
  await page.getByRole('button', { name: 'Recibo' }).click();
  await expect(page.getByText('Documento nº 2026-0001 pronto.')).toBeVisible({ timeout: 60_000 });
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Abrir o PDF' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toBe('Recibo 2026-0001 P000087.pdf');
  const bytes = await (await arquivo.createReadStream()).toArray();
  const pdf = Buffer.concat(bytes);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.length).toBeGreaterThan(5_000);

  // Declaração da mesma sessão tem numeração própria.
  await page.getByRole('button', { name: 'Declaração' }).click();
  await expect(page.getByText('Documento nº 2026-0001 pronto.')).toBeVisible({ timeout: 30_000 });
  expect(deFora).toEqual([]);
});

test('backup cifrado: faz, restaura por cima e restaura num aparelho novo', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(120_000);
  const nuvem = await entrarNoApp(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  await expect(page.getByText('Nenhum backup feito ainda.')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fazer backup agora' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toMatch(/^Psixia backup .+\.psixia$/);
  const caminho = info.outputPath('backup.psixia');
  await arquivo.saveAs(caminho);
  await expect(page.getByText(/Último backup: /)).toBeVisible();
  // Nada legível no arquivo: nem nomes de pacientes.
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(caminho).toString('latin1')).not.toContain('Carlos');

  // Depois do backup, um paciente novo...
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Feito Depois Do Backup');
  await page.getByLabel('E-mail').fill('backup@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Feito Depois Do Backup' })).toBeVisible();

  // ...some ao restaurar o backup por cima (abre pela conta, sem senha).
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  await page.getByText('Restaurar um backup').click();
  await page.getByLabel('Escolher o arquivo do backup').setInputFiles(caminho);
  await expect(page.getByText(/da conta Google/)).toBeVisible();
  await expect(page.getByLabel('Senha de quando o backup foi feito')).toHaveCount(0);
  const restaurar = page.getByRole('button', { name: 'Restaurar este backup' });
  await expect(restaurar).toBeDisabled();
  await page.getByText(/Entendi: os dados deste e de todos/).click();
  await restaurar.click();
  await expect(page.getByText('Backup restaurado.')).toBeVisible({ timeout: 30_000 });
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista).toContainText('Carlos Eduardo Nunes', { timeout: 20_000 });
  await page.getByRole('radio', { name: /Todos/ }).click();
  await expect(lista).not.toContainText('Feito Depois Do Backup');

  // Aparelho novo (outro navegador, sem nada salvo), na mesma conta: restaura na primeira tela.
  const outro = await browser.newContext({
    baseURL: baseURL ?? 'http://localhost:4177',
    locale: 'pt-BR',
  });
  await simularGoogle(outro, nuvem);
  const novo = await outro.newPage();
  await novo.goto('/');
  await aceitarTermos(novo);
  await novo.getByText('Já tenho uma cópia de segurança do Psixia').click();
  await novo.getByLabel('Escolher o arquivo do backup').setInputFiles(caminho);
  await novo.getByText(/Entendi: os dados de todos/).click();
  await novo.getByRole('button', { name: 'Restaurar este backup' }).click();
  await tocarEntrarComGoogle(novo, novo.getByRole('group'));
  await pularDigital(novo);
  await nav(novo).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await expect(novo.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Carlos Eduardo Nunes',
    { timeout: 20_000 },
  );
  // E abre de novo pela conta depois de recarregar.
  await reabrir(novo);
  await desbloquear(novo);
  await expect(novo.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos', {
    timeout: 20_000,
  });
  await outro.close();
});

test('agenda, dia: marca presença num toque e lista o que ficou sem marcar', async ({ page }) => {
  await usarExemplo(page);
  // Uma sessão antiga sem presença, para aparecer em "Presença a marcar".
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByLabel('Data').fill('2026-01-05');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await expect(page.getByRole('list', { name: 'Sessões' })).toContainText('05/01/2026');

  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Dia' }).click();
  const hoje = page.getByRole('list', { name: 'Sessões de hoje' });
  await hoje.getByRole('button', { name: 'Ana Beatriz Lopes: presente' }).click();
  const ana = hoje.getByRole('listitem').filter({ hasText: 'Ana Beatriz Lopes' });
  await expect(ana).toContainText('Presente');
  await expect(ana.getByRole('button')).toHaveCount(0);

  const pendentes = page.getByRole('region', { name: 'Presença a marcar' });
  await expect(pendentes.getByRole('heading')).toHaveText(/Presença a marcar\s*1/);
  await expect(pendentes).toContainText('05/01/2026');
  await pendentes.getByRole('button', { name: 'Juliana Castro: faltou' }).click();
  await expect(pendentes).toHaveCount(0);
});

test('rascunho da evolução volta depois de recarregar e some ao salvar', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByLabel('Evolução').fill('Texto inventado que não pode se perder.');
  await page.waitForTimeout(1_500);
  // A chave do banco não fica em nenhum armazenamento que vai para o disco (só na memória do
  // service worker): nada no sessionStorage nem no localStorage.
  const guardado = await page.evaluate(() =>
    JSON.stringify({ ...sessionStorage, ...localStorage }),
  );
  expect(guardado).not.toContain('psixia.aba');
  expect(guardado).not.toMatch(/"chave"/);

  // F5 não pede a conta de novo: a aba continua aberta.
  await page.reload();
  await expect(page.getByLabel('Evolução')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toHaveCount(0);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: /Juliana Castro/ }).click({ timeout: 20_000 });
  await expect(page.getByText(/Rascunho recuperado/)).toBeVisible();
  await expect(page.getByLabel('Evolução')).toHaveValue('Texto inventado que não pode se perder.');
  await page.getByLabel('Data').fill('2026-01-06');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(page.getByText('Sessão registrada.')).toBeVisible();
  await expect(page.getByLabel('Evolução')).toHaveValue('');
  await page.waitForTimeout(500);
  await expect(page.getByText(/Rascunho recuperado/)).toHaveCount(0);

  // Descartar devolve o formulário ao começo e apaga o rascunho.
  await page.getByLabel('Evolução').fill('Outro texto inventado.');
  // Sai da seção e volta: o rascunho continua lá.
  await page.getByRole('tab', { name: 'Financeiro' }).click();
  await page.getByRole('tab', { name: 'Atendimento' }).click();
  await expect(page.getByLabel('Evolução')).toHaveValue('Outro texto inventado.');
  await page.getByRole('button', { name: 'Descartar rascunho' }).click();
  await expect(page.getByLabel('Evolução')).toHaveValue('');
  await expect(page.getByText(/Rascunho recuperado/)).toHaveCount(0);
});

test('lixeira: o paciente apagado volta com as sessões', async ({ page }) => {
  await usarExemplo(page);
  await page
    .getByRole('link', { name: /Carlos Eduardo Nunes/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Mandar para a lixeira' }).click();
  // No computador a lista fica sempre à mostra: espera a ficha fechar de verdade.
  await expect(page).toHaveURL(/#\/pacientes$/);
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Lixeira/ }).click();
  const itens = page.getByRole('list', { name: 'Itens na lixeira' });
  await expect(itens).toContainText('Carlos Eduardo Nunes');
  await itens.getByRole('button', { name: 'Restaurar Carlos Eduardo Nunes' }).click();
  await expect(page.getByText('A lixeira está vazia.')).toBeVisible();

  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Carlos Eduardo Nunes/ })
    .first()
    .click();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await expect(page.getByRole('list', { name: 'Sessões' }).getByRole('button')).toHaveCount(3);
});

test('anamnese e histórico: preenche, salva e o alerta e o plano aparecem na ficha', async ({
  page,
}) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByRole('tab', { name: 'Anamnese' }).click();
  await page.getByLabel('Plano para as sessões de terapia').fill('Plano inventado de teste.');
  await page.getByLabel('Mora com quem?').fill('Texto inventado.');
  await page.getByRole('button', { name: 'Salvar anamnese' }).first().click();
  await expect(page.getByText('Salvo.')).toBeVisible();

  await page.getByRole('tab', { name: 'Histórico' }).click();
  await page
    .getByRole('radiogroup', { name: 'Toma medicação' })
    .getByRole('radio', { name: 'Sim' })
    .click();
  await page.getByLabel('Comportamentos de risco/autolesivos').fill('Texto sensível inventado.');
  await page.getByRole('button', { name: 'Salvar histórico' }).first().click();
  await expect(page.getByText('Salvo.')).toBeVisible();
  await expect(page.locator('header').getByText('Toma medicação')).toBeVisible();

  // Campo sensível: ao voltar, fica escondido até um toque.
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await expect(page.getByLabel('Comportamentos de risco/autolesivos')).toHaveCount(0);
  await page.getByRole('button', { name: /Mostrar comportamentos de risco/ }).click();
  await expect(page.getByText('Texto sensível inventado.')).toBeVisible();

  // O plano fica à vista no Atendimento, para relembrar antes de atender.
  await page.getByRole('tab', { name: 'Atendimento' }).click();
  await expect(page.getByRole('region', { name: 'Plano terapêutico' })).toContainText(
    'Plano inventado de teste.',
  );

  // Ao reabrir a anamnese, o que foi salvo está lá, para ler; "Editar" abre só aquela parte.
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page.getByRole('tab', { name: 'Anamnese' }).click();
  await expect(page.getByText('Texto inventado.')).toBeVisible();
  // Salvo logo depois de digitar: o rascunho não volta por cima do que foi salvo.
  await expect(page.getByText(/Rascunho recuperado/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Editar História de Vida' }).click();
  await expect(page.getByLabel('Mora com quem?')).toHaveValue('Texto inventado.');
  await page.getByLabel('Mora com quem?').fill('Outro texto inventado.');
  await page.getByRole('button', { name: 'Salvar esta parte' }).click();
  await expect(page.getByText('Outro texto inventado.')).toBeVisible();
  await expect(page.getByLabel('Mora com quem?')).toHaveCount(0);
});

test('no computador, a gaveta de pacientes abre em qualquer tela e guarda a busca', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'só no computador');
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Início' }).click();
  // Ctrl+K abre a gaveta já na busca.
  await page.keyboard.press('Control+k');
  const gaveta = page.getByRole('complementary', { name: 'Lista de pacientes' });
  await expect(gaveta.getByLabel('Buscar paciente')).toBeFocused();
  await page.keyboard.type('helena');
  await gaveta.getByRole('link', { name: /Helena Martins/ }).click();
  await expect(page.getByRole('heading', { name: 'Helena Martins', level: 1 })).toBeVisible();
  await expect(gaveta.getByRole('link', { name: /Helena Martins/ })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(gaveta.getByLabel('Buscar paciente')).toHaveValue('helena');
  // Fecha pelo botão e continua fechada ao recarregar.
  await page.getByRole('button', { name: 'Fechar a lista de pacientes' }).first().click();
  await expect(gaveta).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir a lista de pacientes' }).click();
  await expect(gaveta).toBeVisible();
});

test('no computador, cada paciente é um cartão com o resumo', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'só no computador');
  await usarExemplo(page);
  const cartao = page
    .getByRole('main')
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Carlos Eduardo Nunes/ });
  await expect(cartao).toContainText('sessões');
  await expect(cartao).toContainText('presença');
  await cartao.click();
  await expect(page.getByRole('heading', { name: 'Carlos Eduardo Nunes', level: 1 })).toBeVisible();
});

test('painel: números do consultório e gráficos do ano', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Início' }).click();
  const numeros = page.getByRole('region', { name: 'Painel do consultório' });
  await expect(numeros.getByRole('group', { name: 'Pacientes ativos' })).toBeVisible();
  await expect(numeros).toContainText('R$ 450,00');
  await expect(page.getByRole('img', { name: /^Receita mensal:/ })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Presença mensal:/ })).toBeVisible();
});

test('planilhas: exporta sessões e cadastra pacientes de uma planilha', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  await page.getByRole('link', { name: /Planilhas/ }).click();
  await page.getByRole('button', { name: 'Sessões' }).click();
  // A planilha de sessões leva texto clínico: o app avisa antes de baixar.
  await expect(page.getByRole('alertdialog')).toContainText('texto clínico');
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar com o texto clínico' }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toBe('Psixia sessoes.csv');
  await expect(page.getByText(/Sessões: \d+ linhas\./)).toBeVisible();

  await page.getByLabel('Escolher a planilha de pacientes').setInputFiles({
    name: 'pacientes.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'nome;data_nascimento;cpf;email;celular;valor\nPessoa Inventada Planilha;25/12/1990;;;;150,00\nSem Data;31/02/1990;;;;\n',
    ),
  });
  await expect(page.getByText('1 paciente cadastrado.')).toBeVisible();
  await expect(page.getByText(/Linha 3 \(Sem Data\): Data de nascimento inválida/)).toBeVisible();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Pessoa Inventada Planilha',
  );
});

test('palavras ignoradas: adiciona e remove', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Palavras ignoradas/ }).click();
  await page.getByLabel('Ignorar a palavra').fill('Terapia, semana');
  await page.getByRole('button', { name: 'Adicionar' }).click();
  const lista = page.getByRole('list', { name: 'Palavras ignoradas' });
  await expect(lista.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Voltar a contar "terapia"' }).click();
  await expect(lista.getByRole('listitem')).toHaveText(['semana']);
});

test('agenda: semana e mês mostram as sessões e um horário vazio vira sessão nova', async ({
  page,
}, info) => {
  const celular = info.project.name === 'celular-chromium';
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible();
  // No primeiro uso a Agenda abre na semana, no computador e no celular.
  await expect(page.getByRole('radio', { name: 'Semana' })).toBeChecked();
  // Ana tem sessão hoje nos pacientes de exemplo.
  await expect(page.getByRole('link', { name: /Ana Beatriz Lopes/ }).first()).toBeVisible();

  // Uma semana atrás (no passado), o + registra a sessão que já aconteceu; no futuro, agenda
  // (pedido do Bruno, 02/11; o futuro fica no teste agendar.spec.ts).
  const hojeIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const iso = new Date(
    Date.UTC(
      Number(hojeIso.slice(0, 4)),
      Number(hojeIso.slice(5, 7)) - 1,
      Number(hojeIso.slice(8, 10)) - 7,
    ),
  )
    .toISOString()
    .slice(0, 10);
  const br = `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  await page.getByRole('button', { name: 'Anterior' }).click();
  // No computador, a grade de horários; no celular, a semana é uma lista de dias com um + em cada.
  if (celular)
    await page.getByRole('button', { name: `Marcar sessão em ${br}`, exact: true }).click();
  else
    await page
      .getByRole('button', { name: `Marcar sessão em ${br} às 07:00` })
      .or(page.getByRole('button', { name: `Marcar sessão em ${br} às 08:00` }))
      .first()
      .click();
  const dialogo = page.getByRole('dialog', { name: 'Escolher o paciente' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('juliana');
  await dialogo.getByRole('button', { name: /Juliana Castro/ }).click();
  await expect(page.getByLabel('Data')).toHaveValue(iso);
  if (celular) await page.getByLabel('Hora').fill('07:00');
  await expect(page.getByLabel('Hora')).toHaveValue(/0[78]:00/);
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(page.getByRole('heading', { name: 'Juliana Castro', level: 1 })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByRole('link', { name: /0[78]:00, Juliana Castro/ })).toBeVisible();
  await page.getByRole('radio', { name: 'Mês' }).click();
  await page.getByRole('button', { name: new RegExp(`^${br}: \\d+ sess`) }).click();
  await expect(page.getByRole('list', { name: 'Sessões do dia' })).toContainText('Juliana Castro');

  // Abrir um dia pelo mês não muda a visão guardada: ao reabrir, volta ao mês.
  await page.reload();
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByRole('radio', { name: 'Mês' })).toBeChecked();

  // A escolha no seletor fica guardada para a próxima vez.
  await page.getByRole('radio', { name: 'Dia', exact: true }).click();
  await page.reload();
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByRole('radio', { name: 'Dia', exact: true })).toBeChecked();
});

test('banco de dados: carrega o banco de exemplo e apaga o banco atual (aqui e na nuvem)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const nuvem = await entrarNoApp(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  // Configurações em grupos, cada card no seu.
  const grupos = ['Meus dados', 'Documentos', 'Cópia de segurança e conta', 'Avançado'];
  for (const g of grupos) await expect(page.getByRole('region', { name: g })).toBeVisible();
  const conta = page.getByRole('region', { name: 'Cópia de segurança e conta' });
  await expect(
    conta.getByRole('link', { name: /Sair e apagar o Psixia deste aparelho/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Avançado' }).getByRole('link', { name: /Lixeira/ }),
  ).toBeVisible();
  await conta.getByRole('link', { name: /Banco de dados/ }).click();
  await expect(page.getByRole('heading', { name: 'Banco de dados', level: 1 })).toBeVisible();
  // Tudo do banco num lugar: backup, importar do antigo, exemplo, planilhas e apagar.
  for (const nome of ['Backup', 'Importar da versão antiga', 'Banco de exemplo']) {
    await expect(page.getByRole('region', { name: nome })).toBeVisible();
  }
  // "Apagar o banco atual" fica sozinho, no fim, na zona de perigo.
  await expect(
    page.getByRole('region', { name: 'Zona de perigo' }).getByRole('region', {
      name: 'Apagar o banco atual',
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Carregar banco de exemplo' }).click();
  await expect(page.getByText(/Importado: 100 pacientes .* Conferência OK/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/^100 pacientes e \d+ sessões neste consultório/)).toBeVisible();
  const cofresAntes = [...nuvem.drive.values()].filter((f) =>
    f.nome.startsWith('v1/cofres/'),
  ).length;

  const apagar = page.getByRole('region', { name: 'Apagar o banco atual' });
  await apagar.getByRole('button', { name: 'Apagar o banco atual…' }).click();
  // Oferece o backup antes e explica a nuvem.
  await expect(apagar.getByRole('button', { name: 'Fazer backup agora' })).toBeVisible();
  await expect(apagar).toContainText('cópia cifrada na sua conta');
  const definitivo = apagar.getByRole('button', { name: 'Apagar definitivamente' });
  await expect(definitivo).toBeDisabled();
  await apagar.getByText(/Entendi: os pacientes somem/).click();
  await expect(definitivo).toBeDisabled();
  await apagar.getByLabel('Para confirmar, digite APAGAR').fill('apagar');
  // O exemplo tem sessões recentes: a trava dos 5 anos pede a caixa do prazo de guarda.
  await expect(apagar).toContainText('Prazo de guarda do prontuário');
  await expect(definitivo).toBeDisabled();
  await apagar.getByText(/Sei do prazo de guarda/).click();
  await definitivo.click();
  // Segundo passo: a última pergunta, com o número de pacientes; "Não, voltar" não apaga nada.
  const ultima = apagar.getByRole('alertdialog', { name: 'Última confirmação' });
  await expect(ultima).toContainText('apagar agora 100 pacientes');
  await ultima.getByRole('button', { name: 'Não, voltar' }).click();
  await expect(ultima).toBeHidden();
  await expect(page.getByText(/^100 pacientes e \d+ sessões neste consultório/)).toBeVisible();
  await definitivo.click();
  await apagar
    .getByRole('alertdialog', { name: 'Última confirmação' })
    .getByRole('button', { name: 'Sim, apagar tudo' })
    .click();
  await expect(
    apagar.getByText(/Banco apagado: 100 pacientes e \d+ sessões removidos/),
  ).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(/^0 pacientes e 0 sessões neste consultório/)).toBeVisible();
  // A nuvem ganhou o consultório novo (vazio) no lugar do antigo.
  expect(
    [...nuvem.drive.values()].filter((f) => f.nome.startsWith('v1/cofres/')).length,
  ).toBeGreaterThan(cofresAntes);

  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible();
  // Depois de recarregar, continua aberto e vazio.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible({
    timeout: 20_000,
  });
});
