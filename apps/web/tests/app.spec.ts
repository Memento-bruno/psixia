import { expect, test } from '@playwright/test';

test('abre na lista de pacientes, com a navegação principal', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });
  await expect(nav.getByRole('link', { name: 'Pacientes' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('busca pelo código com o "P" e sem acento', async ({ page }) => {
  await page.goto('/#/pacientes');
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
  await page.goto('/#/pacientes');
  await page.getByRole('radio', { name: /Alta/ }).click();
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Igor Tavares');
});

test('tema escuro fica guardado', async ({ page }) => {
  await page.goto('/#/mais');
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  const fundo = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  expect(fundo).toBe('rgb(15, 17, 21)');
});

test('financeiro usa a mesma conta da lista', async ({ page }) => {
  await page.goto('/#/financeiro');
  // Carlos: sessão presente não paga + falta não paga (falta é cobrada por padrão) = R$ 300,00
  await expect(page.getByRole('listitem').filter({ hasText: 'Carlos' })).toContainText('R$ 300,00');
  // Lucas: falta justificada nunca é cobrada
  await expect(page.getByRole('listitem').filter({ hasText: 'Lucas' })).toHaveCount(0);
});
