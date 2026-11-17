import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

async function dadosProfissionais(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
}

test('modelos de documento: recibo com texto próprio e um atestado novo emitido da ficha', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await usarExemplo(page);
  await dadosProfissionais(page);
  await page.getByRole('link', { name: /Modelos de documento/ }).click();
  await expect(page.getByRole('list', { name: 'Modelos de documento' })).toContainText(
    'texto padrão do Psixia',
  );

  // Recibo: troca "psicólogo(a)" por "psicóloga" e vê na prévia.
  await page.getByRole('link', { name: /^Recibo/ }).click();
  const texto = page.getByRole('textbox', { name: 'Texto', exact: true });
  await texto.fill((await texto.inputValue()).replace('psicólogo(a)', 'psicóloga'));
  await expect(page.getByRole('region', { name: 'Prévia' })).toContainText(
    'Eu, Joana Inventada Araújo, psicóloga, CRP 06/123456',
  );
  await page.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(page.getByText('Modelo salvo.')).toBeVisible();
  await expect(page.getByText('Texto seu · versão 1')).toBeVisible();

  // Campo com erro de digitação não salva.
  await texto.fill(`${await texto.inputValue()} {pacinte}`);
  await page.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(page.getByRole('alert')).toContainText('{pacinte}');

  // Atestado novo, com campo posto pelo botão.
  await page.getByRole('link', { name: 'Modelos de documento' }).click();
  await page.getByRole('link', { name: 'Novo modelo' }).click();
  await page.getByLabel('Nome do modelo').fill('Atestado');
  await page.getByLabel('Título no papel').fill('Atestado psicológico');
  await page.getByRole('textbox', { name: 'Texto', exact: true }).fill('Atesto que ');
  await page
    .getByRole('group', { name: 'Campos' })
    .getByRole('button', { name: 'Nome do paciente' })
    .click();
  await page.getByRole('textbox', { name: 'Texto', exact: true }).press('End');
  await page
    .getByRole('textbox', { name: 'Texto', exact: true })
    .pressSequentially(' está em acompanhamento.');
  await expect(page.getByRole('textbox', { name: 'Texto', exact: true })).toHaveValue(
    'Atesto que {paciente} está em acompanhamento.',
  );
  // Parágrafo novo (linha em branco) também sai no PDF.
  await page
    .getByRole('textbox', { name: 'Texto', exact: true })
    .pressSequentially('\n\nPara os devidos fins.');
  await page.getByRole('button', { name: 'Salvar modelo' }).click();
  await expect(page.getByText('Versão 1')).toBeVisible();

  // Emitir da ficha.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Documentos' }).click();
  await page.getByRole('button', { name: /^Atestado/ }).click();
  const outros = page.getByRole('region', { name: 'Atestado' });
  await expect(outros.getByText(/Documento nº 2026-0001 pronto/)).toBeVisible({ timeout: 60_000 });
  const baixando = page.waitForEvent('download');
  await outros.getByRole('button', { name: 'Abrir o PDF' }).click();
  expect((await baixando).suggestedFilename()).toMatch(/^Atestado 2026-0001 P\d+\.pdf$/);

  // Fica na lista dos emitidos e baixa o mesmo PDF de novo.
  const emitidos = page.getByRole('list', { name: 'Documentos emitidos' });
  await expect(emitidos.getByRole('listitem')).toHaveCount(1);
  const deNovo = page.waitForEvent('download');
  await emitidos.getByRole('button', { name: /Baixar de novo/ }).click();
  expect((await deNovo).suggestedFilename()).toMatch(/2026-0001\.pdf$/);
});
