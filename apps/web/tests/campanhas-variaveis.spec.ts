// Variáveis da mensagem (pedido do Bruno, 31/10): um botão mostra as variáveis possíveis e põe a
// escolhida onde está o cursor, no texto da campanha e nos blocos do e-mail com visual.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test('botão de variáveis: lista as possíveis e insere no cursor', async ({ page }) => {
  await usarExemplo(page);
  const menu = nav(page).getByRole('link', { name: 'Campanhas' });
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();

  await page.getByRole('button', { name: 'Nova campanha' }).click();
  const editor = page.getByRole('form', { name: 'Nova campanha' });
  const mensagem = editor.getByLabel('Mensagem');
  await mensagem.fill('Oi, ! Abraço.');
  // Cursor logo depois de "Oi, ".
  await mensagem.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(4, 4));

  await editor.getByRole('button', { name: 'Inserir variável' }).first().click();
  const variaveis = editor.getByRole('menu', { name: 'Variáveis' });
  await expect(variaveis).toContainText('Primeiro nome do paciente');
  // Dia e horário da sessão só valem no lembrete da sessão de amanhã.
  await expect(variaveis.getByRole('menuitem', { name: /\{data\}/ })).toBeDisabled();
  await variaveis.getByRole('menuitem', { name: /\{nome\}/ }).click();
  await expect(variaveis).toHaveCount(0);
  await expect(mensagem).toHaveValue('Oi, {nome}! Abraço.');
  await expect(mensagem).toBeFocused();
  // O cursor fica depois da variável: digitar continua dali.
  await page.keyboard.type(' querido(a)');
  await expect(mensagem).toHaveValue('Oi, {nome} querido(a)! Abraço.');

  await editor.getByLabel('Para quem').selectOption('sessao_amanha');
  await mensagem.evaluate((el: HTMLTextAreaElement) =>
    el.setSelectionRange(el.value.length, el.value.length),
  );
  await editor.getByRole('button', { name: 'Inserir variável' }).first().click();
  await variaveis.getByRole('menuitem', { name: /\{horario\}/ }).click();
  await expect(mensagem).toHaveValue('Oi, {nome} querido(a)! Abraço.{horario}');

  // No e-mail com visual, cada título e texto tem o próprio botão.
  await editor.getByLabel(/E-mail com visual/).check();
  const titulo = editor.getByLabel('Título', { exact: true }).first();
  await titulo.fill('Até ');
  await titulo.evaluate((el: HTMLInputElement) => el.setSelectionRange(4, 4));
  // O primeiro botão é o da mensagem; o segundo, o do título (o primeiro bloco do visual).
  await editor.getByRole('button', { name: 'Inserir variável' }).nth(1).click();
  await variaveis.getByRole('menuitem', { name: /\{profissional\}/ }).click();
  await expect(titulo).toHaveValue('Até {profissional}');
});
