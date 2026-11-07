// Perfil no Google (briefing 2, 06/11): o assistente em Campanhas monta os textos com os dados
// profissionais, confere as regras de publicidade e guarda o que a psicóloga revisou. A IA do
// aparelho é de mentira (o Chromium dos testes não traz o Gemini Nano). Só dados INVENTADOS.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test('Perfil no Google: textos para copiar, conferência do CFP, IA e checklist de fotos', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () =>
          '"Joana Inventada Araújo, CRP 06/123456. Atendimento com hora marcada. Primeira sessão grátis."',
        destroy() {},
      }),
    };
  });
  await usarExemplo(page);

  // Sem os dados profissionais, o assistente avisa o que falta.
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await page.getByRole('link', { name: 'Perfil no Google' }).click();
  await expect(page.getByRole('heading', { name: 'Perfil no Google', level: 1 })).toBeVisible();
  await expect(page.getByText(/Falta seu nome, o CRP, a cidade/)).toBeVisible();

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByLabel('Cidade').fill('São Paulo');
  await page.getByLabel('UF').fill('SP');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await page.getByRole('link', { name: 'Perfil no Google' }).click();
  await expect(page.getByText(/Falta seu nome/)).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Abrir o Perfil da Empresa no Google' }),
  ).toHaveAttribute('href', 'https://business.google.com/create');
  await expect(page.getByRole('region', { name: 'Nome de exibição' })).toContainText(
    'Joana Inventada Araújo',
  );
  await expect(page.getByRole('region', { name: 'Categoria principal' })).toContainText(
    'Psicólogo',
  );

  // Como atende: entra na descrição, que passa na conferência.
  await page.getByRole('radio', { name: 'Os dois' }).click();
  await page.getByRole('checkbox', { name: 'Psicoterapia online' }).check();
  await page.getByLabel('Público e temas (opcional)').fill('adultos, ansiedade e luto');
  await page.getByLabel('Público e temas (opcional)').blur();
  const descricao = page.getByRole('region', { name: 'Descrição' });
  const texto = descricao.getByLabel('Texto da descrição');
  await expect(texto).toHaveValue(/Joana Inventada Araújo, psicóloga clínica, CRP 06\/123456\./);
  await expect(texto).toHaveValue(/presencial em São Paulo\/SP e online/);
  await expect(texto).toHaveValue(/Público e temas: adultos, ansiedade e luto\./);
  await expect(texto).toHaveValue(/Serviços: psicoterapia online\./);
  await expect(descricao.getByRole('status')).toHaveText(
    'Nenhum problema encontrado nas regras de publicidade.',
  );
  await expect(page.getByRole('region', { name: 'Serviços' })).toContainText('Psicoterapia online');
  await descricao.getByRole('button', { name: 'Copiar: Descrição' }).click();
  await expect(descricao.getByRole('button', { name: 'Copiar: Descrição' })).toContainText(
    'Copiado',
  );

  // A IA sugere; a conferência aponta o preço e ela corrige à mão.
  await descricao.getByRole('button', { name: 'Sugerir com IA' }).click();
  await expect(texto).toHaveValue(
    'Joana Inventada Araújo, CRP 06/123456. Atendimento com hora marcada. Primeira sessão grátis.',
  );
  await expect(descricao.getByRole('list', { name: 'Pontos a revisar' })).toContainText(
    'Preço, desconto ou promoção',
  );
  await texto.fill('Joana Inventada Araújo, CRP 06/123456. Atendimento com hora marcada.');
  await texto.blur();
  await expect(descricao.getByRole('status')).toBeVisible();

  // Fotos: o checklist conta o que já foi feito.
  const fotos = page.getByRole('region', { name: 'Fotos' });
  await expect(fotos).toContainText('0 de 6');
  await fotos.getByRole('checkbox', { name: /Sua foto profissional/ }).check();
  await expect(fotos).toContainText('1 de 6');
  await expect(page.getByRole('region', { name: 'Endereço' })).toContainText(
    'É o endereço da sua casa?',
  );

  // No celular nada passa da largura da tela.
  const largura = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(largura).toBeLessThanOrEqual(0);

  // Tudo fica guardado no banco.
  await page.reload();
  // Com a máquina carregada, a aba antiga pode demorar a soltar o banco: o app pede para tentar de novo.
  const campo = page.getByLabel('Texto da descrição');
  const tentar = page.getByRole('button', { name: 'Tentar de novo' });
  await expect(campo.or(tentar)).toBeVisible({ timeout: 20_000 });
  if (await tentar.isVisible()) await tentar.click();
  await expect(campo).toHaveValue(
    'Joana Inventada Araújo, CRP 06/123456. Atendimento com hora marcada.',
    { timeout: 20_000 },
  );
  await expect(page.getByRole('radio', { name: 'Os dois' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByLabel('Público e temas (opcional)')).toHaveValue(
    'adultos, ansiedade e luto',
  );
  await expect(page.getByRole('region', { name: 'Fotos' })).toContainText('1 de 6');
  // Voltar ao texto do Psixia.
  await page.getByRole('button', { name: 'Voltar ao texto do Psixia' }).click();
  await expect(page.getByLabel('Texto da descrição')).toHaveValue(/psicóloga clínica/);
});
