import { expect, type Page, test } from '@playwright/test';

const SENHA = 'uma senha de teste';

async function criarSenha(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crie a senha do PsiEasy' })).toBeVisible();
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Pacientes', level: 1 })).toBeVisible({
    timeout: 20_000,
  });
}

async function usarExemplo(page: Page) {
  await criarSenha(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
}

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

test('primeira abertura: cria a senha e cai na lista vazia, com a importação oferecida', async ({
  page,
}) => {
  await criarSenha(page);
  await expect(nav(page).getByRole('link', { name: 'Pacientes' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText('Importar do PsiEasy antigo')).toBeVisible();
});

test('senha curta ou repetida errado não deixa criar', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Senha', { exact: true }).fill('curta');
  await page.getByLabel('Repita a senha').fill('curta');
  await expect(page.getByRole('button', { name: 'Criar e entrar' })).toBeDisabled();
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(`${SENHA}x`);
  await expect(page.getByText('As senhas não são iguais.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar e entrar' })).toBeDisabled();
});

test('bloquear, senha errada e senha certa; os dados continuam lá depois de recarregar', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByRole('heading', { name: 'PsiEasy bloqueado' })).toBeVisible();

  await page.getByLabel('Senha').fill('senha errada!');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByText('Senha errada. Tente de novo.')).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'PsiEasy bloqueado' })).toBeVisible();
  await page.getByLabel('Senha').fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Ana Beatriz Lopes',
    { timeout: 20_000 },
  );
});

test('importa um PsiEasy antigo (inventado) com a conferência OK', async ({ page }) => {
  await criarSenha(page);
  await page.locator('input[type=file]').first().setInputFiles('bancos-teste/minhaclinica.db');
  await expect(page.getByText(/Conferência OK, nada se perdeu/)).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('listitem'),
  ).not.toHaveCount(0);
});

test('busca pelo código com o "P" e sem acento', async ({ page }) => {
  await usarExemplo(page);
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  const busca = page.getByRole('searchbox', { name: 'Buscar paciente' });
  await busca.fill('P000112');
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Ana Beatriz Lopes');
  await page.getByRole('radio', { name: /Todos/ }).click();
  await busca.fill('jose');
  await expect(lista).toContainText('José Ângelo Prado');
});

test('filtro por situação', async ({ page }) => {
  await usarExemplo(page);
  await page.getByRole('radio', { name: /Alta/ }).click();
  const lista = page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Igor Tavares');
});

test('tema escuro fica guardado', async ({ page }) => {
  await criarSenha(page);
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('radio', { name: 'Escuro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'escuro');
  const fundo = await page.evaluate(
    () => getComputedStyle(document.documentElement).backgroundColor,
  );
  expect(fundo).toBe('rgb(15, 17, 21)');
});

test('financeiro usa a mesma conta da lista', async ({ page }) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  // Carlos: sessão presente não paga + falta não paga (falta é cobrada por padrão) = R$ 300,00
  await expect(page.getByRole('listitem').filter({ hasText: 'Carlos' })).toContainText('R$ 300,00');
  // Lucas: falta justificada nunca é cobrada
  await expect(page.getByRole('listitem').filter({ hasText: 'Lucas' })).toHaveCount(0);
});
