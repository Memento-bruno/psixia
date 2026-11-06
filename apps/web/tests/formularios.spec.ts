// Configurações › Formulários: a psicóloga monta os formulários e a ficha muda junto.
import { expect, type Page, test } from '@playwright/test';
import { cifrado, entrarNoApp, nav, usarExemplo } from './apoio';

async function abrirFormularios(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Formulários/ }).click();
  await expect(page.getByRole('heading', { name: 'Formulários', level: 1 })).toBeVisible();
}

async function abrirPaciente(page: Page, nome: RegExp) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: nome })
    .click();
}

test('arquiva uma pergunta do histórico e ela sai da ficha; restaurar traz de volta', async ({
  page,
}) => {
  await usarExemplo(page);
  await abrirFormularios(page);
  await page.getByRole('link', { name: /Histórico médico e psicológico/ }).click();
  await page.getByRole('button', { name: /^Sintomas/ }).click();
  await page.getByRole('button', { name: 'Arquivar', exact: true }).click();
  await expect(page.getByText('Pergunta arquivada.')).toBeVisible();

  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await expect(page.getByLabel('Acompanhamento Médico')).toBeVisible();
  await expect(page.getByLabel('Sintomas', { exact: true })).toHaveCount(0);

  await abrirFormularios(page);
  await page.getByRole('link', { name: /Histórico médico e psicológico/ }).click();
  await page.getByLabel(/Mostrar arquivados/).check();
  await page.getByRole('button', { name: /^Sintomas/ }).click();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByText('Pergunta restaurada.')).toBeVisible();
});

test('cria um formulário com escala e alerta, arrasta para reordenar e preenche na ficha', async ({
  page,
}) => {
  await usarExemplo(page);
  await abrirFormularios(page);
  await page.getByLabel('Novo formulário').fill('Triagem inventada');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Triagem inventada', level: 1 })).toBeVisible();

  const geral = page.getByRole('region', { name: 'Seção Geral' });
  await geral.getByRole('button', { name: 'Nova pergunta' }).click();
  await geral.getByLabel('Pergunta', { exact: true }).fill('Humor hoje');
  await geral.getByLabel('Tipo de resposta').selectOption('escala');
  await geral.getByRole('button', { name: 'Criar pergunta' }).click();
  await expect(page.getByText('Pergunta criada.')).toBeVisible();

  await geral.getByRole('button', { name: 'Nova pergunta' }).click();
  await geral.getByLabel('Pergunta', { exact: true }).fill('Usa remédio controlado?');
  await geral.getByLabel('Tipo de resposta').selectOption('sim_nao');
  await geral.getByLabel(/Alerta na lista/).check();
  await geral.getByLabel('Texto da etiqueta (curto)').fill('Contr.');
  await geral.getByRole('button', { name: 'Criar pergunta' }).click();
  await expect(page.getByText('Pergunta criada.')).toBeVisible();

  // Arrasta a segunda pergunta para cima da primeira, pela alça.
  const alca = geral.getByRole('button', { name: 'Mover a pergunta Usa remédio controlado?' });
  const alvo = geral.getByRole('button', { name: /^Humor hoje/ });
  const a = await alca.boundingBox();
  const b = await alvo.boundingBox();
  if (!a || !b) throw new Error('sem posição');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, b.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(geral.locator('[data-campo]').first()).toContainText('Usa remédio controlado?');

  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Outros' }).click();
  await page
    .getByRole('radiogroup', { name: 'Usa remédio controlado?' })
    .getByRole('radio', { name: 'Sim' })
    .click();
  await page
    .getByRole('radiogroup', { name: 'Humor hoje' })
    .getByRole('radio', { name: '7' })
    .click();
  await page.getByRole('button', { name: 'Salvar formulário' }).first().click();
  await expect(page.getByText('Salvo.')).toBeVisible();
  await expect(page.locator('header').getByText('Usa remédio controlado?')).toBeVisible();

  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(
    page
      .getByRole('list', { name: 'Lista de pacientes' })
      .getByRole('link', { name: /Juliana Castro/ })
      .getByText('Contr.'),
  ).toBeVisible();
});

test('relatório do histórico em PDF, sem o campo sensível, sem sair do site', async ({
  page,
  baseURL,
}) => {
  const deFora: string[] = [];
  page.on('request', (r) => {
    if (
      !r.url().startsWith(baseURL ?? 'http://localhost:4177') &&
      !r.url().startsWith('blob:') &&
      !cifrado(r.url())
    )
      deFora.push(r.url());
  });
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();

  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await page.getByLabel('Sintomas', { exact: true }).fill('Texto inventado.');
  await page.getByLabel('Comportamentos de risco/autolesivos').fill('Sensível inventado.');
  await page.getByRole('button', { name: 'Salvar histórico' }).first().click();
  await expect(page.getByText('Salvo.')).toBeVisible();

  await page.getByRole('button', { name: 'Relatório em PDF' }).click();
  const relatorio = page.getByRole('region', { name: 'Relatório em PDF' });
  await expect(relatorio.getByLabel('Incluir os campos sensíveis')).not.toBeChecked();
  await relatorio.getByRole('button', { name: 'Gerar relatório' }).click();
  await expect(relatorio.getByText(/Relatório nº 2026-0001 pronto/)).toBeVisible({
    timeout: 60_000,
  });
  await expect(relatorio.getByText(/1 campo\(s\) sensível\(is\) ficaram de fora/)).toBeVisible();
  const download = page.waitForEvent('download');
  await relatorio.getByRole('button', { name: 'Abrir o PDF' }).click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toBe('Historico medico e psicologico P000120 2026-0001.pdf');
  const pdf = Buffer.concat(await (await arquivo.createReadStream()).toArray());
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(deFora).toEqual([]);
});

test('histórico vindo da versão antiga (sem data) tem o botão do PDF, no PC e no celular', async ({
  page,
}) => {
  await entrarNoApp(page);
  await page.locator('input[type=file]').first().setInputFiles('bancos-teste/minhaclinica.db');
  await expect(page.getByText(/Conferência OK, nada se perdeu/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('radio', { name: /Todos/ }).click();
  await page.getByRole('searchbox', { name: 'Buscar paciente' }).fill('P000004');
  // A busca filtra um instante depois de digitar: até lá a lista tem os 749, com três Joaquim.
  const joaquim = page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Joaquim Souza/ });
  await expect(joaquim).toHaveCount(1);
  await joaquim.click();
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await expect(page.getByText(/Preenchido, sem data/)).toBeVisible();
  const botao = page.getByRole('button', { name: 'Relatório em PDF' });
  await expect(botao).toBeEnabled();
  await botao.click();
  await expect(
    page.getByRole('region', { name: 'Relatório em PDF' }).getByRole('button', {
      name: 'Gerar relatório',
    }),
  ).toBeVisible();
});

test('histórico sem nada salvo mostra o botão do PDF desligado', async ({ page }) => {
  await usarExemplo(page);
  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await expect(page.getByRole('button', { name: 'Relatório em PDF' })).toBeDisabled();
});
