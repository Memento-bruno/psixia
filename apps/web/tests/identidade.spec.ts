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

// A logo vai para os pacientes no PDF e no e-mail (06/11): sai sem o EXIF da foto (GPS, aparelho).
test('logo com EXIF: guardada e no recibo sem os metadados, também as guardadas antes', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Identidade da clínica/ }).click();
  const SEGREDO = 'GPS-SEGREDO-0611';
  // Um JPEG de verdade (desenhado aqui) com um EXIF no começo, como o da câmera do celular.
  const jpeg = Buffer.from(
    await page.evaluate(async (segredo) => {
      const c = document.createElement('canvas');
      c.width = 40;
      c.height = 20;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.fillStyle = '#c00';
      ctx.fillRect(0, 0, 40, 20);
      const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b as Blob), 'image/jpeg'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const exif = new TextEncoder().encode(`Exif\0\0${segredo}`);
      const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255, ...exif];
      return [0xff, 0xd8, ...app1, ...bytes.subarray(2)];
    }, SEGREDO),
  );
  expect(jpeg.includes(SEGREDO)).toBe(true);
  const recibo = async () => {
    const baixando = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Ver um recibo de exemplo' }).click();
    return Buffer.concat(await (await (await baixando).createReadStream()).toArray());
  };
  // Os bytes guardados, pela prévia da tela (a CSP não deixa ler o blob: com fetch).
  await page.evaluate(() => {
    const original = URL.createObjectURL;
    const blobs = new Map<string, Blob>();
    (window as unknown as { _blobs: typeof blobs })._blobs = blobs;
    URL.createObjectURL = (b) => {
      const u = original.call(URL, b);
      if (b instanceof Blob) blobs.set(u, b);
      return u;
    };
  });
  const guardada = () =>
    page.getByRole('img', { name: 'Logo', exact: true }).evaluate(async (img) => {
      const blobs = (window as unknown as { _blobs: Map<string, Blob> })._blobs;
      const blob = blobs.get((img as HTMLImageElement).src);
      return blob ? new TextDecoder('latin1').decode(await blob.arrayBuffer()) : '';
    });

  await page.getByLabel('Escolher logo').setInputFiles({
    name: 'logo.jpg',
    mimeType: 'image/jpeg',
    buffer: jpeg,
  });
  await expect(page.getByRole('img', { name: 'Logo', exact: true })).toBeVisible();
  expect(await guardada()).not.toContain(SEGREDO);
  expect(await guardada()).toMatch(/^\xff\xd8/);
  const pdf = await recibo();
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.includes(SEGREDO)).toBe(false);

  // Uma logo guardada antes desta mudança (aqui: o navegador não conseguiu redesenhar, e a
  // original foi guardada para não perder a imagem): o recibo sai sem o EXIF mesmo assim.
  await page.evaluate(() => {
    const w = window as unknown as { _cib?: typeof createImageBitmap };
    w._cib = window.createImageBitmap;
    window.createImageBitmap = () => Promise.reject(new Error('sem canvas'));
  });
  await page.getByLabel('Escolher logo').setInputFiles({
    name: 'logo2.jpg',
    mimeType: 'image/jpeg',
    buffer: jpeg,
  });
  await expect.poll(guardada).toContain(SEGREDO);
  await page.evaluate(() => {
    const w = window as unknown as { _cib: typeof createImageBitmap };
    window.createImageBitmap = w._cib;
  });
  expect((await recibo()).includes(SEGREDO)).toBe(false);
});
