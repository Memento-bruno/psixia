// Tipos de paciente e convênios (pedido do Bruno, 28/10): cadastrar a plataforma com mensalidade e
// desconto, ligar um paciente a ela e ver o custo de aquisição no Financeiro e no Painel.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test('cadastra plataforma, liga o paciente e o custo aparece no Financeiro', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Tipos de paciente e convênios/ }).click();

  // Os tipos que já vêm prontos.
  const tipos = page.getByRole('list', { name: 'Tipos de paciente' });
  for (const t of ['Particular', 'Convênio', 'Plataforma', 'Outro'])
    await expect(tipos.getByText(t, { exact: true })).toBeVisible();

  // Um tipo novo, com cadastro: ganha a sua seção.
  await page.getByLabel('Novo tipo').fill('Empresa parceira');
  await page.getByLabel(/Tem convênios ou plataformas/).check();
  await page.getByRole('button', { name: 'Adicionar' }).click();
  await expect(page.getByRole('region', { name: 'Empresa parceira' })).toBeVisible();

  const plataformas = page.getByRole('region', { name: 'Plataformas' });
  await plataformas.getByRole('button', { name: 'Cadastrar' }).click();
  await plataformas.getByLabel('Nome').fill('Plataforma Inventada');
  await plataformas.getByLabel('Mensalidade (R$)').fill('100,00');
  await plataformas.getByLabel('Desconto sobre a sessão (%)').fill('10');
  await plataformas.getByLabel('Desde').fill('2020-01-01');
  await plataformas.getByRole('button', { name: 'Salvar' }).click();
  await expect(plataformas).toContainText('R$ 100,00 por mês · 10% de cada sessão');

  // Na ficha: Atendimento > Tipo de paciente e qual plataforma.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: /Mariana Duarte/ }).click();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  await page.getByRole('button', { name: 'Editar Atendimento' }).click();
  await page.getByLabel('Tipo de paciente').selectOption({ label: 'Plataforma' });
  await page.getByLabel('Qual plataforma').selectOption({ label: 'Plataforma Inventada' });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Plataforma · Plataforma Inventada')).toBeVisible();

  // Na sessão nova, "Tipo de atendimento" vem com a plataforma do paciente e pode mudar só nela.
  await page.getByRole('tab', { name: /Atendimento/ }).click();
  const origem = page.getByLabel('Tipo de atendimento');
  await expect(origem.locator('option:checked')).toHaveText('Plataforma · Plataforma Inventada');
  await origem.selectOption({ label: 'Particular' });
  await page.getByLabel('Data').fill('2026-01-05');
  await page.getByLabel('Valor').fill('150');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(page.getByText('Sessão registrada.')).toBeVisible();
  // A próxima sessão volta ao do paciente.
  await expect(origem.locator('option:checked')).toHaveText('Plataforma · Plataforma Inventada');

  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await expect(page.getByRole('group', { name: 'Números do financeiro' })).toContainText(
    'Custo de aquisição',
  );
  await expect(page.getByRole('group', { name: 'Números do financeiro' })).toContainText(
    'Faturado líquido',
  );
  await expect(page.getByText(/Convênios e plataformas em/)).toBeVisible();
  // No computador é tabela; no celular, lista.
  await expect(
    page
      .getByRole('cell', { name: /Plataforma Inventada/ })
      .or(
        page
          .getByRole('list', { name: 'Convênios e plataformas' })
          .getByRole('listitem')
          .filter({ hasText: 'Plataforma Inventada' }),
      ),
  ).toBeVisible();

  // Com paciente ligado, a plataforma não se apaga: o certo é dizer até quando valeu.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Tipos de paciente e convênios/ }).click();
  await page.getByRole('button', { name: 'Apagar Plataforma Inventada' }).click();
  await expect(page.getByRole('alert')).toContainText('1 paciente está ligado');
});

test('o tipo de atendimento aparece na sessão mesmo sem convênio cadastrado', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  const tipo = page.getByLabel('Tipo de atendimento');
  await expect(tipo.locator('option:checked')).toHaveText('Particular');
  await expect(tipo.locator('option')).toHaveText([
    'Particular',
    'Convênio',
    'Plataforma',
    'Outro',
  ]);
});
