// Prontuário em conformidade com o CFP e a LGPD (grupo G): a seção Prontuário da ficha, a trava dos
// 5 anos na lixeira, o kit LGPD em Configurações e o e-Psi e a divulgação em Dados profissionais.
// Tudo com o banco de exemplo (dados inventados).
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

async function abrirFicha(page: Page, nome: RegExp) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: nome }).first().click();
}

test('ficha › Prontuário: pasta restrita, exportar, online e pedido de exclusão', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await usarExemplo(page);
  await dadosProfissionais(page);
  await abrirFicha(page, /Carlos Eduardo Nunes/);
  await page.getByRole('tab', { name: 'Prontuário' }).click();

  // Pasta restrita: um item inventado, com arquivo.
  const pasta = page.getByRole('region', { name: 'Pasta restrita' });
  await expect(pasta.getByRole('link', { name: /SATEPSI/ })).toHaveAttribute(
    'href',
    'https://satepsi.cfp.org.br/',
  );
  await pasta.getByRole('button', { name: 'Adicionar' }).click();
  await pasta.getByLabel('Nome do item').fill('Resultado fictício de teste');
  await pasta.getByLabel('Anotações').fill('Exemplo inventado.');
  await pasta.getByLabel('Escolher arquivo da pasta restrita').setInputFiles({
    name: 'resultado.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 exemplo inventado'),
  });
  await pasta.getByRole('button', { name: 'Salvar na pasta restrita' }).click();
  const itens = pasta.getByRole('list', { name: 'Itens da pasta restrita' });
  await expect(itens).toContainText('Resultado fictício de teste');
  await expect(itens).toContainText('resultado.pdf');

  // Exportar para o paciente: a pasta restrita fica de fora por padrão.
  const exportar = page.getByRole('region', { name: 'Exportar prontuário' });
  const baixando = page.waitForEvent('download');
  await exportar.getByRole('button', { name: 'Gerar PDF do prontuário' }).click();
  expect((await baixando).suggestedFilename()).toMatch(/^Prontuario P\d+ \d{4}-\d{4}\.pdf$/);
  await expect(exportar.getByRole('status')).toContainText(
    '1 item da pasta restrita ficou de fora',
  );

  // Atendimento online: a justificativa fica registrada.
  const online = page.getByRole('region', { name: 'Atendimento online' });
  await online.getByLabel('Justificativa do atendimento online').fill('Mora em outra cidade.');
  await online.getByRole('button', { name: 'Registrar no prontuário' }).click();
  await expect(online).toContainText('Mora em outra cidade.');

  // Pedido de exclusão: explica a guarda e marca a data a partir da qual pode apagar.
  const guarda = page.getByRole('region', { name: 'Guarda e LGPD' });
  await guarda.getByRole('button', { name: 'Paciente pediu para apagar os dados' }).click();
  await expect(guarda).toContainText('guarda obrigatória');
  await guarda.getByRole('button', { name: 'Registrar pedido de exclusão' }).click();
  await expect(guarda).toContainText(
    /Pedido de exclusão em \d{2}\/\d{2}\/\d{4}; apagar a partir de/,
  );
  await expect(page.getByText(/^Apagar a partir de \d{2}\/\d{2}\/\d{4}/)).toBeVisible();

  // O documento exportado ficou registrado na aba Documentos.
  await page.getByRole('tab', { name: 'Documentos' }).click();
  await expect(page.getByText('Prontuário psicológico').first()).toBeVisible();

  // Configurações › Prontuário e LGPD lista o pedido.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Prontuário e LGPD/ }).click();
  await expect(page.getByRole('list', { name: 'Pedidos de exclusão' })).toContainText(
    'Carlos Eduardo Nunes',
  );
});

test('lixeira: avisa da guarda de 5 anos e só apaga de vez com confirmação explícita', async ({
  page,
}) => {
  await usarExemplo(page);
  await abrirFicha(page, /Carlos Eduardo Nunes/);
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  let mensagem = '';
  page.once('dialog', (d) => {
    mensagem = d.message();
    void d.accept();
  });
  await page.getByRole('button', { name: 'Mandar para a lixeira' }).click();
  await expect(page).toHaveURL(/#\/pacientes$/);
  expect(mensagem).toContain('prazo de guarda');
  expect(mensagem).toContain('5 anos');

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Lixeira/ }).click();
  const itens = page.getByRole('list', { name: 'Itens na lixeira' });
  await expect(itens).toContainText(/Guarda até \d{2}\/\d{2}\/\d{4}/);

  await page.getByRole('button', { name: 'Esvaziar a lixeira' }).click();
  const painel = page.getByRole('region', { name: 'Esvaziar a lixeira' });
  const apagar = painel.getByRole('button', { name: /Apagar/ });
  // Tudo na guarda: sem marcar, nada sai.
  await expect(apagar).toBeDisabled();
  await painel.getByRole('checkbox').check();
  await apagar.click();
  await expect(page.getByRole('status')).toContainText('1 item apagado de vez.');
  await expect(page.getByText('A lixeira está vazia.')).toBeVisible();
});

test('configurações: destino dos arquivos, kit LGPD, e-Psi e divulgação ética', async ({
  page,
}) => {
  await usarExemplo(page);
  await dadosProfissionais(page);

  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  const online = page.getByRole('region', { name: 'Atendimento online' });
  await online.getByLabel('Nº do cadastro e-Psi').fill('123456');
  await online.getByLabel('Validade do cadastro e-Psi').fill('2030-01-31');
  await online.getByRole('button', { name: 'Salvar e-Psi' }).click();
  await expect(online.getByRole('status')).toContainText('vale até 31/01/2030');
  const divulgacao = page.getByRole('region', { name: 'Divulgação ética' });
  await expect(divulgacao.getByRole('list', { name: 'Checklist de divulgação' })).toContainText(
    'Sem preço como chamariz',
  );
  await expect(divulgacao).toContainText('CRP 06/123456');
  await expect(divulgacao).toContainText('Psicóloga · CRP');
  // Como ser chamado (25/11): a bio passa para o masculino.
  const tratamento = page.getByRole('region', { name: 'Como ser chamado' });
  await tratamento.getByLabel('Gênero').selectOption('m');
  await expect(tratamento.getByRole('status')).toContainText('Salvo');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Divulgação ética' })).toContainText(
    'Psicólogo · CRP',
  );

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Prontuário e LGPD/ }).click();
  const destino = page.getByRole('region', { name: 'Destino dos arquivos' });
  await expect(destino).toContainText('Não existe chave reserva');
  await destino.getByLabel('Nome da colega').fill('Bea Colega Fictícia');
  await destino.getByLabel('CRP da colega').fill('06/654321');
  await destino.getByRole('button', { name: 'Salvar destino' }).click();
  await expect(destino.getByRole('status')).toContainText('Destino salvo.');
  const carta = page.waitForEvent('download');
  await destino.getByRole('button', { name: 'Gerar carta para a colega' }).click();
  expect((await carta).suggestedFilename()).toBe('Carta sobre o destino dos arquivos.pdf');

  const aviso = page.getByRole('region', { name: 'Aviso de privacidade para pacientes' });
  await aviso.getByText('Ver o texto').click();
  await expect(aviso).toContainText('Joana Inventada Araújo, psicólogo, CRP 06/123456');
  await expect(
    page.getByRole('region', { name: 'Registro das operações de tratamento' }),
  ).toContainText('Google Drive');
});

test('primeira sessão online: lembra de registrar a justificativa', async ({ page }) => {
  await usarExemplo(page);
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByLabel('Sessão online (por vídeo)').check();
  const lembrete = page.getByText(/Primeira sessão online de Juliana/);
  await expect(lembrete).toBeVisible();
  await page.getByRole('button', { name: 'Registrar justificativa' }).click();
  await page.getByLabel('Justificativa do atendimento online').fill('Viaja muito a trabalho.');
  await page.getByRole('button', { name: 'Registrar no prontuário' }).click();
  await expect(lembrete).toHaveCount(0);
  await page.getByRole('tab', { name: 'Prontuário' }).click();
  await expect(page.getByRole('region', { name: 'Atendimento online' })).toContainText(
    'Viaja muito a trabalho.',
  );
});
