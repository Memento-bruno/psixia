// Pedido do Bruno (31/10): no celular faltavam botões de seções que o computador tem (Campanhas
// só abria por dentro de Pacientes). A barra de baixo tem de levar a todas as seções do menu.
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

test('no celular, a barra cabe na tela sem cortar nenhum item', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await usarExemplo(page);
  const largura = page.viewportSize()?.width ?? 0;
  for (const item of await nav(page).getByRole('link').all()) {
    const caixa = await item.boundingBox();
    expect(caixa).not.toBeNull();
    if (!caixa) continue;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura);
    // O nome não pode estourar a coluna do item.
    const nome = item.locator('span.truncate').first();
    const cortado = await nome.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(cortado, await item.innerText()).toBe(false);
  }
});
