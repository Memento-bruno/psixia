// Incorporar a agenda no site: o bloco fica à vista, usa o link que ela já tem e não some quando os
// links estão desligados. Mesmo servidor falso de agenda-publica.spec.ts; só dados inventados.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';
import { AGENDA, dadosProfissionais, servidorDaAgenda } from './servidorAgenda';

test('incorporar no site: atalho na Agenda, link existente e link desligado', async ({ page }) => {
  test.setTimeout(120_000);
  const srv = servidorDaAgenda(page);
  await srv.ligar();
  await usarExemplo(page);
  await dadosProfissionais(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  const secao = page.getByRole('region', { name: 'Agenda pública' });
  await page.evaluate(() => {
    location.hash = '#/configuracoes/horarios';
  });
  await page
    .getByRole('form', { name: 'Horário de atendimento' })
    .getByRole('button', { name: 'Salvar horário' })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Salvo.' })).toBeVisible();
  await page.evaluate(() => {
    location.hash = '#/configuracoes/agenda';
  });
  await secao.getByLabel('Endereço da sua agenda').fill('joana-inventada');
  await secao.getByRole('button', { name: 'Criar meu link' }).click();

  // O bloco vem antes da lista de links e já traz o código do link principal.
  const incorporar = secao.getByRole('region', { name: 'Incorporar no seu site' });
  await expect(incorporar).toContainText('data-psixia-agenda="joana-inventada"');
  const antes = await incorporar.boundingBox();
  const lista = await secao.getByRole('list', { name: 'Links da agenda' }).boundingBox();
  expect(antes?.y).toBeLessThan(lista?.y ?? 0);

  // Um segundo link (outro canal) não tira o principal do código.
  await secao.getByLabel('Novo link para a mesma agenda').fill('Instagram');
  await secao.getByRole('button', { name: 'Gerar link' }).click();
  await expect(secao.getByRole('listitem', { name: 'Instagram' })).toBeVisible();

  // Desligar todos: o bloco continua, com o botão de religar.
  await secao
    .getByRole('listitem', { name: 'Instagram' })
    .getByRole('button', { name: 'Desligar' })
    .click();
  await secao
    .getByRole('listitem', { name: 'Link principal' })
    .getByRole('button', { name: 'Desligar' })
    .click();
  await expect(incorporar).toContainText('Todos os links da agenda estão desligados');
  await incorporar.getByRole('button', { name: 'Ligar o link principal' }).click();
  await expect(incorporar).toContainText(`${AGENDA}/joana-inventada`);

  // Na Agenda, o atalho abre direto no código.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('button', { name: 'Incorporar no site' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Configurar a agenda pública' });
  await expect(dialogo.getByRole('region', { name: 'Incorporar no seu site' })).toContainText(
    'data-psixia-agenda="joana-inventada"',
  );
});
