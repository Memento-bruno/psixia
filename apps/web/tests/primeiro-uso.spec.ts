// Primeiro uso para quem não é de informática (relatório de usabilidade com leigos, 05/11): a tela
// vazia põe "cadastrar" em destaque e o tutorial aparece uma vez só.
import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp } from './apoio';

test('tela vazia: cadastrar em destaque, sem cartões de zeros, versão antiga recolhida', async ({
  page,
}) => {
  await entrarNoApp(page);
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible();
  await expect(page.getByText('Sessões hoje')).toHaveCount(0);
  await expect(page.getByText('Importar da versão antiga')).toBeHidden();
  await page.getByText('Usava o Psixia no computador antigo?').click();
  await expect(page.getByText('Importar da versão antiga')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Trazer pacientes de uma planilha do Excel' }),
  ).toHaveAttribute('href', /configuracoes\/planilhas/);
  await page.getByRole('link', { name: 'Cadastrar meu primeiro paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Novo paciente', level: 1 })).toBeVisible();
});

const tutorialLigado = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('psixia.tutorial.teste', '1'));
const cartao = (page: Page) => page.getByRole('dialog', { name: 'Tutorial' });
/** Fotos de cada passo do tour (só com PSIXIA_FOTOS_TUTORIAL=pasta). */
const FOTOS = process.env.PSIXIA_FOTOS_TUTORIAL;

test('tutorial: escolha no começo; "Pular o tutorial" fecha para sempre', async ({ page }) => {
  await tutorialLigado(page);
  await entrarNoApp(page);
  const escolha = page.getByRole('dialog', { name: 'Conheça o Psixia' });
  await expect(escolha.getByRole('button', { name: /Tutorial completo/ })).toBeVisible();
  await expect(escolha.getByRole('button', { name: /Tutorial rápido/ })).toBeVisible();
  await escolha.getByRole('button', { name: /Pular o tutorial/ }).click();
  await expect(escolha).toBeHidden();
  // A marca é gravada quando a janela avisa que fechou, um instante depois de sumir da tela.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('psixia.tutorial.v2')))
    .toBe('visto');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(escolha).toHaveCount(0);
});

test('tutorial completo: dados de verdade, consultório inventado, paciente guardado no fim', async ({
  page,
}, info) => {
  test.setTimeout(240_000);
  await tutorialLigado(page);
  await entrarNoApp(page);
  const foto = async (nome: string) => {
    if (!FOTOS) return;
    // A rolagem suave até o alvo leva cerca de um segundo.
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${FOTOS}/${info.project.name}/${nome}.png` });
  };
  await foto('00-escolha');
  await page
    .getByRole('dialog', { name: 'Conheça o Psixia' })
    .getByRole('button', { name: /Tutorial completo/ })
    .click();
  const c = cartao(page);

  // 1. Dados profissionais: grava de verdade.
  await expect(c.getByRole('heading', { name: 'Primeiro, os seus dados' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Dados profissionais', level: 1 })).toBeVisible();
  await foto('01-dados');
  await page.getByLabel('Nome como sai nos documentos').fill('Dra. Tutorial Teste');
  await page.getByLabel('CRP', { exact: true }).fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();

  // 2. Início com os pacientes inventados.
  await expect(c.getByRole('heading', { name: 'O Início: o resumo do consultório' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Números principais' })).toBeVisible({
    timeout: 30_000,
  });
  // Layout novo: o primeiro destaque é o dia (a data com o resumo e as sessões de hoje).
  await expect(page.getByRole('region', { name: 'Sessões de hoje' })).toBeInViewport();
  await foto('02-inicio');
  let n = 3;
  // Avança pelos passos até o cadastro, clicando no destaque quando ele pede.
  const ate = async (titulo: string) => {
    for (let i = 0; i < 40; i++) {
      const atual = (await c.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
      if (atual === titulo) return;
      await foto(
        `${String(n++).padStart(2, '0')}-${atual.replace(/[^\p{L}\d]+/gu, '-').toLowerCase()}`,
      );
      if (/^Agora /.test(atual) || atual === 'A lista de pacientes') {
        const destaque =
          atual === 'A lista de pacientes'
            ? page.getByRole('link', { name: 'Novo', exact: true })
            : page
                .locator(
                  `[data-tutorial-menu="/${({ 'Agora a Agenda': 'agenda', 'Agora os Pacientes': 'pacientes', 'Agora as Campanhas': 'campanhas', 'Agora o Financeiro': 'financeiro' } as Record<string, string>)[atual]}"]`,
                )
                .filter({ visible: true });
        await destaque.click();
      } else await c.getByRole('button', { name: 'Próximo' }).click();
      await expect(c.getByRole('heading', { level: 2 }).first()).not.toHaveText(atual);
    }
    throw new Error(`Não chegou em ${titulo}`);
  };
  await ate('Cadastre um paciente');
  await expect(page.getByRole('heading', { name: 'Novo paciente', level: 1 })).toBeVisible();
  await foto(`${String(n++).padStart(2, '0')}-cadastre`);
  await page.getByLabel('Nome completo').fill('Paciente Do Tutorial');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByLabel('E-mail').fill('tutorial@example.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98765-4321');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();

  // 5. A ficha do paciente inventado, aba por aba.
  await expect(c.getByRole('heading', { name: 'A ficha do paciente' })).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Seções da ficha' })).toBeVisible();
  await ate('Achou algo errado? Conte para nós');
  await foto(`${String(n++).padStart(2, '0')}-feedback`);
  await expect(c.getByText(/Guardar Paciente Do Tutorial nos meus pacientes/)).toBeVisible();
  await c.getByRole('button', { name: 'Concluir' }).click();
  await expect(c).toBeHidden();

  // De volta aos dados de verdade: só o paciente cadastrado, e os dados profissionais salvos.
  await expect(page.getByRole('heading', { name: 'Paciente Do Tutorial', level: 1 })).toBeVisible({
    timeout: 20_000,
  });
  await page.goto('/#/pacientes');
  await expect(
    page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('listitem'),
  ).toHaveCount(1);
  await page.goto('/#/configuracoes/profissional');
  await expect(page.getByLabel('Nome como sai nos documentos')).toHaveValue('Dra. Tutorial Teste');
});

test('tutorial rápido: pular seção e sair no meio voltam aos dados de verdade', async ({
  page,
}) => {
  await tutorialLigado(page);
  await entrarNoApp(page);
  await page
    .getByRole('dialog', { name: 'Conheça o Psixia' })
    .getByRole('button', { name: /Tutorial rápido/ })
    .click();
  const c = cartao(page);
  await c.getByRole('button', { name: 'Pular este passo' }).click();
  await expect(c.getByText('Início · parte 2 de 9')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Números principais' })).toBeVisible({
    timeout: 30_000,
  });
  await c.getByRole('button', { name: 'Pular seção' }).click();
  await expect(c.getByText('Agenda · parte 3 de 9')).toBeVisible();
  await c.getByRole('button', { name: 'Sair do tutorial' }).click();
  await c.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(c).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Vamos começar' })).toBeVisible({
    timeout: 20_000,
  });
});

test('Ajuda e suporte: refazer o tutorial', async ({ page }) => {
  await entrarNoApp(page);
  await page.goto('/#/configuracoes/ajuda');
  await page.getByRole('button', { name: 'Fazer o tutorial de novo' }).click();
  await expect(page.getByRole('dialog', { name: 'Conheça o Psixia' })).toBeVisible();
});
