// Kit de recuperação: obrigatório ao criar a senha, abre o app quando a senha é esquecida.
import { expect, type Page, test } from '@playwright/test';
import { fazerKit, lerPalavrasDaTela } from './kit-apoio';

const SENHA = 'uma senha de teste';
const NOVA = 'senha nova depois do kit';
const TERCEIRA = 'terceira senha do teste';

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

async function bloquear(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
}

async function abrir(page: Page, senha: string) {
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

test('kit ao criar a senha: PDF, conferência e "esqueci a senha" com uma senha nova', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  const palavras = await lerPalavrasDaTela(page);

  // PDF para imprimir, com as palavras e o QR.
  const baixando = page.waitForEvent('download', { timeout: 90_000 });
  await page.getByRole('button', { name: 'Baixar o PDF para imprimir' }).click();
  const pdf = await baixando;
  expect(pdf.suggestedFilename()).toBe('Kit de recuperacao do Psixia.pdf');
  const caminho = await pdf.path();
  const { statSync } = await import('node:fs');
  expect(statSync(caminho).size).toBeGreaterThan(10_000);

  // Palavra errada não deixa terminar.
  await page.getByRole('button', { name: 'Já guardei o kit' }).click();
  for (const campo of await page.getByLabel(/^Palavra \d+$/).all()) await campo.fill('errada');
  await page.getByRole('button', { name: 'Conferir e terminar' }).click();
  await expect(page.getByRole('alert')).toContainText('não confere');
  await page.getByRole('button', { name: 'Ver as palavras de novo' }).click();
  expect(await fazerKit(page)).toEqual(palavras);
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible();
  await expect(page.getByText(/Falta o kit/)).toHaveCount(0);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();

  // Esqueceu a senha: abre com o kit (do jeito que for digitado) e escolhe outra.
  await bloquear(page);
  await page.getByText('Esqueci a senha').click();
  await page.getByLabel('As 24 palavras do kit').fill([...palavras].reverse().join(' '));
  await page.getByLabel('Senha nova', { exact: true }).fill(NOVA);
  await page.getByLabel('Repita a senha nova').fill(NOVA);
  await page.getByRole('button', { name: 'Abrir com o kit' }).click();
  await expect(page.getByText(/não conferem|não é do kit/)).toBeVisible({ timeout: 20_000 });
  await page
    .getByLabel('As 24 palavras do kit')
    .fill(palavras.map((p, i) => `${i + 1}. ${i % 2 ? p.toUpperCase() : p}`).join('\n'));
  await page.getByRole('button', { name: 'Abrir com o kit' }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Ana');

  // A senha antiga não abre mais; a nova abre.
  await bloquear(page);
  await abrir(page, SENHA);
  await expect(page.getByText('Senha errada. Tente de novo.')).toBeVisible({ timeout: 20_000 });
  await abrir(page, NOVA);
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible({
    timeout: 20_000,
  });

  // Configurações › Segurança: o kit continua valendo depois de trocar a senha.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Segurança/ }).click();
  await expect(page.getByText(/Kit feito em/)).toBeVisible();
  await page.getByLabel('Senha atual').fill('não é esta');
  await page.getByLabel('Senha nova', { exact: true }).fill(TERCEIRA);
  await page.getByLabel('Repita a senha nova').fill(TERCEIRA);
  await page.getByRole('button', { name: 'Trocar a senha' }).click();
  await expect(page.getByText('Senha atual errada.')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Senha atual').fill(NOVA);
  await page.getByRole('button', { name: 'Trocar a senha' }).click();
  await expect(page.getByText(/Senha trocada/)).toBeVisible({ timeout: 20_000 });
  await bloquear(page);
  await page.getByText('Esqueci a senha').click();
  await page.getByLabel('As 24 palavras do kit').fill(palavras.join(' '));
  await page.getByLabel('Senha nova', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha nova').fill(SENHA);
  await page.getByRole('button', { name: 'Abrir com o kit' }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Ana');
});
