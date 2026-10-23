// Mais › Formulários: a psicóloga monta os formulários e a ficha muda junto.
import { expect, type Page, test } from '@playwright/test';
import { fazerKit } from './kit-apoio';

const SENHA = 'uma senha de teste';

async function usarExemplo(page: Page) {
  await page.goto('/');
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Repita a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar e entrar' }).click();
  await fazerKit(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
}

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true });

async function abrirFormularios(page: Page) {
  await nav(page).getByRole('link', { name: 'Mais' }).click();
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
  await page.getByRole('radio', { name: 'Histórico' }).click();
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
  await page.getByRole('radio', { name: 'Outros' }).click();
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
