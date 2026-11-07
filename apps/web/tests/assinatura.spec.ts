// Assinatura gov.br assistida (06/11/2026): baixar o PDF e abrir o assinador, anexar o PDF assinado
// (escolhendo ou arrastando), conferência no aparelho, selo com o nome e a data, baixar o assinado
// no lugar do documento e tirar. O assinador do gov.br é de mentira (rota local). Os PDFs assinados
// são INVENTADOS (scripts/gerar-pdf-assinado-teste.ts): autoridades e pessoas de mentira.
import { readFileSync } from 'node:fs';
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

test('assinar no gov.br: baixa e abre o assinador, confere o PDF anexado e mostra o selo', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await context.route('https://assinador.iti.br/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>Assinador inventado</title>' }),
  );
  await usarExemplo(page);
  await dadosProfissionais(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Documentos' }).click();

  await page.getByRole('button', { name: /^Contrato e termos/ }).click();
  await page.getByRole('button', { name: 'Gerar o PDF para assinar' }).click();
  await expect(page.getByText(/Documento nº 2026-0001 pronto/)).toBeVisible({ timeout: 60_000 });

  const contrato = page
    .getByRole('list', { name: 'Documentos emitidos' })
    .getByRole('listitem')
    .filter({ hasText: 'Contrato' })
    .first();

  // "Assinar no gov.br": o PDF é baixado e o assinador abre em outra aba.
  const aba = context.waitForEvent('page');
  const baixado = page.waitForEvent('download');
  await contrato.getByRole('button', { name: 'Assinar no gov.br' }).click();
  await (await aba).waitForURL(/assinador\.iti\.br/);
  expect((await baixado).suggestedFilename()).toMatch(/^Contrato.*2026-0001\.pdf$/);
  await page.bringToFront();
  const painel = contrato.getByRole('region', { name: /^Assinatura de Contrato/ });
  await expect(painel).toContainText('Entre com a conta gov.br');

  // PDF sem assinatura: não aceita e diz por quê.
  await painel.getByLabel(/^Anexar o PDF assinado de/).setInputFiles({
    name: 'sem-assinatura.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n% PDF inventado sem assinatura\n'),
  });
  await expect(painel.getByRole('alert')).toContainText('não tem assinatura digital');

  // PDF assinado (escolhendo o arquivo): selo com o nome e a data.
  await painel
    .getByLabel(/^Anexar o PDF assinado de/)
    .setInputFiles('tests/arquivos/assinado-govbr-inventado.pdf');
  await expect(contrato).toContainText(
    'Assinado no gov.br por Joana Inventada Araújo em 06/11/2026',
  );

  // O assinado fica no lugar do documento: é ele que o botão de baixar entrega.
  const assinado = page.waitForEvent('download');
  await contrato.getByRole('button', { name: /^Baixar o PDF assinado de Contrato/ }).click();
  expect((await assinado).suggestedFilename()).toMatch(/assinado\.pdf$/);

  // Trocar arrastando o PDF que o paciente também assinou (o painel continua aberto).
  const b64 = readFileSync('tests/arquivos/assinado-duas-pessoas-inventado.pdf').toString('base64');
  const arrastado = await page.evaluateHandle((b) => {
    const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], 'contrato-assinado.pdf', { type: 'application/pdf' }));
    return dt;
  }, b64);
  await painel
    .getByText('Arraste o PDF assinado para cá ou')
    .dispatchEvent('drop', { dataTransfer: arrastado });
  await expect(contrato).toContainText(
    'Assinado digitalmente por Joana Inventada Araújo e Paciente Inventado de Souza',
  );

  // Tirar o PDF assinado: volta o botão de assinar.
  await painel.getByRole('button', { name: 'Tirar o PDF assinado' }).click();
  await expect(contrato.getByRole('button', { name: 'Assinar no gov.br' })).toBeVisible();
  await expect(contrato).not.toContainText('Assinado digitalmente');
});
