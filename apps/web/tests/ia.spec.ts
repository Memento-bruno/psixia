// IA do Chrome (ADR 0017) com um modelo de mentira: o Chromium dos testes não traz o Gemini Nano.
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
  await page.getByRole('link', { name: 'Nova sessão' }).click();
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

test('sem a IA do Chrome (celular, outro navegador), só uma linha explica', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByRole('link', { name: 'Nova sessão' }).click();
  await expect(page.getByText('IA do Chrome: não disponível neste navegador')).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByRole('button', { name: 'Organizar com IA' })).toHaveCount(0);
});
