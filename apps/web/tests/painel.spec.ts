import { expect, test } from '@playwright/test';
import { desbloquear, nav, usarExemplo } from './apoio';

test('painel: filtro de ano, mês e paciente vale para todos os widgets', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  // O gráfico das sessões começa fora do painel: entra por "Adicionar".
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar Gráfico das sessões' }).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  const sessoes = painel.getByRole('group', { name: 'Sessões', exact: true });
  const valor = sessoes.locator('span').nth(1);
  const todas = Number(await valor.textContent());
  expect(todas).toBeGreaterThan(0);

  await page
    .getByLabel('Paciente', { exact: true })
    .selectOption({ label: 'Carlos Eduardo Nunes (P000087)' });
  await expect.poll(async () => Number(await valor.textContent())).toBeLessThan(todas);
  const doCarlos = Number(await valor.textContent());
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
  await expect(page.getByLabel('Comparar com')).toBeDisabled();
});

test('painel: comparação, previsão, trimestre e risco de abandono', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  // Padrão: o ano de hoje contra o ano anterior até o mesmo dia.
  await expect(painel.getByRole('group', { name: 'Recebido' })).toContainText(/vs\. \d{4} até/);
  await expect(painel.getByRole('img', { name: /^Receita mensal:/ })).toBeVisible();
  await expect(painel.getByRole('group', { name: 'Atenção' })).toContainText('Aniversários');
  await expect(painel.getByRole('group', { name: 'Risco de abandono' })).toBeVisible();

  await page.getByLabel('Mês', { exact: true }).selectOption('T1');
  await expect(painel.getByRole('group', { name: 'Sessões', exact: true })).toContainText(
    /vs\. 4º tri\/\d{4}/,
  );
  await page.getByLabel('Comparar com').selectOption('ano_anterior');
  await expect(painel.getByRole('group', { name: 'Sessões', exact: true })).toContainText(
    /vs\. 1º tri\/\d{4}/,
  );
  await page.getByLabel('Comparar com').selectOption('');
  await expect(painel.getByRole('group', { name: 'Sessões', exact: true })).not.toContainText(
    'vs.',
  );
});

test('painel: arrumar remove, move, adiciona e a arrumação continua depois de bloquear', async ({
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
  await page.getByRole('button', { name: 'Remover Valor médio pago' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mover Sessões para antes' }).click();
  await expect
    .poll(async () => (await ordem()).slice(0, 4))
    .toEqual(['recebido', 'sessoes', 'aReceber', 'presenca']);

  // Arrastar a nuvem pela alça para cima do primeiro widget.
  const alca = page.getByRole('button', { name: 'Arrastar Palavras mais frequentes' });
  const destino = painel.getByRole('group', { name: 'Recebido', exact: true });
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
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByRole('button', { name: 'Adicionar Faturado' }).click();
  await expect(painel.getByRole('group', { name: 'Faturado' })).toBeVisible();
  await expect.poll(async () => (await ordem()).at(-1)).toBe('faturado');

  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await desbloquear(page, 'Mais');
  await nav(page).getByRole('link', { name: 'Painel' }).click();
  await expect
    .poll(async () => (await ordem()).slice(0, 3))
    .toEqual(['nuvem', 'recebido', 'sessoes']);
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);
  await expect(painel.getByRole('group', { name: 'Faturado' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await page.getByRole('button', { name: 'Voltar ao painel padrão' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toBeVisible();
  await expect(painel.getByRole('group', { name: 'Faturado' })).toHaveCount(0);
});
