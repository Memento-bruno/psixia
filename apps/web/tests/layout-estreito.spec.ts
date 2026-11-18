import { expect, type Page, test } from '@playwright/test';
import { usarExemplo } from './apoio';

// Celulares estreitos (pedido do Bruno: nada desliza para o lado): iPhone 12 a 14 (390 px) e
// Android pequeno (360 px). Confere a página e qualquer área que role para o lado, em todas as
// seções e em todas as abas da ficha.

const ROTAS = [
  '/',
  '/agenda',
  '/hoje',
  '/pacientes',
  '/pacientes/novo',
  '/campanhas',
  '/painel',
  '/financeiro',
  '/configuracoes',
  '/configuracoes/seguranca',
  '/configuracoes/profissional',
  '/configuracoes/identidade',
  '/configuracoes/documentos',
  '/configuracoes/lixeira',
  '/configuracoes/ajuda',
  '/configuracoes/formularios',
  '/configuracoes/questionarios',
  '/configuracoes/banco',
  '/configuracoes/planilhas',
  '/configuracoes/convenios',
  '/configuracoes/transcricao',
  '/configuracoes/palavras',
  '/configuracoes/agenda',
  '/configuracoes/horarios',
  '/configuracoes/sincronizacao',
  '/configuracoes/conflitos',
];

const deslizam = (page: Page) =>
  page.evaluate(() => {
    const achados: string[] = [];
    const se = document.scrollingElement as Element;
    if (se.scrollWidth > se.clientWidth) achados.push(`página ${se.scrollWidth}>${se.clientWidth}`);
    for (const el of document.querySelectorAll('body *')) {
      // A fileira de abas do menu é a única que rola para o lado, de propósito (31/10).
      if (el.closest('.abas-alto')) continue;
      const x = getComputedStyle(el).overflowX;
      if ((x === 'auto' || x === 'scroll') && el.scrollWidth > el.clientWidth + 2)
        achados.push(`rola: ${el.tagName}.${String(el.className).slice(0, 60)}`);
    }
    return [...new Set(achados)].slice(0, 8);
  });

for (const largura of [390, 360]) {
  test(`${largura} px: nada desliza para o lado em nenhuma seção nem aba da ficha`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'celular-chromium', 'Só no celular.');
    test.setTimeout(240_000);
    await page.setViewportSize({ width: largura, height: 800 });
    await usarExemplo(page);

    const achados: Record<string, string[]> = {};
    for (const rota of ROTAS) {
      await page.goto(`/#${rota}`);
      await page.waitForTimeout(700);
      const l = await deslizam(page);
      if (l.length) achados[rota] = l;
    }

    await page.goto('/#/pacientes');
    await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').first().click();
    const abas = page.getByRole('tablist', { name: 'Seções da ficha' }).getByRole('tab');
    await expect(abas.first()).toBeVisible();
    const total = await abas.count();
    for (let i = 0; i < total; i++) {
      const nome = (await abas.nth(i).innerText()).trim();
      await abas.nth(i).click();
      await page.waitForTimeout(700);
      const l = await deslizam(page);
      if (l.length) achados[`ficha: ${nome}`] = l;
    }
    expect(achados).toEqual({});
  });
}
