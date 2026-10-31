import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

// Pedido do Bruno (30/10): ao trocar de página o app "rebolava", principalmente a faixa do alto. A
// barra do alto e o menu têm de ficar no mesmo lugar em todas as telas, curtas ou compridas.
// Com a barra de rolagem à vista, como no Chrome do Windows (o Playwright a esconde por padrão).
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('a faixa do alto não se mexe ao trocar de página', async ({ page, isMobile }) => {
  await usarExemplo(page);
  const menu = nav(page);
  const rotulos = (await menu.getByRole('link').allInnerTexts()).map(
    (t) => t.trim().split('\n').at(-1) ?? t,
  );
  expect(rotulos.length).toBeGreaterThan(3);

  const posicoes = async () => {
    // No celular as abas rolam dentro da fileira para mostrar a aberta (31/10): ali vale a
    // fileira inteira ficar parada, não cada aba.
    if (isMobile) {
      const c = await menu.boundingBox();
      return JSON.stringify(c && [c.x, c.y, c.width, c.height]);
    }
    const caixas = [];
    for (const r of rotulos) caixas.push(await menu.getByRole('link', { name: r }).boundingBox());
    return JSON.stringify(caixas.map((c) => c && [c.x, c.y, c.width, c.height]));
  };

  let antes: string | undefined;
  for (const r of [...rotulos, ...rotulos]) {
    await menu.getByRole('link', { name: r }).click();
    await expect(menu.getByRole('link', { name: r })).toHaveAttribute('aria-current', 'page');
    // Espera a tela carregar (dados, gráficos e a animação de entrada).
    await page.waitForTimeout(900);
    const agora = await posicoes();
    if (antes) expect(agora, `ao abrir ${r}`).toBe(antes);
    antes = agora;
  }
});
