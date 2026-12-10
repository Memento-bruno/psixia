// Financeiro › Despesas e impostos (grupo B, 06/11/2026): livro-caixa com comprovante e rateio,
// recorrentes, prévia do Carnê-Leão, obrigações e CRP, sala sublocada, simulador PF x PJ, formação e
// o pacote do contador. Dados INVENTADOS, no banco de exemplo.
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const PDF = {
  name: 'recibo-inventado.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n% comprovante inventado\n'),
};

async function abrirDespesas(page: Page) {
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('link', { name: /Despesas e impostos/ }).click();
  await expect(page.getByRole('heading', { name: 'Despesas e impostos', level: 1 })).toBeVisible();
}

/** Nada desliza para o lado (celular). */
async function semRolarDeLado(page: Page) {
  const largo = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(largo).toBeLessThanOrEqual(1);
}

test('livro-caixa: despesa com rateio e comprovante, recorrente no mês seguinte', async ({
  page,
}) => {
  await usarExemplo(page);
  await abrirDespesas(page);
  await page.getByLabel('Mês', { exact: true }).fill('2026-03');

  await page.getByRole('button', { name: 'Nova despesa' }).click();
  const form = page.getByRole('form', { name: 'Nova despesa' });
  await form.getByLabel('Data do pagamento').fill('2026-03-05');
  await form.getByLabel('Valor (R$)').fill('1.500,00');
  await form.getByLabel('Categoria').selectOption({ label: 'Condomínio' });
  await form.getByLabel('Descrição').fill('Condomínio inventado');
  await form.getByLabel('Parte do consultório', { exact: true }).selectOption({ label: '1/5' });
  await form.getByLabel('Repete todo mês').check();
  await form.getByLabel('Comprovante (foto ou PDF)').setInputFiles(PDF);
  await expect(form.getByText('recibo-inventado.pdf')).toBeVisible();
  await form.getByRole('button', { name: 'Salvar' }).click();

  const lista = page.getByRole('list', { name: 'Despesas de março de 2026' });
  await expect(lista).toContainText('Condomínio: Condomínio inventado');
  await expect(lista).toContainText('dedutível (1/5: R$ 300,00)');
  await expect(lista).toContainText('todo mês');
  await expect(lista.getByRole('button', { name: /Abrir o comprovante/ })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Resumo do mês' })).toContainText('R$ 300,00');

  // Não dedutível: a categoria já sugere.
  await page.getByRole('button', { name: 'Nova despesa' }).click();
  await form.getByLabel('Valor (R$)').fill('2.000');
  await form.getByLabel('Categoria').selectOption({ label: 'Equipamentos e móveis' });
  await expect(form.getByLabel('Dedutível no livro-caixa')).not.toBeChecked();
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(lista).toContainText('não dedutível');

  // O comprovante abre (baixa no computador).
  if (!test.info().project.name.includes('celular')) {
    const baixa = page.waitForEvent('download');
    await lista.getByRole('button', { name: /Abrir o comprovante/ }).click();
    expect((await baixa).suggestedFilename()).toMatch(/\.pdf$/);
  }

  // Abril: oferece lançar a recorrente.
  await page.getByLabel('Mês', { exact: true }).fill('2026-04');
  await page.getByRole('button', { name: 'Lançar a despesa' }).click();
  await expect(page.getByRole('status')).toContainText('1 despesa lançada em abril de 2026');
  await expect(page.getByRole('list', { name: 'Despesas de abril de 2026' })).toContainText(
    '05/04/2026',
  );
  await semRolarDeLado(page);
});

test('Carnê-Leão, obrigações, sala, simulador, formação e pacote do contador', async ({ page }) => {
  await usarExemplo(page);
  await abrirDespesas(page);

  // Prévia do Carnê-Leão: sempre estimativa no ⓘ.
  await page.getByRole('tab', { name: 'Carnê-Leão' }).click();
  await expect(page.getByRole('group', { name: 'Prévia do mês' })).toContainText(
    'DARF 0190 estimado',
  );
  await expect(page.getByRole('button', { name: /Sobre: Carnê-Leão de/ })).toBeAttached();
  await expect(page.getByText(/Estimativa feita pelo Psixia/).first()).toBeAttached();
  await semRolarDeLado(page);

  // Obrigações: CRP em 5 parcelas.
  await page.getByRole('tab', { name: 'Obrigações' }).click();
  await expect(page.getByRole('list', { name: 'Vencimentos' })).toContainText('DARF do Carnê-Leão');
  const crp = page.getByRole('region', { name: 'Anuidade do CRP' });
  await crp.getByLabel('Valor da anuidade (R$)').fill('600,00');
  await crp.getByLabel('Parcelas').selectOption('5');
  await crp.getByLabel('Primeira parcela vence em').fill('2026-02-10');
  await crp.getByRole('button', { name: 'Salvar' }).click();
  await expect(crp.getByRole('status')).toHaveText('Salvo.');
  await expect(page.getByRole('list', { name: 'Vencimentos' })).toContainText('parcela 1 de 5');
  await semRolarDeLado(page);

  // Sala sublocada por hora: o custo do mês vem das sessões presenciais.
  await page.getByRole('tab', { name: 'Sala' }).click();
  await page.getByLabel('Atendo em sala sublocada').check();
  await page.getByLabel('Valor da hora (R$)').fill('30,00');
  await page.getByLabel('Nome da sala').fill('Sala inventada');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('group', { name: 'Custo da sala' })).toContainText(
    'Sessões presenciais',
  );
  await semRolarDeLado(page);

  // Simulador PF x PJ: quatro cenários, estimativa; em 2027, a CBS.
  await page.getByRole('tab', { name: 'PF ou PJ' }).click();
  await page.getByLabel('Recebido por mês (R$)').fill('10.000,00');
  const cenarios = page.getByRole('list', { name: 'Cenários' });
  await expect(cenarios.getByRole('listitem')).toHaveCount(4);
  await expect(cenarios).toContainText('Anexo III');
  await expect(cenarios).toContainText('Anexo V');
  await expect(cenarios).toContainText('Lucro Presumido');
  await page.getByLabel('Regras de').selectOption({ index: 1 });
  await expect(
    cenarios.getByRole('listitem', { name: 'Pessoa física (Carnê-Leão)' }),
  ).toContainText('CBS e IBS');
  await semRolarDeLado(page);

  // Formação: o gasto da supervisão vira despesa.
  await page.getByRole('tab', { name: 'Formação' }).click();
  await page.getByRole('button', { name: 'Registrar' }).click();
  const f = page.getByRole('form', { name: 'Registrar formação' });
  await f.getByLabel('Data').fill(`${new Date().getFullYear()}-01-20`);
  await f.getByLabel('O quê').fill('Supervisão clínica');
  await f.getByLabel('Supervisora ou instituição').fill('Supervisora Inventada');
  await f.getByLabel('Horas').fill('2');
  await f.getByLabel('Valor pago (R$)').fill('250,00');
  await f.getByLabel('Certificado (foto ou PDF)').setInputFiles(PDF);
  await f.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('group', { name: 'Resumo da formação' })).toContainText('2');
  await expect(page.getByRole('list', { name: /Formação em/ })).toContainText(
    'Supervisora Inventada',
  );
  await page.getByRole('tab', { name: 'Livro-caixa' }).click();
  await page.getByLabel('Mês', { exact: true }).fill(`${new Date().getFullYear()}-01`);
  await expect(page.getByRole('list', { name: /Despesas de janeiro/ })).toContainText(
    'Supervisão: Supervisão clínica · Supervisora Inventada',
  );

  // Pacote do contador: o .zip sai do aparelho.
  await page.getByRole('tab', { name: 'Contador' }).click();
  await page.getByLabel('Período').selectOption('');
  if (!test.info().project.name.includes('celular')) {
    const baixa = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Baixar o pacote' }).click();
    expect((await baixa).suggestedFilename()).toMatch(/^Psixia contador \d{4}\.zip$/);
    await expect(page.getByRole('status')).toContainText('Pronto');
  }
  await semRolarDeLado(page);
});

test('vencimentos aparecem na Agenda (visão do mês)', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Mês' }).click();
  const faixa = page.getByRole('region', { name: 'Vencimentos nestes dias' });
  await expect(faixa).toContainText('DARF do Carnê-Leão');
  await faixa.getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: 'Despesas e impostos', level: 1 })).toBeVisible();
});

test('Configurações › Impostos: com CNPJ no Simples, a aba vira "Impostos" e os vencimentos mudam', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Impostos/ }).click();
  await expect(page.getByRole('heading', { name: 'Impostos', level: 1 })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Pessoa física/ })).toBeChecked();
  // Pessoa física: dependentes e ISS fixo.
  const det = page.getByRole('form', { name: 'Detalhes do cálculo' });
  await det.getByLabel('Dependentes no IR').fill('1');
  await det.getByLabel('ISS fixo por ano (R$)').fill('600,00');
  await det.getByRole('button', { name: 'Salvar' }).click();
  await expect(det.getByRole('status')).toHaveText('Salvo.');
  await semRolarDeLado(page);

  await abrirDespesas(page);
  await page.getByRole('tab', { name: 'Carnê-Leão' }).click();
  await expect(page.getByRole('region', { name: 'Outros tributos do mês' })).toContainText(
    'R$ 50,00',
  );

  // Simples Nacional.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Impostos/ }).click();
  await page.getByRole('radio', { name: /Simples Nacional/ }).check();
  await expect(page.getByRole('radio', { name: /Simples Nacional/ })).toBeChecked();
  await det.getByLabel('Pró-labore por mês (R$)').fill('3.000,00');
  await det.getByRole('button', { name: 'Salvar' }).click();
  await expect(det.getByRole('status')).toHaveText('Salvo.');

  await abrirDespesas(page);
  await page.getByRole('tab', { name: 'Impostos' }).click();
  await expect(page.getByRole('group', { name: 'Resumo da empresa' })).toContainText('Anexo');
  await expect(page.getByText(/DAS do Simples, Anexo/).first()).toBeVisible();
  await semRolarDeLado(page);
  await page.getByRole('tab', { name: 'Obrigações' }).click();
  await expect(page.getByRole('list', { name: 'Vencimentos' })).toContainText('DAS do Simples');
  await expect(page.getByRole('list', { name: 'Vencimentos' })).not.toContainText(
    'DARF do Carnê-Leão',
  );
});
