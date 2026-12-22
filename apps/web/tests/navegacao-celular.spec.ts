// Pedido do Bruno (31/10): no celular faltavam botões de seções que o computador tem (Campanhas
// só abria por dentro de Pacientes). O menu tem de levar a todas as seções, no PC e no celular.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const SECOES = [
  'Início',
  'Agenda',
  'Pacientes',
  'Campanhas',
  'Financeiro',
  'Configurações',
  'Suporte',
];

test('todas as seções do menu abrem pela barra, no computador e no celular', async ({ page }) => {
  await usarExemplo(page);
  const menu = nav(page);
  await expect(menu.getByRole('link')).toHaveCount(SECOES.length);
  // Suporte não é uma seção do app: abre a página pública de suporte noutra aba.
  const suporte = menu.getByRole('link', { name: 'Suporte', exact: true });
  await expect(suporte).toBeVisible();
  await expect(suporte).toHaveAttribute('href', /^\/suporte\?o=app&v=/);
  await expect(suporte).toHaveAttribute('target', '_blank');
  for (const secao of SECOES.filter((x) => x !== 'Suporte')) {
    const item = menu.getByRole('link', { name: secao, exact: true });
    await expect(item).toBeVisible();
    await item.click();
    await expect(item).toHaveAttribute('aria-current', 'page');
  }
});

// 06/11 (item 4 da análise de usabilidade): no celular o menu voltou para uma barra fixa embaixo,
// ao alcance do polegar, com as mesmas seções e os mesmos nomes do computador. Tudo cabe na largura,
// sem rolar para o lado e sem cortar nome, e cada item tem pelo menos 44 px de altura.
test('no celular, a barra de baixo mostra todas as seções inteiras', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await usarExemplo(page);
  const menu = nav(page);
  const largura = page.viewportSize()?.width ?? 0;
  const altura = page.viewportSize()?.height ?? 0;
  const caixa = await menu.boundingBox();
  expect(caixa).not.toBeNull();
  if (!caixa) return;
  // Flutua embaixo da tela, a 8 px das bordas (layout novo, 21/12), sem passar da largura.
  const pe = Math.round(caixa.y + caixa.height);
  expect(pe).toBeLessThanOrEqual(altura);
  expect(pe).toBeGreaterThanOrEqual(altura - 16);
  expect(caixa.x).toBeGreaterThanOrEqual(0);
  expect(caixa.x).toBeLessThanOrEqual(16);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura);
  for (const secao of SECOES) {
    const item = menu.getByRole('link', { name: secao, exact: true });
    const c = await item.boundingBox();
    expect(c, secao).not.toBeNull();
    if (!c) continue;
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x + c.width).toBeLessThanOrEqual(largura);
    expect(c.height).toBeGreaterThanOrEqual(44);
    // O nome inteiro à vista, como no computador.
    expect((await item.innerText()).trim()).toBe(secao);
    const cortado = await item.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    expect(cortado, secao).toBe(false);
  }
  // Rolar até o fim da tela não deixa nada escondido atrás da barra.
  await menu.getByRole('link', { name: 'Financeiro', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const fim = await page.locator('main').evaluate((m) => {
    const filhos = [...m.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().height > 0);
    return Math.max(...filhos.map((e) => e.getBoundingClientRect().bottom));
  });
  expect(fim).toBeLessThanOrEqual(caixa.y + 1);
});
