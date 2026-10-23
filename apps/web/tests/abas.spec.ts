// O banco só abre numa aba por vez: a segunda aba explica o que fazer em vez de ficar em branco.
import { expect, test } from '@playwright/test';

test('app aberto em outra aba: avisa e abre depois que a outra fecha', async ({ context }) => {
  const primeira = await context.newPage();
  await primeira.goto('/');
  await expect(primeira.getByLabel('Senha', { exact: true })).toBeVisible();

  const segunda = await context.newPage();
  await segunda.goto('/');
  await expect(segunda.getByRole('heading', { name: 'O PsiEasy não abriu' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(segunda.getByRole('alert')).toContainText('aberto em outra aba');

  await primeira.close();
  await segunda.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(segunda.getByLabel('Senha', { exact: true })).toBeVisible({ timeout: 20_000 });
});
