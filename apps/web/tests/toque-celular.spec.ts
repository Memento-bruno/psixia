import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp, nav } from './apoio';

// Item 10 da análise de usabilidade (aprovado pelo Bruno, 06/11): no celular, tudo o que se toca
// tem pelo menos 44 × 44 px (o mínimo confortável para o dedo; Veio e Faltou, lado a lado, eram
// 34 px). Links no meio de um texto corrido ficam de fora: crescem com a linha.
const MINIMO = 44;

/** Os controles visíveis menores que 44 px, com o nome e a medida, para a mensagem do teste. */
function pequenos(page: Page) {
  return page.evaluate((minimo) => {
    const achados: string[] = [];
    const seletor =
      'button, a[href], select, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]), textarea, [role=tab], [role=button], summary';
    for (const el of document.querySelectorAll<HTMLElement>(seletor)) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const estilo = getComputedStyle(el);
      if (estilo.visibility === 'hidden' || estilo.pointerEvents === 'none') continue;
      if (el.closest('[aria-hidden="true"], [inert]')) continue;
      // Link dentro de um parágrafo: é texto, segue a altura da linha.
      if (estilo.display === 'inline') continue;
      // A área de toque pode ser maior que o desenho: um ::before invisível por fora (.alvo-toque,
      // o ⓘ). Vale a caixa somada a ele.
      let { width: largura, height: altura } = r;
      const antes = getComputedStyle(el, '::before');
      if (antes.content !== 'none' && antes.position === 'absolute') {
        const px = (v: string) => (v.endsWith('px') ? Number.parseFloat(v) : 0);
        largura = Math.max(largura, r.width - px(antes.left) - px(antes.right));
        altura = Math.max(altura, r.height - px(antes.top) - px(antes.bottom));
      }
      if (altura + 0.5 < minimo || largura + 0.5 < minimo) {
        const nome = (
          el.getAttribute('aria-label') ||
          el.textContent ||
          el.getAttribute('placeholder') ||
          el.tagName
        )
          .trim()
          .replace(/\s+/g, ' ')
          .slice(0, 40);
        achados.push(`${nome} (${Math.round(largura)}×${Math.round(altura)})`);
      }
    }
    return [...new Set(achados)];
  }, MINIMO);
}

test('celular: botões, abas e campos têm pelo menos 44 px para o dedo', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Só no celular.');
  test.setTimeout(120_000);
  await entrarNoApp(page);
  const achados: Record<string, string[]> = {};
  const medir = async (onde: string) => {
    await page.waitForTimeout(1200);
    // Nada pode passar da borda da tela: no celular isso afasta o zoom e a barra fixa de baixo
    // deixa de receber o toque (06/11). O app corta o excesso (overflow-x: clip), então aqui se
    // procura o elemento que passa, e não a largura da página.
    const passam = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const fora: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.right <= vw + 1) continue;
        // Dentro de algo que rola ou corta de propósito (exceto o corte geral do app).
        let pai = el.parentElement;
        let dentro = false;
        while (pai && pai !== document.body) {
          const x = getComputedStyle(pai).overflowX;
          if (x !== 'visible' && !pai.classList.contains('max-md:overflow-x-clip')) dentro = true;
          pai = pai.parentElement;
        }
        if (!dentro) fora.push(`${el.tagName} ${(el.textContent || '').trim().slice(0, 40)}`);
      }
      return fora.slice(0, 5);
    });
    expect(passam, `passa da borda em ${onde}`).toEqual([]);
    const lista = await pequenos(page);
    if (lista.length) achados[onde] = lista;
  };

  // A primeira tela, ainda sem pacientes.
  await medir('primeira tela');
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();

  await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').first().click();
  const abas = page.getByRole('tablist', { name: 'Seções da ficha' });
  await expect(abas).toBeVisible();
  for (const aba of await abas.getByRole('tab').allInnerTexts()) {
    await abas.getByRole('tab', { name: aba.trim() }).click();
    await medir(`ficha › ${aba.trim()}`);
  }

  for (const tela of [
    'Início',
    'Agenda',
    'Pacientes',
    'Campanhas',
    'Financeiro',
    'Configurações',
  ]) {
    await nav(page).getByRole('link', { name: tela, exact: true }).click();
    await medir(tela);
  }

  expect(achados).toEqual({});
});
