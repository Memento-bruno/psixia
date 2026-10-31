// Pedido do Bruno (31/10): no celular faltavam botões de seções que o computador tem (Campanhas
// só abria por dentro de Pacientes). O menu tem de levar a todas as seções, no PC e no celular.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const SECOES = ['Início', 'Agenda', 'Pacientes', 'Campanhas', 'Financeiro', 'Configurações'];

test('todas as seções do menu abrem pela barra, no computador e no celular', async ({ page }) => {
  await usarExemplo(page);
  const menu = nav(page);
  await expect(menu.getByRole('link')).toHaveCount(SECOES.length);
  for (const secao of SECOES) {
    const item = menu.getByRole('link', { name: secao, exact: true });
    await expect(item).toBeVisible();
    await item.click();
    await expect(item).toHaveAttribute('aria-current', 'page');
  }
});

// 31/10: no celular o menu virou as mesmas abas do computador, no alto. Elas podem não caber
// todas na largura: só a fileira de abas rola para o lado, a página nunca.
test('no celular, as abas rolam na fileira e a página não desliza', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await usarExemplo(page);
  const menu = nav(page);
  const largura = page.viewportSize()?.width ?? 0;
  const caixa = await menu.boundingBox();
  expect(caixa?.y ?? 999).toBeLessThan(120);
  expect((caixa?.x ?? 0) + (caixa?.width ?? 0)).toBeLessThanOrEqual(largura);
  for (const secao of SECOES) {
    await menu.getByRole('link', { name: secao, exact: true }).click();
    const ativa = await menu.getByRole('link', { name: secao, exact: true }).boundingBox();
    expect(ativa?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((ativa?.x ?? 0) + (ativa?.width ?? 0)).toBeLessThanOrEqual(largura);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      largura,
    );
  }
});
