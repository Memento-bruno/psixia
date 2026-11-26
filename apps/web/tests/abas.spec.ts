// O banco só abre numa aba por vez: a segunda aba explica o que fazer em vez de ficar em branco.
import { expect, test } from '@playwright/test';
import { entrarNoApp, nav, pularDigital, simularGoogle, tocarEntrarComGoogle } from './apoio';

test('app aberto em outra aba: avisa e abre depois que a outra fecha', async ({ context }) => {
  await simularGoogle(context);
  const primeira = await context.newPage();
  await primeira.goto('/');
  const entrar = (p: typeof primeira) => p.getByRole('button', { name: 'Entrar com Google' });
  await expect(entrar(primeira)).toBeVisible();

  const segunda = await context.newPage();
  await segunda.goto('/');
  await expect(segunda.getByRole('heading', { name: 'O Psixia não abriu' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(segunda.getByRole('alert')).toContainText('aberto em outra aba');

  await primeira.close();
  await segunda.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(entrar(segunda)).toBeVisible({ timeout: 20_000 });
});

test('a aba aberta depois de fechar a outra pede a conta; o F5 da mesma aba, não', async ({
  context,
}) => {
  // A chave do F5 fica no service worker, que vale para todas as abas: só a aba que a guardou pode
  // reabrir por ela.
  await simularGoogle(context);
  const primeira = await context.newPage();
  await primeira.goto('/');
  await tocarEntrarComGoogle(primeira);
  await pularDigital(primeira, 'Pacientes');
  await primeira.reload();
  await expect(primeira.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible({
    timeout: 20_000,
  });

  const segunda = await context.newPage();
  await segunda.goto('/');
  await expect(segunda.getByRole('alert')).toContainText('aberto em outra aba', {
    timeout: 20_000,
  });
  await primeira.close();
  await segunda.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(segunda.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(nav(segunda)).toHaveCount(0);
});

test('F5 com o banco ocupado (importando): abre de novo, sem dizer "outra aba"', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await entrarNoApp(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  await page
    .getByRole('region', { name: 'Importar da versão antiga' })
    .locator('input[type=file]')
    .setInputFiles('bancos-teste/minhaclinica.db');
  await page.waitForTimeout(200);
  await page.reload();
  // Antes, os arquivos ainda presos pelo worker da página anterior davam "aberto em outra aba".
  const tela = page.getByRole('heading', { name: 'Banco de dados', level: 1 });
  const naoAbriu = page.getByRole('heading', { name: 'O Psixia não abriu' });
  await expect(tela.or(naoAbriu)).toBeVisible({ timeout: 30_000 });
  await expect(naoAbriu).toHaveCount(0);
  await expect(page.getByText(/^\d+ pacientes e \d+ sessões neste consultório/)).toBeVisible({
    timeout: 20_000,
  });
});
