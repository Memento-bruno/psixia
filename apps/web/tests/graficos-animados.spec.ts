import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

// Pedido do Bruno (31/10): os gráficos se desenham quando a pessoa chega neles. No celular quase
// todos ficam abaixo da dobra; animados ao abrir a página, ninguém via a animação.
test('gráfico abaixo da dobra espera aparecer para se desenhar', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 700 });
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  const lista = page.getByRole('list', { name: 'A receber pela idade' });
  await expect(lista).toHaveAttribute('data-anim', 'espera');
  // Parada no primeiro quadro: a barra ainda não cresceu.
  const barra = lista.locator('.anim-barra-deitada').first();
  expect(await barra.evaluate((el) => el.getAnimations().map((a) => a.playState))).toEqual([
    'paused',
  ]);
  await lista.scrollIntoViewIfNeeded();
  await expect(lista).toHaveAttribute('data-anim', 'ver');
  await expect
    .poll(() =>
      barra.evaluate((el) =>
        el
          .getAnimations()
          .map((a) => a.playState)
          .join(),
      ),
    )
    .toMatch(/^(running|finished|)$/);
});

test('quem pediu menos movimento no sistema não vê animação nos gráficos', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  const grafico = page.getByRole('img', { name: /^Receita mês a mês/ });
  await expect(grafico).toBeVisible();
  const animando = await grafico.evaluate(
    (el) =>
      el.ownerDocument
        .getAnimations()
        .filter((a) => el.contains((a.effect as KeyframeEffect).target)).length,
  );
  expect(animando).toBe(0);
});
