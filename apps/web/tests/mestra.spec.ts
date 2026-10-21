// Recuperação pelo suporte (chave mestra): perdeu a senha e o kit. O pedido não leva dados de
// pacientes; o suporte devolve um arquivo e uma senha provisória; a psicóloga escolhe outra senha.
import { expect, type Page, test } from '@playwright/test';
import { fazerKit } from './kit-apoio';
import { baixarPedido, responderNoSuporte, usarResposta } from './mestra-apoio';

const SENHA = 'uma senha de teste';
const NOVA = 'senha nova pelo suporte';
const PROVISORIA = 'provisoria-do-teste-42';

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

async function criarComExemplo(page: Page) {
  await page.goto('/');
  await expect(page.getByText(/o suporte do PsiEasy consegue destravar/)).toBeVisible();
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');
}

async function bloquear(page: Page) {
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByRole('heading', { name: 'PsiEasy bloqueado' })).toBeVisible();
}

test('sem senha e sem kit: pedido ao suporte, resposta com senha provisória e senha nova', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await criarComExemplo(page);
  await bloquear(page);
  await page.getByText('Esqueci a senha').click();
  await page.getByText('Perdi também o kit: pedir ao suporte').click();
  const pedido = await baixarPedido(page);
  // Só a chave trancada: nada de pacientes, nem a senha, nem o cofre.
  expect(Object.keys(JSON.parse(pedido))).toEqual(['tipo', 'versao', 'criadoEm', 'copia']);
  expect(pedido).not.toContain('Carlos');

  const resposta = await responderNoSuporte(await context.newPage(), pedido, PROVISORIA);

  // Senha provisória errada não abre.
  await usarResposta(page, resposta, 'outra-senha-qualquer', NOVA);
  await page.getByRole('button', { name: 'Abrir com o arquivo do suporte' }).click();
  await expect(page.getByText('Senha provisória errada.', { exact: false })).toBeVisible({
    timeout: 20_000,
  });
  await page.getByLabel('Senha provisória do suporte').fill(PROVISORIA);
  await page.getByRole('button', { name: 'Abrir com o arquivo do suporte' }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');

  // Vale a senha nova; a antiga e a provisória, não.
  for (const errada of [SENHA, PROVISORIA]) {
    await bloquear(page);
    await page.getByLabel('Senha', { exact: true }).fill(errada);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('Senha errada. Tente de novo.')).toBeVisible({ timeout: 20_000 });
    await page.getByLabel('Senha', { exact: true }).fill(NOVA);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Mais', level: 1 })).toBeVisible({
      timeout: 20_000,
    });
  }
});

test('backup sem a senha volta pelo suporte; desligada, a recuperação some', async ({
  page,
  browser,
  context,
}, info) => {
  test.setTimeout(150_000);
  await criarComExemplo(page);
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fazer backup agora' }).click();
  const caminho = info.outputPath('backup.psieasy');
  await (await download).saveAs(caminho);

  // Aparelho novo, sem a senha do backup.
  const outro = await browser.newContext({ baseURL: 'http://localhost:4177', locale: 'pt-BR' });
  const novo = await outro.newPage();
  await novo.goto('/');
  await novo.getByText('Já usa o PsiEasy 2? Restaure um backup').click();
  // Pelo conteúdo: o caminho da pasta do teste tem acentos, que o setInputFiles não lê.
  const { readFileSync } = await import('node:fs');
  await novo.getByLabel('Escolher o arquivo do backup').setInputFiles({
    name: 'backup.psieasy',
    mimeType: 'application/octet-stream',
    buffer: readFileSync(caminho),
  });
  await novo.getByText('Não sei a senha deste backup: pedir ao suporte').click();
  const pedido = await baixarPedido(novo);
  const resposta = await responderNoSuporte(await context.newPage(), pedido, PROVISORIA);
  await usarResposta(novo, resposta, PROVISORIA, NOVA);
  await novo.getByRole('button', { name: 'Restaurar com o arquivo do suporte' }).click();
  await expect(novo.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos', {
    timeout: 20_000,
  });
  await novo.reload();
  await novo.getByLabel('Senha', { exact: true }).fill(NOVA);
  await novo.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(novo.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos', {
    timeout: 20_000,
  });
  await outro.close();

  // Desligada em Mais › Segurança: a tela de bloqueio não oferece mais o pedido.
  await page.getByRole('link', { name: /Segurança/ }).click();
  await expect(page.getByText(/^Ligada\./)).toBeVisible();
  await page.getByRole('button', { name: 'Desligar a recuperação pelo suporte' }).click();
  await expect(page.getByText(/^Desligada\./)).toBeVisible();
  await bloquear(page);
  await page.getByText('Esqueci a senha').click();
  await expect(page.getByRole('button', { name: 'Abrir com o kit' })).toBeVisible();
  await expect(page.getByText('Perdi também o kit: pedir ao suporte')).toHaveCount(0);

  // Ligada de novo, volta a aparecer.
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await nav(page).getByRole('link', { name: 'Mais' }).click({ timeout: 20_000 });
  await page.getByRole('link', { name: /Segurança/ }).click();
  await page.getByRole('button', { name: 'Ligar a recuperação pelo suporte' }).click();
  await expect(page.getByText(/^Ligada\./)).toBeVisible();
  await bloquear(page);
  await page.getByText('Esqueci a senha').click();
  await expect(page.getByText('Perdi também o kit: pedir ao suporte')).toBeVisible();
});

test('ferramenta do suporte: gera a chave, com palavras, arquivo protegido e parte pública', async ({
  page,
}) => {
  await page.goto('/mestra/');
  await page.getByText('Gerar a chave mestra', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Gerar a chave mestra' }).click();
  const itens = page.getByRole('list', { name: 'Palavras da chave mestra' }).getByRole('listitem');
  await expect(itens).toHaveCount(24);
  await page.getByLabel('Senha do suporte', { exact: true }).fill('senha do suporte 1');
  await page.getByLabel('Repita a senha do suporte').fill('senha do suporte 1');
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar o arquivo da chave' }).click();
  const arquivo = await baixando;
  expect(arquivo.suggestedFilename()).toBe('psieasy-chave-mestra.json');
  const { readFileSync } = await import('node:fs');
  const conteudo = JSON.parse(readFileSync(await arquivo.path()).toString('utf8'));
  expect(conteudo.tipo).toBe('psieasy-chave-mestra');
  await expect(page.getByLabel('Parte pública')).toHaveValue(conteudo.publica);
});
