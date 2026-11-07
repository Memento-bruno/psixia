// Grupo C (06/11/2026): documentos no padrão da Resolução CFP 06/2019, registro de entrega e
// devolutiva, PDF assinado anexado, contrato e termos, rede de encaminhamento. A IA do aparelho é
// de mentira (o Chromium dos testes não traz o Gemini Nano). Pessoas e textos INVENTADOS.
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

async function abrirDocumentos(page: Page) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByRole('tab', { name: 'Documentos' }).click();
}

test('laudo pelo assistente do CFP: checagens, IA, PDF, entrega, devolutiva e PDF assinado', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    (globalThis as { LanguageModel?: unknown }).LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () => 'Rascunho inventado da IA para a demanda.',
        destroy() {},
      }),
    };
  });
  await usarExemplo(page);
  await dadosProfissionais(page);
  await abrirDocumentos(page);

  await page.getByRole('button', { name: /^Documento psicológico/ }).click();
  await page
    .getByRole('list', { name: 'Documentos psicológicos' })
    .getByRole('link', { name: /Laudo psicológico/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Laudo psicológico', level: 1 })).toBeVisible();

  // Vazio: a conferência aponta o que falta e não gera.
  await page.getByRole('button', { name: 'Conferir e gerar o PDF' }).click();
  const conferencia = page.getByRole('region', { name: 'Conferência' });
  await expect(conferencia.getByRole('list', { name: 'Avisos' })).toContainText(
    'Diga a finalidade do documento.',
  );
  await expect(conferencia).toContainText('Preencha a seção "Referências".');

  await page.getByRole('textbox', { name: 'Quem pediu o documento' }).fill('Escola Inventada');
  await page
    .getByRole('textbox', { name: 'Finalidade', exact: true })
    .fill('Acompanhamento escolar');

  // A IA rascunha a demanda; só entra quando a psicóloga aceita.
  const demanda = page.getByRole('region', { name: '2. Descrição da demanda' });
  await demanda.getByRole('button', { name: 'Rascunhar com a IA' }).click();
  const sugestao = demanda.getByRole('region', { name: 'Sugestão da IA' });
  await expect(sugestao).toContainText('Rascunho inventado da IA');
  await expect(page.getByRole('textbox', { name: 'Descrição da demanda' })).toHaveValue('');
  await sugestao.getByRole('button', { name: 'Usar este texto' }).click();
  await expect(page.getByRole('textbox', { name: 'Descrição da demanda' })).toHaveValue(
    'Rascunho inventado da IA para a demanda.',
  );

  await page.getByRole('textbox', { name: 'Procedimento' }).fill('Cinco encontros inventados.');
  await page.getByRole('textbox', { name: 'Análise' }).fill('Análise inventada.');
  await page.getByRole('textbox', { name: 'Conclusão' }).fill('Conclusão inventada.');
  await page.getByRole('textbox', { name: 'Referências' }).fill('Referência inventada (2020).');
  await page.getByRole('button', { name: 'Conferir e gerar o PDF' }).click();
  await expect(conferencia.getByText(/Documento nº 2026-0001 pronto e registrado/)).toBeVisible({
    timeout: 60_000,
  });
  const baixando = page.waitForEvent('download');
  await conferencia.getByRole('button', { name: 'Abrir o PDF' }).click();
  expect((await baixando).suggestedFilename()).toMatch(/^Laudo Psicologico 2026-0001 P\d+\.pdf$/);

  // De volta à ficha: o registro mostra finalidade, destinatário e a devolutiva pendente.
  await conferencia.getByRole('link', { name: 'Voltar aos documentos' }).click();
  const emitidos = page.getByRole('list', { name: 'Documentos emitidos' });
  const laudo = emitidos.getByRole('listitem').filter({ hasText: 'Laudo Psicológico' });
  await expect(laudo).toContainText('Finalidade: Acompanhamento escolar');
  await expect(laudo).toContainText('Para: Escola Inventada');
  await expect(laudo).toContainText('Devolutiva pendente');

  await laudo.getByRole('button', { name: /^Registro de Laudo/ }).click();
  const registro = laudo.getByRole('region', { name: /^Registro de Laudo/ });
  await registro.getByLabel('Data da entrega').fill('2026-11-06');
  await registro.getByLabel('Entregue a').fill('Responsável inventada');
  await registro.getByRole('button', { name: 'Salvar entrega' }).click();
  await expect(laudo).toContainText('Entregue em 06/11/2026');

  await registro.getByLabel('Data da devolutiva').fill('2026-11-06');
  await registro.getByRole('button', { name: 'Salvar devolutiva' }).click();
  await expect(laudo).toContainText('Devolutiva em 06/11/2026');
  await expect(laudo).not.toContainText('Devolutiva pendente');

  // O PDF assinado (gov.br) vai pelo painel de assinatura (assinatura.spec.ts testa o resto).
  await laudo.getByRole('button', { name: 'Assinar no gov.br' }).click();
  await laudo
    .getByLabel(/^Anexar o PDF assinado de/)
    .setInputFiles('tests/arquivos/assinado-govbr-inventado.pdf');
  await expect(laudo).toContainText('Assinado no gov.br por Joana Inventada Araújo');
  const assinado = page.waitForEvent('download');
  await laudo.getByRole('button', { name: /^Baixar o PDF assinado de Laudo/ }).click();
  expect((await assinado).suggestedFilename()).toBe('Laudo Psicologico 2026-0001 assinado.pdf');
});

test('declaração do CFP não deixa registrar sintoma; atestado junta em texto corrido', async ({
  page,
}) => {
  await usarExemplo(page);
  await abrirDocumentos(page);
  await page.getByRole('button', { name: /^Documento psicológico/ }).click();
  await page.getByRole('link', { name: /^Declaração Registra/ }).click();
  await page
    .getByRole('textbox', { name: 'Finalidade', exact: true })
    .fill('Apresentar no trabalho');
  await page
    .getByRole('textbox', { name: 'Informações do acompanhamento' })
    .fill('Compareceu por crise de ansiedade no dia 01/10/2026.');
  await page.getByRole('button', { name: 'Conferir e gerar o PDF' }).click();
  await expect(page.getByRole('region', { name: 'Conferência' })).toContainText(
    'A declaração não pode registrar sintomas',
  );
  await expect(page.getByText(/Documento nº/)).toHaveCount(0);

  await page.getByRole('link', { name: /Juliana Castro/ }).click();
  await page.getByRole('button', { name: /^Documento psicológico/ }).click();
  await page.getByRole('link', { name: /^Atestado psicológico/ }).click();
  const condicoes = page.getByRole('textbox', { name: 'Descrição das condições psicológicas' });
  await condicoes.fill('Primeira parte inventada.\n\nSegunda parte inventada.');
  await page.getByRole('button', { name: 'Juntar em texto corrido' }).click();
  await expect(condicoes).toHaveValue('Primeira parte inventada. Segunda parte inventada.');
});

test('rede de encaminhamento, carta de encaminhamento e contrato terapêutico', async ({ page }) => {
  test.setTimeout(120_000);
  await usarExemplo(page);
  await dadosProfissionais(page);

  // Configurações › Rede de encaminhamento.
  await page.getByRole('link', { name: /Rede de encaminhamento/ }).click();
  await page.getByRole('link', { name: 'Novo contato' }).click();
  await page.getByRole('textbox', { name: 'Nome', exact: true }).fill('Dra. Ana Exemplo');
  await page.getByLabel('Registro profissional').fill('CRM 000000');
  await page.getByLabel('Telefone').fill('(11) 90000-0000');
  await page.getByRole('button', { name: 'Salvar contato' }).click();
  await expect(page.getByRole('list', { name: 'Contatos da rede' })).toContainText(
    'Dra. Ana Exemplo',
  );

  // Ficha › Documentos › Carta de encaminhamento.
  await abrirDocumentos(page);
  await page.getByRole('button', { name: /^Carta de encaminhamento/ }).click();
  const carta = page.getByRole('region', { name: 'Carta de encaminhamento' });
  await carta.getByLabel('Para quem').selectOption({ label: 'Dra. Ana Exemplo' });
  await expect(carta.getByLabel('Especialidade ou serviço')).toHaveValue('Psiquiatra · CRM 000000');
  await carta.getByLabel('Motivo do encaminhamento').fill('Avaliação psiquiátrica (inventado).');
  await carta.getByRole('button', { name: 'Gerar a carta' }).click();
  await expect(carta.getByText(/Documento nº 2026-0001 pronto/)).toBeVisible({ timeout: 60_000 });
  await expect(carta.getByRole('link', { name: 'Assinar no gov.br' })).toHaveAttribute(
    'href',
    'https://assinador.iti.br',
  );
  const emitidos = page.getByRole('list', { name: 'Documentos emitidos' });
  await expect(emitidos.getByRole('listitem').first()).toContainText('Para: Dra. Ana Exemplo');

  // Contrato e termos: o contrato sai para assinar.
  await page.getByRole('button', { name: /^Contrato e termos/ }).click();
  const termos = page.getByRole('region', { name: 'Contrato e termos' });
  await termos.getByRole('button', { name: 'Gerar o PDF para assinar' }).click();
  await expect(termos.getByText(/Documento nº 2026-0001 pronto/)).toBeVisible({ timeout: 60_000 });
  const baixando = page.waitForEvent('download');
  await termos.getByRole('button', { name: 'Abrir o PDF' }).click();
  expect((await baixando).suggestedFilename()).toMatch(
    /^Contrato terapeutico 2026-0001 P\d+\.pdf$/,
  );
  await expect(emitidos.getByRole('listitem')).toHaveCount(2);

  // Os prontos aparecem em Modelos de documento, com o texto padrão, para editar.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Modelos de documento/ }).click();
  await page.getByRole('link', { name: /^Termo de consentimento para atendimento online/ }).click();
  await expect(page.getByRole('region', { name: 'Prévia' })).toContainText(
    'Assinam: a psicóloga e o paciente',
  );
});
