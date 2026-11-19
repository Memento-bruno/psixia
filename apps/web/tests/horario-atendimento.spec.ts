// Horário de atendimento com vários períodos (agenda pública, ADR 0028, pedido do Bruno em 15/11):
// dois períodos no mesmo dia, um passando da meia-noite, pausa, copiar para outro dia, períodos
// sobrepostos recusados, férias, regras, prévia e o texto do Kit WhatsApp. Só dados inventados.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test('vários períodos, meia-noite, pausa, cópia, férias e prévia', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Horários de atendimento/ }).click();
  const form = page.getByRole('form', { name: 'Horário de atendimento' });
  const segunda = form.getByRole('group', { name: 'segunda' });

  // Segunda: das 8h às 10h e das 20h às 2h (o exemplo do Bruno).
  await segunda.getByLabel('Fim do período 1 de segunda').fill('10:00');
  await segunda.getByRole('button', { name: 'Adicionar período na segunda' }).click();
  await segunda.getByLabel('Começo do período 2 de segunda').fill('20:00');
  await segunda.getByLabel('Fim do período 2 de segunda').fill('02:00');
  await expect(segunda.getByText('Termina às 02:00 do dia seguinte.')).toBeVisible();

  // Terça: pausa do meio-dia.
  const terca = form.getByRole('group', { name: 'terça' });
  await terca.getByRole('button', { name: 'Adicionar pausa no período 1 de terça' }).click();
  await terca.getByLabel('Começo da pausa 1 do período 1 de terça').fill('12:00');
  await terca.getByLabel('Fim da pausa 1 do período 1 de terça').fill('13:00');

  // Copiar a segunda para o sábado.
  await segunda
    .getByRole('button', { name: 'Copiar os períodos de segunda para outros dias' })
    .click();
  await segunda.getByRole('button', { name: 'copiar para sábado' }).click();
  await segunda.getByRole('button', { name: 'Copiar para 1 dia' }).click();
  const sabado = form.getByRole('group', { name: 'sábado' });
  await expect(sabado.getByLabel('Começo do período 2 de sábado')).toHaveValue('20:00');

  // Períodos que se sobrepõem são recusados, com o motivo no dia.
  const quarta = form.getByRole('group', { name: 'quarta' });
  await quarta.getByRole('button', { name: 'Adicionar período na quarta' }).click();
  await quarta.getByLabel('Começo do período 2 de quarta').fill('17:00');
  await form.getByRole('button', { name: 'Salvar horário' }).click();
  await expect(quarta.getByText(/se sobrepõem/)).toBeVisible();
  await quarta.getByRole('button', { name: 'Remover período 2 de quarta' }).click();

  // Férias numa data qualquer do ano que vem.
  const ano = new Date().getFullYear() + 1;
  const datas = form.getByRole('region', { name: 'Dias sem atendimento' });
  await datas.getByRole('button', { name: /Adicionar folga, férias/ }).click();
  await datas.getByLabel('Tipo').selectOption('ferias');
  await datas.getByLabel('De', { exact: true }).fill(`${ano}-01-05`);
  await datas.getByLabel('Até', { exact: true }).fill(`${ano}-01-16`);
  await datas.getByLabel('Nome (opcional)').fill('Recesso');
  await datas.getByRole('button', { name: 'Adicionar data' }).click();
  await expect(datas).toContainText(`Férias05/01/${ano} a 16/01/${ano} · Recesso`);

  // Prévia: a segunda dos próximos 7 dias mostra a grade das 20h, e a terça pula a pausa.
  const detalhes = form.locator('details').filter({ hasText: 'Prévia dos próximos 7 dias' });
  if (!(await detalhes.evaluate((d) => (d as HTMLDetailsElement).open)))
    await form.getByText('Prévia dos próximos 7 dias').click();
  const previa = form.getByRole('region', { name: 'Prévia da semana' });
  await expect(previa.getByRole('listitem').filter({ hasText: /^segunda/i })).toContainText(
    '08:00 · 09:00 · 20:00 · 21:00 · 22:00 · 23:00',
  );
  await expect(previa.getByRole('listitem').filter({ hasText: /^terça/i })).toContainText(
    '00:00 · 01:00 · 08:00 · 09:00 · 10:00 · 11:00 · 13:00',
  );

  await form.getByRole('button', { name: 'Salvar horário' }).click();
  await expect(form.getByRole('status')).toHaveText('Salvo.');

  // Guardado: volta igual depois de recarregar.
  await page.reload();
  const depois = page.getByRole('form', { name: 'Horário de atendimento' });
  // No celular, reabrir o app e ler as preferências demora mais que os 5 s de costume.
  await expect(depois).toBeVisible({ timeout: 20_000 });
  await expect(depois.getByLabel('Fim do período 2 de segunda')).toHaveValue('02:00');
  await expect(depois.getByLabel('Começo da pausa 1 do período 1 de terça')).toHaveValue('12:00');
  await expect(depois.getByRole('region', { name: 'Dias sem atendimento' })).toContainText(
    'Recesso',
  );

  // O Kit WhatsApp já fala dos dois períodos.
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await page.getByRole('link', { name: 'Kit WhatsApp Business' }).click();
  await expect(page.getByRole('region', { name: 'Mensagem de saudação' })).toContainText(
    'das 08:00 às 10:00 e das 20:00 às 02:00',
  );
});
