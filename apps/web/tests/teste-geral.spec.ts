// Correções do teste geral do app (02/11): o que os testadores acharam quebrado não volta.
import { expect, test } from '@playwright/test';
import { usarExemplo } from './apoio';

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
    .getByRole('button', { name: /Nova campanha/ })
    .first()
    .click();
  await page
    .getByLabel(/Mensagem/)
    .first()
    .fill('Olá, {nome}! Aqui é {profissional}.');
  await expect(page.getByText('{profissional} vai sair em branco').first()).toBeVisible();
});
