import { expect, test } from '@playwright/test';
import { desbloquear, nav, reabrir, usarExemplo } from './apoio';

const primaria = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--primaria').trim(),
  );

test('cor da clínica: vale no app, volta depois de bloquear e sai no recibo de exemplo', async ({
  page,
}) => {
  await usarExemplo(page);
  await expect.poll(() => primaria(page)).toBe('#2549b8');
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Identidade da clínica/ }).click();

  await page.getByRole('radio', { name: 'Verde', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Verde', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect.poll(() => primaria(page)).toBe('#2e7d32');

  // Amarelo claro não dá leitura no branco: o app avisa e usa um tom mais escuro.
  await page.getByLabel('Outra cor').fill('#f5d000');
  await expect(page.getByText(/clara demais para ler/)).toBeVisible();
  await expect.poll(() => primaria(page)).not.toBe('#f5d000');

  await page.getByRole('radio', { name: 'Roxo' }).click();
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Ver um recibo de exemplo' }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toBe('Recibo de exemplo.pdf');
  const pdf = Buffer.concat(await (await arquivo.createReadStream()).toArray());
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

  // Reabrir: a tela de entrada já abre na cor da clínica, e o app também.
  await reabrir(page);
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await expect.poll(() => primaria(page)).toBe('#6d28d9');
  await desbloquear(page, 'Identidade da clínica');
  await expect.poll(() => primaria(page)).toBe('#6d28d9');
  await page.getByRole('button', { name: 'Voltar à cor do Psixia' }).click();
  await expect.poll(() => primaria(page)).toBe('#2549b8');
});

test('logo da clínica: aparece no alto à esquerda e o do Psixia vai para a direita', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Identidade da clínica/ }).click();
  // Um PNG de 1×1 px.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.getByLabel('Escolher logo').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: png,
  });
  const topo = page.locator('header:visible');
  await expect(topo.getByRole('img', { name: 'Logo da clínica' })).toBeVisible();
  const psixia = topo.getByTitle('Psixia');
  await expect(psixia).toBeVisible();
  const clinica = await topo.getByRole('img', { name: 'Logo da clínica' }).boundingBox();
  const selo = await psixia.boundingBox();
  expect(clinica && selo && clinica.x < selo.x).toBe(true);
});

test('foto do profissional: aparece no círculo do alto no lugar das iniciais', async ({ page }) => {
  await usarExemplo(page);
  const perfil = page.locator('header:visible').getByRole('link', {
    name: /Seus dados profissionais/,
  });
  await expect(perfil.locator('img')).toHaveCount(0);
  await perfil.click();
  await expect(page.getByText('Sem foto')).toBeVisible();
  // Um PNG de 1×1 px: o app corta, reduz e guarda em JPEG.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );
  await page.getByLabel('Escolher foto').setInputFiles({
    name: 'eu.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(page.getByRole('img', { name: 'Foto' })).toBeVisible();
  await expect(perfil.locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'Remover foto' }).click();
  await expect(perfil.locator('img')).toHaveCount(0);
});
