// Tira as fotos das telas usadas na página inicial (apps/site/telas), com o banco de exemplo.
// Uso: cd apps/web && SAIDA=/pasta npx playwright test -c playwright.capturas.config.ts
import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp } from '../tests/apoio';

const SAIDA = process.env.SAIDA ?? '/tmp/capturas';

async function ir(page: Page, url: string) {
  await page.evaluate((u) => {
    location.hash = `#${u}`;
  }, url);
  await page.waitForTimeout(2500);
}

test('telas', async ({ page }, info) => {
  test.setTimeout(400_000);
  const qual = info.project.name;
  await entrarNoApp(page);
  await ir(page, '/configuracoes/banco');
  await page.getByRole('button', { name: 'Carregar banco de exemplo' }).click();
  await expect(page.getByRole('button', { name: 'Carregar banco de exemplo' })).toBeEnabled({
    timeout: 180_000,
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SAIDA}/${qual}-banco.png` });
  const telas: [string, string][] = [
    ['inicio', '/painel'],
    ['agenda', '/agenda'],
    ['pacientes', '/pacientes'],
    ['financeiro', '/financeiro'],
    ['painel', '/painel'],
    ['campanhas', '/campanhas'],
    ['configuracoes', '/configuracoes'],
    ['identidade', '/configuracoes/identidade'],
    ['documentos', '/configuracoes/documentos'],
    ['formularios', '/configuracoes/formularios'],
    ['questionarios', '/configuracoes/questionarios'],
  ];
  for (const [nome, url] of telas) {
    await ir(page, url);
    await page.screenshot({ path: `${SAIDA}/${qual}-${nome}.png` });
  }
  await ir(page, '/pacientes');
  await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').nth(2).click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SAIDA}/${qual}-ficha.png` });
  console.log('URL ficha', page.url());
});
