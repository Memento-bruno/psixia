import { expect, test } from '@playwright/test';
import { desbloquear, nav, usarExemplo } from './apoio';

test('painel: filtro de ano, mês e paciente vale para todos os widgets', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  const sessoes = painel.getByRole('group', { name: 'Sessões', exact: true });
  const valor = sessoes.locator('span').nth(1);
  const todas = Number(await valor.textContent());
  expect(todas).toBeGreaterThan(0);

  await page
    .getByLabel('Paciente', { exact: true })
    .selectOption({ label: 'Carlos Eduardo Nunes (P000087)' });
  await expect(
    painel.getByRole('group', { name: 'Pacientes', exact: true }).locator('span').nth(1),
  ).toHaveText('1');
  const doCarlos = Number(await valor.textContent());
  expect(doCarlos).toBeLessThan(todas);
  // O gráfico das sessões soma o mesmo número do card.
  const grafico = await painel
    .getByRole('img', { name: /Sessões por mês/ })
    .getAttribute('aria-label');
  const soma = [...(grafico ?? '').matchAll(/(\d+) sess/g)].reduce((t, m) => t + Number(m[1]), 0);
  expect(soma).toBe(doCarlos);
  await expect(painel.getByRole('group', { name: 'Palavras mais frequentes' })).toContainText(
    'Carlos Eduardo Nunes',
  );

  await page.getByLabel('Ano', { exact: true }).selectOption('');
  await expect(painel.getByRole('img', { name: /Sessões por ano/ })).toBeVisible();
});

test('painel: arrumar esconde, move e a arrumação continua depois de bloquear', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  const ordem = () =>
    painel
      .locator('[data-widget]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-widget')));

  await page.getByRole('button', { name: 'Arrumar' }).click();
  await page.getByRole('button', { name: 'Esconder Valor médio pago' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mover Sessões para antes' }).click();
  await expect
    .poll(async () => (await ordem()).slice(0, 4))
    .toEqual(['pacientes', 'sessoes', 'ativos', 'presenca']);

  // Arrastar a nuvem pela alça para cima do primeiro widget.
  const alca = page.getByRole('button', { name: 'Arrastar Palavras mais frequentes' });
  const destino = painel.getByRole('group', { name: 'Pacientes', exact: true });
  await alca.scrollIntoViewIfNeeded();
  const a = await alca.boundingBox();
  await page.mouse.move((a?.x ?? 0) + 5, (a?.y ?? 0) + 5);
  await page.mouse.down();
  await destino.scrollIntoViewIfNeeded();
  const d = await destino.boundingBox();
  await page.mouse.move((d?.x ?? 0) + 10, (d?.y ?? 0) + 20, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await ordem())[0]).toBe('nuvem');

  await page.getByRole('button', { name: 'Pronto' }).click();
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await desbloquear(page, 'Mais');
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  await expect
    .poll(async () => (await ordem()).slice(0, 3))
    .toEqual(['nuvem', 'pacientes', 'sessoes']);
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Arrumar' }).click();
  await page.getByRole('button', { name: 'Voltar ao painel padrão' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toBeVisible();
});
