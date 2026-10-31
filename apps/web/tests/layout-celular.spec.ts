import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

// Pedido do Bruno (31/10): no celular nada desliza para o lado (o movimento natural é descer), e as
// explicações das telas ficam num ⓘ que abre ao passar o mouse (computador) ou ao tocar (celular).

test('celular: nenhuma tela principal desliza para o lado', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Só no celular.');
  await usarExemplo(page);
  const deslizam = () =>
    page.evaluate(() => {
      const largos: string[] = [];
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth)
        largos.push('página');
      for (const el of document.querySelectorAll('*')) {
        // A fileira de abas do menu é a única que rola para o lado, de propósito (31/10).
        if (el.classList.contains('abas-alto')) continue;
        const x = getComputedStyle(el).overflowX;
        if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth + 2)
          largos.push(`${el.tagName}.${String(el.className).slice(0, 60)}`);
      }
      return largos;
    });

  await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').first().click();
  await expect(page.getByRole('tablist', { name: 'Seções da ficha' })).toBeVisible();
  await page.waitForTimeout(800);
  expect(await deslizam(), 'na ficha').toEqual([]);

  for (const tela of ['Início', 'Agenda', 'Financeiro']) {
    await nav(page).getByRole('link', { name: tela }).click();
    await page.waitForTimeout(1500);
    expect(await deslizam(), `em ${tela}`).toEqual([]);
  }
});

test('a explicação do cartão fica no ⓘ e abre com o mouse ou com o toque', async ({
  page,
}, info) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  const icone = page.getByRole('button', { name: 'Sobre: Mês a mês' });
  const caixa = page.getByRole('tooltip');
  await expect(icone).toBeVisible();
  await expect(caixa).toHaveCount(0);

  if (info.project.name === 'celular-chromium') {
    await icone.tap();
    await expect(caixa).toContainText('Sessões, presença e dinheiro de cada mês');
    // Tocar fora fecha.
    await page.getByRole('heading', { name: 'Financeiro', level: 1 }).tap();
    await expect(caixa).toHaveCount(0);
  } else {
    await icone.hover();
    await expect(caixa).toContainText('Sessões, presença e dinheiro de cada mês');
    await page.mouse.move(0, 0);
    await expect(caixa).toHaveCount(0);
  }
});
