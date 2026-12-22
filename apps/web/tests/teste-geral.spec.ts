// Correções do teste geral do app (02/11): o que os testadores acharam quebrado não volta.
import { expect, test } from '@playwright/test';
import { aceitarTermos, usarExemplo } from './apoio';

test('Agendar no alto de uma tela de Configurações com id: abre a escolha do paciente', async ({
  page,
}) => {
  await usarExemplo(page);
  await page.goto('/#/configuracoes/documentos/novo');
  await page.getByRole('banner').getByRole('button', { name: 'Agendar nova sessão' }).click();
  const d = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await expect(d).toBeVisible();
  await expect(d.getByText('Esse paciente não foi encontrado.')).toHaveCount(0);
});

test('endereço que não existe: aviso em português com volta para o Início', async ({ page }) => {
  await usarExemplo(page);
  await page.goto('/#/naoexiste');
  await expect(page.getByText('Essa tela não existe no Psixia.')).toBeVisible();
  await page.getByRole('link', { name: 'Voltar para o Início' }).click();
  await expect(page).toHaveURL(/#\/painel/);
});

test('campanha com {profissional} sem o nome preenchido: avisa onde preencher', async ({
  page,
}) => {
  await usarExemplo(page);
  await page.goto('/#/campanhas');
  await page
    .getByRole('button', { name: /Criar campanha/ })
    .first()
    .click();
  await page
    .getByLabel(/Mensagem/)
    .first()
    .fill('Olá, {nome}! Aqui é {profissional}.');
  await expect(page.getByText('{profissional} vai sair em branco').first()).toBeVisible();
});

test('CPF obrigatório no cadastro, menos para estrangeiros', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Lucía Inventada Pérez');
  await page.getByLabel('E-mail').fill('lucia@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText(/Digite o CPF/)).toBeVisible();
  await page.getByRole('button', { name: /Mais dados/ }).click();
  await page.getByLabel('Nacionalidade').selectOption('Argentina');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Lucía Inventada Pérez' })).toBeVisible();
});

test('formulário do paciente mostra todos os erros de uma vez', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Celular (WhatsApp)').fill('123');
  await page.getByRole('button', { name: /Mais dados/ }).click();
  await page.getByLabel('Valor da sessão').fill('abc');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText('Digite o nome.')).toBeVisible();
  await expect(page.getByText('Digite o e-mail.')).toBeVisible();
  await expect(page.getByText(/Digite o CPF/)).toBeVisible();
  await expect(page.getByText(/Celular inválido/)).toBeVisible();
  await expect(page.getByText('Valor inválido. Ex.: 150,00')).toBeVisible();
});

test('login: Cancelar solta os botões quando a janela foi fechada sem entrar', async ({ page }) => {
  await page.goto('/');
  await aceitarTermos(page);
  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Entrar com Google' }).click();
  await (await janela).close();
  await expect(page.getByRole('button', { name: /Esperando o login/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByRole('button', { name: 'Entrar com Google' })).toBeEnabled();
});
