// IA do aparelho (ADR 0017 e 0021) com modelos de mentira: o Chromium dos testes não traz o
// Gemini Nano, e o modelo baixado não cabe nos testes.
import { expect, test } from '@playwright/test';
import { usarExemplo } from './apoio';

test('IA no registro: organiza as anotações, a psicóloga aceita e pode desfazer', async ({
  page,
}) => {
  await page.addInitScript(() => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (t: string) => `Registro organizado: ${t}`,
        destroy() {},
      }),
    };
  });
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByLabel('Evolução').fill('anotacoes soltas inventadas');
  await page.getByRole('button', { name: 'Organizar com IA' }).click();
  const sugestao = page.getByRole('region', { name: 'Sugestão da IA' });
  await expect(sugestao).toContainText('Registro organizado: anotacoes soltas inventadas');
  // Nada muda no registro antes de aceitar.
  await expect(page.getByLabel('Evolução')).toHaveValue('anotacoes soltas inventadas');
  await sugestao.getByRole('button', { name: 'Usar este texto' }).click();
  await expect(page.getByLabel('Evolução')).toHaveValue(
    'Registro organizado: anotacoes soltas inventadas',
  );
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByLabel('Evolução')).toHaveValue('anotacoes soltas inventadas');
});

test('sem IA embutida nem placa de vídeo, só uma linha explica', async ({ page }) => {
  await page.addInitScript(() => {
    // Alguns Chromium trazem a Prompt API; aqui o navegador finge não ter nenhuma IA.
    delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
    Object.defineProperty(navigator, 'gpu', { value: undefined });
  });
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await expect(page.getByText('IA: não disponível neste navegador')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole('button', { name: 'Organizar com IA' })).toHaveCount(0);
});

test('Firefox, Safari, celular: oferece a IA que o Psixia baixa e avisa o tamanho', async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
    Object.defineProperty(navigator, 'gpu', {
      value: { requestAdapter: async () => ({ features: { has: () => true } }) },
    });
  });
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await expect(page.getByRole('button', { name: 'Organizar com IA' })).toBeVisible({
    timeout: 10_000,
  });
  // No computador o modelo maior; no celular, o menor.
  const aviso = page.getByText(/o Psixia baixa a IA Gemma/);
  await expect(aviso).toContainText(
    test.info().project.name.startsWith('celular')
      ? 'Gemma 3 (1B), de uns 700 MB'
      : 'Gemma 2 (2B), de uns 1,4 GB',
  );
});
