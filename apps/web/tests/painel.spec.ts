import { expect, test } from '@playwright/test';
import { desbloquear, nav, usarExemplo } from './apoio';

test('painel: o filtro vale para todos os widgets e os gráficos mostram o ano todo', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Início' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  // Sem filtro de paciente no painel (pedido do Bruno): a ficha do paciente mostra isso.
  await expect(page.getByLabel('Paciente', { exact: true })).toHaveCount(0);
  // O gráfico das sessões começa fora do painel: entra pelo + ao lado dos filtros.
  await page.getByRole('button', { name: 'Adicionar ao painel' }).click();
  await page.getByRole('button', { name: 'Adicionar Gráfico das sessões' }).click();
  await page.getByRole('button', { name: 'Fechar' }).click();
  const sessoes = painel.getByRole('group', { name: 'Sessões', exact: true });
  const valor = sessoes.locator('span').nth(1);
  expect(Number(await valor.textContent())).toBeGreaterThan(0);

  // Um mês no filtro: o card mostra o mês, e o gráfico continua com os 12 meses.
  await page.getByLabel('Mês', { exact: true }).selectOption('03');
  const grafico = painel.getByRole('img', { name: /Sessões por mês/ });
  await expect(grafico).toHaveAttribute('aria-label', /dezembro de/);
  const rotulo = (await grafico.getAttribute('aria-label')) ?? '';
  const marco = /março de \d{4} (\d+) sess/.exec(rotulo)?.[1] ?? '0';
  await expect.poll(async () => Number(await valor.textContent())).toBe(Number(marco));
  await expect(painel.getByRole('img', { name: /^Receita mensal:/ })).toHaveAttribute(
    'aria-label',
    /janeiro de .*dezembro de/,
  );

  await page.getByLabel('Ano', { exact: true }).selectOption('');
  await expect(painel.getByRole('img', { name: /Sessões por ano/ })).toBeVisible();
  // Comparar sem ano volta para o ano de hoje.
  await page.getByRole('radio', { name: 'Mês', exact: true }).click();
  await expect(page.getByLabel('Ano', { exact: true })).toHaveValue(
    String(new Date().getFullYear()),
  );
});

test('painel: comparação em botões, previsão, trimestre e risco de abandono', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Início' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  // Padrão: o ano de hoje contra o ano anterior até o mesmo dia.
  await expect(page.getByRole('radio', { name: /^Ano( \(até|$)/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(painel.getByRole('group', { name: 'Recebido' })).toContainText(/vs\. \d{4} até/);
  await expect(painel.getByRole('img', { name: /^Receita mensal:/ })).toBeVisible();
  const receita = painel.getByRole('group', { name: 'Receita mensal e previsão' });
  await expect(receita).toContainText('Pior cenário');
  // Modelo estatístico (04/12): explicação na legenda e previsão 12 meses à frente.
  await expect(receita).toContainText('Holt-Winters');
  await expect(receita).toContainText('8 em cada 10 meses caem entre o pior e o melhor');
  const anoSeguinte = String(new Date().getFullYear() + 1);
  await expect(
    page.getByLabel('Ano', { exact: true }).locator(`option[value="${anoSeguinte}"]`),
  ).toHaveCount(1);
  await expect(painel.getByRole('group', { name: 'Aniversários', exact: true })).toBeVisible();
  await expect(painel.getByRole('group', { name: 'Devendo', exact: true })).toBeVisible();
  await expect(painel.getByRole('group', { name: 'Risco de abandono' })).toBeVisible();

  const cardSessoes = painel.getByRole('group', { name: 'Sessões', exact: true });
  await page.getByLabel('Mês', { exact: true }).selectOption('T1');
  await expect(page.getByRole('radio', { name: 'Trimestre', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(cardSessoes).toContainText(/vs\. 4º tri\/\d{4}/);
  await page.getByRole('radio', { name: /Mesmo período de/ }).click();
  await expect(cardSessoes).toContainText(/vs\. 1º tri\/\d{4}/);
  // Do trimestre para o mês: fica no último mês do trimestre que já começou.
  await page.getByRole('radio', { name: 'Trimestre anterior' }).click();
  await page.getByRole('radio', { name: 'Mês', exact: true }).click();
  await expect(page.getByLabel('Mês', { exact: true })).toHaveValue('03');
  await expect(cardSessoes).toContainText(/vs\. fev\/\d{4}/);
  await page.getByRole('radio', { name: 'Não' }).click();
  await expect(cardSessoes).not.toContainText('vs.');
});

test('atalhos no alto: novo paciente e nova sessão de qualquer tela', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Nova sessão', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: 'Escolher o paciente' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('carlos');
  await dialogo.getByRole('button', { name: /Carlos Eduardo Nunes/ }).click();
  await expect(page).toHaveURL(/sessoes\/nova/);
  await page.getByRole('link', { name: 'Novo paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Novo paciente' })).toBeVisible();
});

test('painel: arrumar remove, move, adiciona e a arrumação continua depois de bloquear', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Início' }).click();
  const painel = page.getByRole('region', { name: 'Painel do consultório' });
  // Os números ficam numa linha própria, no alto; gráficos e listas, embaixo.
  const ordem = (numeros: boolean) =>
    painel
      .locator('[data-widget]')
      .evaluateAll(
        (els, n) =>
          els
            .filter((e) => !!e.closest('[aria-label="Números principais"]') === n)
            .map((e) => e.getAttribute('data-widget')),
        numeros,
      );

  await page.getByRole('button', { name: 'Arrumar o painel' }).click();
  await page.getByRole('button', { name: 'Remover Valor médio pago' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Mover Sessões para antes' }).click();
  await expect
    .poll(async () => (await ordem(true)).slice(0, 4))
    .toEqual(['recebido', 'sessoes', 'aReceber', 'presenca']);

  // Arrastar a nuvem pela alça para cima do primeiro gráfico.
  const alca = page.getByRole('button', { name: 'Arrastar Palavras mais frequentes' });
  const destino = painel.getByRole('group', { name: 'Receita mensal e previsão', exact: true });
  await alca.scrollIntoViewIfNeeded();
  const a = await alca.boundingBox();
  await page.mouse.move((a?.x ?? 0) + 5, (a?.y ?? 0) + 5);
  await page.mouse.down();
  await destino.scrollIntoViewIfNeeded();
  const d = await destino.boundingBox();
  await page.mouse.move((d?.x ?? 0) + 10, (d?.y ?? 0) + 20, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await ordem(false))[0]).toBe('nuvem');

  // Mudar a largura: pelos botões e puxando a borda direita.
  const nuvem = painel.getByRole('group', { name: 'Palavras mais frequentes' });
  const antes = (await nuvem.boundingBox())?.width ?? 0;
  await page.getByRole('button', { name: 'Aumentar Palavras mais frequentes' }).click();
  await expect
    .poll(async () => (await nuvem.boundingBox())?.width ?? 0)
    .toBeGreaterThanOrEqual(antes);
  // No celular a grade tem 2 colunas e tudo ocupa a linha: puxar a borda só muda no computador.
  if (!test.info().project.name.startsWith('celular')) {
    const borda = page.getByRole('button', { name: 'Redimensionar Palavras mais frequentes' });
    await borda.scrollIntoViewIfNeeded();
    const b = await borda.boundingBox();
    const g = await painel.boundingBox();
    await page.mouse.move((b?.x ?? 0) + 4, (b?.y ?? 0) + 10);
    await page.mouse.down();
    await page.mouse.move((g?.x ?? 0) + 40, (b?.y ?? 0) + 10, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => (await nuvem.boundingBox())?.width ?? 0)
      .toBeLessThan((g?.width ?? 0) * 0.6);
  }
  await page.getByRole('button', { name: 'Arrumar o painel' }).click();
  await page.getByRole('button', { name: 'Adicionar ao painel' }).click();
  await page.getByRole('button', { name: 'Adicionar Faturado', exact: true }).click();
  await expect(painel.getByRole('group', { name: 'Faturado' })).toBeVisible();
  await expect.poll(async () => (await ordem(true)).at(-1)).toBe('faturado');

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await desbloquear(page, 'Configurações');
  await nav(page).getByRole('link', { name: 'Início' }).click();
  await expect
    .poll(async () => [(await ordem(false))[0], ...(await ordem(true)).slice(0, 2)])
    .toEqual(['nuvem', 'recebido', 'sessoes']);
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toHaveCount(0);
  await expect(painel.getByRole('group', { name: 'Faturado' })).toBeVisible();

  await page.getByRole('button', { name: 'Adicionar ao painel' }).click();
  await page.getByRole('button', { name: 'Voltar ao painel padrão' }).click();
  await expect(painel.getByRole('group', { name: 'Valor médio pago' })).toBeVisible();
  await expect(painel.getByRole('group', { name: 'Faturado' })).toHaveCount(0);
});
