// Caça de bugs 1: pacientes que vieram do app antigo com dados fora da regra de hoje, o texto
// condicional do Histórico, o "Cancelar sessão" da Agenda e importar num consultório com pacientes.
// O banco `legado-casos.db` (inventado) sai de scripts/gerar-banco-teste.ts.
import { expect, type Page, test } from '@playwright/test';
import { entrarNoApp, nav, usarExemplo } from './apoio';

const CASOS = 'bancos-teste/legado-casos.db';
const importacao = (page: Page) => page.getByRole('region', { name: 'Importar da versão antiga' });

async function importarCasos(page: Page) {
  await entrarNoApp(page);
  await page.locator('input[type=file]').first().setInputFiles(CASOS);
  await expect(page.getByText(/Conferência OK, nada se perdeu/)).toBeVisible({ timeout: 30_000 });
  await page.getByRole('radio', { name: /Todos/ }).click();
}

async function abrir(page: Page, nome: RegExp) {
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: nome })
    .click();
}

test('paciente do app antigo com CPF, e-mail e celular fora da regra continua editável (nº 1)', async ({
  page,
}) => {
  await importarCasos(page);
  await abrir(page, /Carla Inventada Legado/);
  await page.getByRole('tab', { name: 'Cadastro' }).click();

  // Editar outro bloco não trava por causa do CPF que veio errado.
  const contato = page.getByRole('region', { name: 'Contato', exact: true });
  await contato.getByRole('button', { name: 'Editar Contato', exact: true }).click();
  await contato.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await contato.getByRole('button', { name: 'Salvar' }).click();
  await expect(contato.getByRole('button', { name: 'Editar Contato', exact: true })).toBeVisible();
  await expect(contato).toContainText('(11) 98888-7777');
  await expect(contato).toContainText('carla@gmail');

  // "Voltar a ativo" funciona (era inativo).
  const acoes = page.getByRole('region', { name: 'Ações' });
  await acoes.getByRole('button', { name: 'Voltar a ativo' }).click();
  await expect(acoes.getByRole('button', { name: 'Marcar inativo' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Atendimento' })).toContainText('Ativo');

  // O CPF errado pode ser apagado, mesmo sem a psicóloga saber o certo.
  const identificacao = page.getByRole('region', { name: 'Identificação' });
  await identificacao.getByRole('button', { name: 'Editar Identificação' }).click();
  await identificacao.getByLabel('CPF').fill('');
  await identificacao.getByRole('button', { name: 'Salvar' }).click();
  await expect(identificacao.getByRole('button', { name: 'Editar Identificação' })).toBeVisible();
});

test('erro de um campo de outro bloco aparece, e "Dar alta" diz por que não mudou (nº 1)', async ({
  page,
}) => {
  await importarCasos(page);
  // O valor da sessão negativo do app antigo é recusado ao gravar (bloco Atendimento).
  await abrir(page, /Bruno Inventado Legado/);
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  const contato = page.getByRole('region', { name: 'Contato', exact: true });
  await contato.getByRole('button', { name: 'Editar Contato', exact: true }).click();
  await contato.getByLabel('E-mail').fill('bruno@exemplo.com');
  await contato.getByRole('button', { name: 'Salvar' }).click();
  await expect(contato.getByRole('alert')).toContainText(
    /^Não deu para salvar: Valor inválido\..* \(em Atendimento\)$/,
  );
  await contato.getByRole('button', { name: 'Cancelar' }).click();

  const acoes = page.getByRole('region', { name: 'Ações' });
  await acoes.getByRole('button', { name: 'Dar alta' }).click();
  await expect(acoes.getByRole('alert')).toContainText(/Valor inválido\..* \(em Atendimento\)/);
  await expect(acoes.getByRole('button', { name: 'Dar alta' })).toBeVisible();
});

test('Histórico mostra "Quais substâncias" vindo do app antigo com "Não faz uso" (nº 2)', async ({
  page,
}) => {
  await importarCasos(page);
  await abrir(page, /Carla Inventada Legado/);
  await page.getByRole('tab', { name: 'Histórico' }).click();
  const texto = 'Cannabis na adolescência, hoje nega uso (inventado)';
  await expect(page.getByText(texto)).toBeVisible();
  await page.getByRole('button', { name: 'Editar Histórico Médico' }).click();
  await expect(page.getByLabel('Quais substâncias psicoativas')).toHaveValue(texto);
});

// Amanhã, no fuso de São Paulo (o do navegador nos testes).
function amanha() {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  return new Date(new Date(`${hoje}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);
}

test('sessão de amanhã tem "Cancelar sessão" na Agenda; a das 23:30 vai "até 00:20" (nº 3 e nº 9)', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Agendar nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('juliana');
  await dialogo.getByRole('button', { name: /Juliana Castro/ }).click();
  await dialogo.getByLabel('Data').fill(amanha());
  await dialogo.getByLabel('Hora').fill('23:30');
  await dialogo.getByLabel('Minutos').fill('50');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pronto' }).click();

  await page.getByRole('radio', { name: 'Dia', exact: true }).click();
  await page.getByRole('button', { name: 'Próximo' }).click();
  const linha = page.getByRole('listitem').filter({ hasText: 'Juliana Castro' }).filter({
    hasText: '23:30',
  });
  await expect(linha).toContainText('até 00:20');
  // Veio/Faltou só no dia; cancelar, desde já.
  await expect(linha.getByRole('button', { name: 'Juliana Castro: presente' })).toHaveCount(0);
  page.once('dialog', (d) => void d.accept());
  await linha.getByRole('button', { name: 'Juliana Castro: cancelar sessão' }).click();
  await expect(linha).toHaveCount(0);
});

test('importar num consultório que já tem pacientes avisa antes e lista o que conferir (nº 4)', async ({
  page,
}) => {
  await usarExemplo(page);
  await page.goto('/#/configuracoes/banco');
  let pergunta = '';
  page.once('dialog', (d) => {
    pergunta = d.message();
    void d.accept();
  });
  await importacao(page).locator('input[type=file]').setInputFiles(CASOS);
  await expect(page.getByText(/Conferência OK, nada se perdeu/)).toBeVisible({ timeout: 30_000 });
  expect(pergunta).toMatch(/Este consultório já tem \d+ paciente\(s\), e o arquivo tem 2/);
  expect(pergunta).toContain('1 têm o mesmo código');
  await expect(page.getByText(/P000112 do arquivo virou P\d{6}/)).toBeVisible();
});

test('desistir na pergunta não importa nada (nº 4)', async ({ page }) => {
  await usarExemplo(page);
  await page.goto('/#/configuracoes/banco');
  let perguntou = false;
  page.once('dialog', (d) => {
    perguntou = true;
    void d.dismiss();
  });
  await importacao(page).locator('input[type=file]').setInputFiles(CASOS);
  await expect.poll(() => perguntou).toBe(true);
  await expect(
    importacao(page).getByText('Importar da versão antiga', { exact: true }).last(),
  ).toBeVisible();
  await expect(page.getByText(/Conferência OK/)).toHaveCount(0);
  await page.goto('/#/pacientes');
  await page.getByRole('radio', { name: /Todos/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Ana Beatriz Lopes',
  );
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).not.toContainText(
    'Carla Inventada Legado',
  );
});
