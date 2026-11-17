// Primeiro uso para quem não é de informática (relatório de usabilidade com leigos, 05/11): a tela
// vazia põe "cadastrar" em destaque e o tutorial aparece uma vez só.
import { expect, test } from '@playwright/test';
import { entrarNoApp } from './apoio';

test('tela vazia: cadastrar em destaque, sem cartões de zeros, versão antiga recolhida', async ({
  page,
}) => {
  await entrarNoApp(page);
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible();
  await expect(page.getByText('Sessões hoje')).toHaveCount(0);
  await expect(page.getByText('Importar da versão antiga')).toBeHidden();
  await page.getByText('Usava o Psixia no computador antigo?').click();
  await expect(page.getByText('Importar da versão antiga')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Trazer pacientes de uma planilha do Excel' }),
  ).toHaveAttribute('href', /configuracoes\/planilhas/);
  await page.getByRole('link', { name: 'Cadastrar meu primeiro paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Novo paciente', level: 1 })).toBeVisible();
});

test('tutorial: aparece na primeira vez, passa pelos passos e não volta', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('psixia.tutorial.teste', '1'));
  await entrarNoApp(page);
  const tutorial = page.getByRole('dialog', { name: 'Conheça o Psixia' });
  await expect(tutorial).toBeVisible();
  await expect(tutorial.getByText('Passo 1 de 5')).toBeVisible();
  for (let i = 0; i < 4; i++) await tutorial.getByRole('button', { name: 'Próximo' }).click();
  await expect(tutorial.getByRole('heading', { name: 'Campanhas e Configurações' })).toBeVisible();
  await tutorial.getByRole('button', { name: 'Começar a usar' }).click();
  await expect(tutorial).toBeHidden();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('dialog', { name: 'Conheça o Psixia' })).toHaveCount(0);
});

test('tutorial: "Pular" também fecha para sempre', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('psixia.tutorial.teste', '1'));
  await entrarNoApp(page);
  const tutorial = page.getByRole('dialog', { name: 'Conheça o Psixia' });
  await tutorial.getByRole('button', { name: 'Pular' }).click();
  await expect(tutorial).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('psixia.tutorial'))).toBe('visto');
});
