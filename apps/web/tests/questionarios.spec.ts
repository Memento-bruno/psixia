// Questionários com pontuação: criar de um modelo em Configurações, aplicar na ficha do paciente,
// o Psixia soma sozinho e guarda o histórico.
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const PRINTS = process.env.PRINTS_QUESTIONARIOS;

async function print(page: Page, nome: string, info: { project: { name: string } }) {
  if (!PRINTS) return;
  const aparelho = info.project.name.startsWith('celular') ? 'celular' : 'pc';
  await page.screenshot({ path: `${PRINTS}/${nome}-${aparelho}.png`, fullPage: true });
}

async function abrirPaciente(page: Page, nome: RegExp) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: nome })
    .click();
}

test('cria do exemplo fictício, aplica na ficha, calcula a faixa e guarda no histórico', async ({
  page,
}, info) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Questionários/ }).click();
  await expect(page.getByRole('heading', { name: 'Questionários', level: 1 })).toBeVisible();
  await print(page, '1-lista', info);

  await page.getByRole('button', { name: /Usar: Escala Fictícia/ }).click();
  await expect(page.getByRole('heading', { name: /Escala Fictícia/, level: 1 })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Pergunta 8' })).toHaveValue(/não daria conta/);
  await print(page, '2-editor', info);

  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Questionários' }).click();
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();

  const resultado = page.getByRole('region', { name: 'Resultado' });
  for (let i = 1; i <= 5; i++)
    await page
      .getByRole('group', { name: new RegExp(`^${i}\\.`) })
      .getByText('Frequentemente', { exact: true })
      .click();
  await expect(resultado).toContainText('10');
  await expect(resultado).toContainText('Leve');
  await expect(resultado).toContainText('5 de 8 perguntas respondidas');
  await print(page, '3-aplicando', info);

  await page.getByRole('button', { name: 'Salvar resultado' }).click();
  const historico = page.getByRole('region', { name: /Histórico: Escala Fictícia/ });
  await expect(historico).toContainText('Leve');
  await expect(historico).toContainText('5 de 8');

  // Segunda aplicação: aparece o gráfico da evolução.
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.getByLabel('Aplicado em').fill('2026-12-01');
  for (let i = 1; i <= 8; i++)
    await page
      .getByRole('group', { name: new RegExp(`^${i}\\.`) })
      .getByText('Quase sempre')
      .click();
  await expect(resultado).toContainText('Alto');
  await page.getByRole('button', { name: 'Salvar resultado' }).click();
  await expect(historico).toContainText('2 aplicações');
  await expect(historico.getByRole('img', { name: /Evolução/ })).toBeVisible();
  await print(page, '4-historico', info);

  // A largura nunca passa da tela (celular não rola de lado).
  const larguras = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(larguras[0]).toBeLessThanOrEqual((larguras[1] ?? 0) + 1);
});

test('da ficha cria um questionário do zero e volta para aplicar', async ({ page }) => {
  await usarExemplo(page);
  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Questionários' }).click();
  await page.getByRole('link', { name: 'Criar questionário' }).click();
  await page.getByRole('button', { name: 'Usar: Em branco' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Triagem inventada');
  await page.getByRole('textbox', { name: 'Pergunta 1' }).fill('Dormiu bem?');
  await page.getByRole('button', { name: 'Faixa', exact: true }).click();
  await page.getByLabel('Faixa 1: até').fill('3');
  await page.getByLabel('Faixa 1: nome').fill('Ok');
  await page.getByRole('button', { name: 'Salvar', exact: true }).first().click();
  await expect(page.getByText('Questionário salvo.')).toBeVisible();
  await page.getByRole('link', { name: 'Aplicar no paciente' }).click();
  await page
    .getByRole('group', { name: /Dormiu bem/ })
    .getByText('Muito')
    .click();
  await expect(page.getByRole('region', { name: 'Resultado' })).toContainText('Ok');
  await page.getByRole('button', { name: 'Salvar resultado' }).click();
  await expect(page.getByRole('region', { name: /Histórico: Triagem inventada/ })).toBeVisible();
});

test('o resultado sai em PDF e fica nos documentos do paciente', async ({ page }, info) => {
  test.skip(info.project.name.startsWith('celular'), 'o celular abre a folha de compartilhar');
  test.setTimeout(90_000);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await page.getByRole('link', { name: /Questionários/ }).click();
  await page.getByRole('button', { name: /Usar: Escala Fictícia/ }).click();
  await expect(page.getByRole('heading', { name: /Escala Fictícia/, level: 1 })).toBeVisible();

  await abrirPaciente(page, /Juliana Castro/);
  await page.getByRole('tab', { name: 'Questionários' }).click();
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();
  await page.getByRole('group', { name: /^8\./ }).getByText('Quase sempre').click();
  await expect(page.getByRole('region', { name: 'Resultado' }).getByRole('alert')).toContainText(
    'Pergunta 8',
  );
  await page.getByRole('button', { name: 'Salvar resultado' }).click();
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: /^PDF da aplicação/ }).click();
  const pdf = await baixando;
  expect(pdf.suggestedFilename()).toMatch(/^EFE P\d+ \d{4}-\d{2}-\d{2} \d{4}-\d{4}\.pdf$/);
  if (PRINTS) await pdf.saveAs(`${PRINTS}/resultado.pdf`);
});

test('sobe o PDF de um questionário e o Psixia monta as perguntas para revisar', async ({
  page,
}, info) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Questionários/ }).click();
  await page
    .getByLabel('PDF do questionário')
    .setInputFiles(new URL('./arquivos/escala-inventada.pdf', import.meta.url).pathname);
  const lido = page.getByRole('region', { name: 'O que o Psixia leu' });
  await expect(lido).toContainText('Escala Inventada de Cansaco (EIC)', { timeout: 20_000 });
  await expect(lido).toContainText('4 perguntas');
  await expect(lido).toContainText('Nada (0), Um pouco (1), Bastante (2), Muito (3)');
  await expect(lido).toContainText('0 a 3 Minimo, 4 a 7 Leve, 8 a 12 Alto');
  await print(page, '5-importar', info);
  // Toque duplo cria um questionário só (criava dois, teste de 26/11).
  await lido.getByRole('button', { name: 'Criar e revisar' }).dblclick();
  await expect(page.getByRole('textbox', { name: 'Pergunta 2' })).toHaveValue(
    'Tive dificuldade para comecar tarefas',
  );
  const criados = await page.evaluate(async () => {
    const w = window as unknown as {
      pedirAoBanco: (t: string, d: unknown) => Promise<{ nome: string }[]>;
    };
    return (await w.pedirAoBanco('listarQuestionarios', {})).filter((q) =>
      q.nome.startsWith('Escala Inventada'),
    ).length;
  });
  expect(criados).toBe(1);
  await print(page, '6-importado', info);
});
