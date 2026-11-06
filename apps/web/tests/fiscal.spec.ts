// Grupo fiscal (06/11): Pix copia e cola, Receita Saúde (arquivo em lote), NFS-e e pacotes, com o
// banco de exemplo (pessoas inventadas).
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

async function ir(page: Page, url: string) {
  await page.evaluate((u) => {
    location.hash = `#${u}`;
  }, url);
}

async function dadosProfissionais(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByLabel('CPF (opcional)').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
}

test('Pix: chave em Dados profissionais e "Copiar Pix" na cobrança', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await usarExemplo(page);
  await dadosProfissionais(page);
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  const pix = page.getByRole('region', { name: 'Pix' });
  await pix.getByLabel('Chave Pix').fill('abc');
  await pix.getByRole('button', { name: 'Salvar Pix' }).click();
  await expect(pix.getByText(/Chave inválida/)).toBeVisible();
  await pix.getByLabel('Chave Pix').fill('joana@exemplo.com');
  await pix.getByLabel('Cidade de quem recebe').fill('São Paulo');
  await expect(pix.getByRole('img', { name: /QR Code do Pix/ })).toBeVisible();
  await pix.getByRole('button', { name: 'Salvar Pix' }).click();
  await expect(pix.getByText('Pix salvo.')).toBeVisible();

  // Na cobrança do Financeiro, o copia e cola já com o valor em aberto.
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  const devendo = page.getByRole('list', { name: 'Pacientes com valor a receber' });
  await devendo
    .getByRole('button', { name: /^Copiar Pix de / })
    .first()
    .click();
  await expect(devendo.getByRole('button', { name: /^Copiar Pix de / }).first()).toHaveText(
    'Copiado',
  );
  const copiado = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiado).toMatch(
    /^000201.*br\.gov\.bcb\.pix.*joana@exemplo\.com.*54\d\d\d+\.\d\d.*6304[0-9A-F]{4}$/,
  );
});

test('Receita Saúde: confere, baixa o arquivo, marca lançado e mostra a NFS-e', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await usarExemplo(page);
  await dadosProfissionais(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('link', { name: 'Receita Saúde', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Receita Saúde e NFS-e', level: 1 }),
  ).toBeVisible();

  // Os pacientes de exemplo não têm CPF: aparecem em "O que falta corrigir".
  const corrigir = page.getByRole('region', { name: /O que falta corrigir/ });
  await expect(corrigir).toContainText('Paciente sem CPF no cadastro.');
  await expect(page.getByRole('button', { name: /Baixar arquivo/ })).toBeDisabled();
  await corrigir.getByRole('link', { name: 'Corrigir cadastro' }).first().click();
  await page.getByLabel('CPF', { exact: true }).fill('111.444.777-35');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('tablist', { name: 'Seções da ficha' })).toBeVisible();

  await ir(page, '/financeiro/recibos');
  const baixar = page.getByRole('button', { name: /Baixar arquivo \(\d+\)/ });
  await expect(baixar).toBeEnabled();
  const download = page.waitForEvent('download');
  await baixar.click();
  const arquivo = await download;
  expect(arquivo.suggestedFilename()).toMatch(/^receita-saude-\d{4}-\d{2}\.csv$/);
  const conteudo = readFileSync((await arquivo.path()) ?? '', 'utf8');
  const linhas = conteudo.split('\r\n').filter(Boolean);
  expect(linhas.length).toBeGreaterThan(0);
  for (const l of linhas) {
    const c = l.split(';');
    expect(c).toHaveLength(16);
    expect(c.slice(1, 3)).toEqual(['R01.001.001', '255']);
    expect(c[8]).toBe('11144477735');
    expect(c.slice(13)).toEqual(['S', '52998224725', '06/123456']);
  }

  await page.getByRole('button', { name: /Importei: marcar \d+ como lançados/ }).click();
  await expect(
    page.getByRole('checkbox', { name: /Lançado no Receita Saúde/ }).and(page.locator(':checked')),
  ).toHaveCount(linhas.length);
  await expect(page.getByRole('button', { name: /Baixar arquivo \(0\)/ })).toBeDisabled();

  // NFS-e: o Emissor Nacional e os dados para copiar.
  await page.getByRole('radio', { name: 'NFS-e (PJ)' }).click();
  await expect(page.getByRole('link', { name: 'Abrir o Emissor Nacional' })).toHaveAttribute(
    'href',
    'https://www.nfse.gov.br/EmissorNacional',
  );
  await expect(page.getByText('Código do serviço (a confirmar)').first()).toBeVisible();
});

test('pacote: criar na ficha, ver o saldo, marcar a parcela paga e tirar o recibo com o QR do Pix', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await usarExemplo(page);
  await dadosProfissionais(page);
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  const pix = page.getByRole('region', { name: 'Pix' });
  await pix.getByLabel('Chave Pix').fill('529.982.247-25');
  await pix.getByLabel('Cidade de quem recebe').fill('Recife');
  await pix.getByLabel('Pôr o QR do Pix no recibo em PDF').check();
  await pix.getByRole('button', { name: 'Salvar Pix' }).click();
  await expect(pix.getByText('Pix salvo.')).toBeVisible();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').first().click();
  await page.getByRole('tab', { name: 'Financeiro' }).click();
  const secao = page.getByRole('region', { name: 'Pacotes e mensalidades' });
  await secao.getByRole('button', { name: 'Novo pacote' }).click();
  const form = secao.getByRole('form', { name: 'Novo pacote' });
  await form.getByLabel('Quantas sessões').fill('4');
  await form.getByLabel('Valor total').fill('600,00');
  await form.getByLabel('Parcelas').fill('2');
  await expect(form).toContainText('2 parcelas de R$ 300,00');
  await form.getByRole('button', { name: 'Criar pacote' }).click();

  const pacote = secao.getByRole('article', { name: 'Pacote de 4 sessões' });
  await expect(pacote).toContainText('de 4');
  const parcelas = pacote.getByRole('list', { name: /Parcelas de/ });
  await expect(parcelas.getByRole('listitem')).toHaveCount(2);
  await parcelas.getByRole('button', { name: /^Parcela 1: .*Marcar como paga$/ }).click();
  await expect(parcelas.getByRole('button', { name: /^Parcela 1: paga\./ })).toBeVisible();
  await parcelas.getByRole('button', { name: 'Recibo da parcela 1' }).click();
  await expect(secao.getByText(/Recibo nº \d{4}-\d{4} pronto\./)).toBeVisible({ timeout: 60_000 });
});
