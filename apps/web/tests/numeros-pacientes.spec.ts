import { expect, test } from '@playwright/test';
import { usarExemplo } from './apoio';

// Pedido do Bruno (02/11): os números do topo de Pacientes viram cards grandes e centralizados, com
// um card de pacientes com risco de evadir que abre a lista de quem está em risco.
test('cards de números em Pacientes, com a lista de risco de evadir', async ({ page }, info) => {
  await usarExemplo(page);
  const resumo = page.getByRole('region', { name: 'Resumo dos pacientes' });
  await expect(resumo).toBeVisible();
  await expect(resumo.getByText('A receber', { exact: true })).toBeVisible();
  await expect(resumo.getByText(/^Sess(ão|ões) hoje$/)).toBeVisible();
  await expect(resumo.getByText(/^Aniversariantes? hoje$/)).toBeVisible();

  const risco = resumo.getByRole('button', { name: /Risco de evadir/ });
  await expect(risco).toBeVisible();
  // O banco de exemplo tem pacientes em risco: o card mostra quantos e abre a lista.
  await expect(risco).toBeEnabled();
  await expect(risco).toHaveAttribute('aria-expanded', 'false');
  await risco.click();
  await expect(risco).toHaveAttribute('aria-expanded', 'true');
  const lista = page.getByRole('list', { name: 'Pacientes com risco de evadir' });
  await expect(lista.getByRole('link').first()).toBeVisible();
  const quantos = Number((await risco.locator('span').nth(1).textContent())?.trim());
  await expect(lista.getByRole('listitem')).toHaveCount(quantos);

  // Os cards ficam lado a lado, sem rolar a página para o lado.
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
  if (process.env.PRINTS) {
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${process.env.PRINTS}/${info.project.name}.png` });
  }

  // Tocar num paciente da lista abre a ficha dele.
  const nome =
    (await lista.getByRole('link').first().locator('span span').first().textContent()) ?? '';
  await lista.getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: nome.trim(), level: 1 })).toBeVisible();
});
