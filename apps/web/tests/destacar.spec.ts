// "Destacar" o registro da sessão (pedido do Bruno, 29/10): no celular, as anotações na tela
// inteira; no computador sem a janelinha do Chrome (Document Picture-in-Picture), uma janela
// pequena ao lado da chamada. O que se escreve num lugar aparece no outro.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

async function abrirJuliana(page: import('@playwright/test').Page) {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link', { name: /Juliana Castro/ })
    .click();
}

test('celular: Destacar deixa só as anotações na tela, e voltar mantém o texto', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'No computador abre uma janela.');
  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: 'Destacar' }).click();
  const tela = page.getByRole('dialog', { name: 'Anotações da sessão' });
  await expect(tela).toBeVisible();
  await tela.getByLabel('Anotações da sessão').fill('Texto inventado durante a chamada.');
  await tela.getByRole('button', { name: 'Voltar ao registro' }).click();
  await expect(tela).toHaveCount(0);
  await expect(nova.getByLabel('Evolução')).toHaveValue('Texto inventado durante a chamada.');
});

test('computador sem a janelinha do Chrome: abre uma janela pequena que escreve e registra', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'No celular é a tela inteira.');
  await page.addInitScript(() => {
    delete (globalThis as { documentPictureInPicture?: unknown }).documentPictureInPicture;
  });
  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  // Publicação nova enquanto a aba estava aberta: os .css antigos não existem mais no servidor.
  await page.context().route('**/*.css', (r) => r.abort());
  const abriu = page.waitForEvent('popup');
  await nova.getByRole('button', { name: 'Destacar' }).click();
  const janela = await abriu;
  // A janela tem o visual do app mesmo assim (02/11: abria sem estilo nenhum).
  const fundo = (l: import('@playwright/test').Locator) =>
    l.evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(await fundo(janela.getByRole('button', { name: 'Registrar' }))).toBe(
    await fundo(nova.getByRole('button', { name: 'Registrar sessão' })),
  );
  await janela.getByLabel('Anotações da sessão').fill('Escrito na janela ao lado.');
  await expect(nova.getByLabel('Evolução')).toHaveValue('Escrito na janela ao lado.');
  await expect(nova.getByText(/janelinha da chamada/)).toBeVisible();
  await janela.getByLabel('Presença').selectOption('presente');
  const fechou = janela.waitForEvent('close');
  await janela.getByRole('button', { name: 'Registrar' }).click();
  await fechou;
  await expect(nova.getByText('Sessão registrada.')).toBeVisible();
});

test('tela da sessão (vinda da Agenda) também tem o Destacar', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Um aparelho basta.');
  await abrirJuliana(page);
  await page.goto(
    `${page.url().replace(/#.*/, '')}#${new URL(page.url()).hash.slice(1)}/sessoes/nova`,
  );
  await page.getByRole('button', { name: 'Destacar' }).click();
  await expect(page.getByRole('dialog', { name: 'Anotações da sessão' })).toBeVisible();
});

test('tempo da sessão: inicia, continua depois do F5, aparece nas anotações destacadas e zera', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Um aparelho basta.');
  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: /Iniciar \d+ min/ }).click();
  const tempo = nova.getByRole('timer', { name: 'Tempo da sessão' });
  await expect(tempo).toContainText(/00:0\d \/ \d+ min/);
  await page.reload();
  await expect(tempo).toBeVisible({ timeout: 20_000 });
  await nova.getByRole('button', { name: 'Destacar' }).click();
  await expect(
    page
      .getByRole('dialog', { name: 'Anotações da sessão' })
      .getByRole('timer', { name: 'Tempo da sessão' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Voltar ao registro' }).click();
  await nova.getByRole('button', { name: 'Zerar o tempo' }).click();
  await expect(nova.getByRole('button', { name: /Iniciar \d+ min/ })).toBeVisible();
});

test('sessão nova vem com a hora de agora no relógio do aparelho', async ({ page }, info) => {
  test.skip(info.project.name !== 'celular-chromium', 'Um aparelho basta.');
  await abrirJuliana(page);
  const hora = page.getByRole('region', { name: 'Nova sessão' }).getByLabel('Hora');
  const agora = await page.evaluate(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return [d, new Date(d.getTime() - 60_000)].map(
      (x) => `${p(x.getHours())}:${p(x.getMinutes())}`,
    );
  });
  expect(agora).toContain(await hora.inputValue());
});

test('iniciar o tempo de outro atendimento para o que estava correndo', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um aparelho basta.');
  await abrirJuliana(page);
  const nova = page.getByRole('region', { name: 'Nova sessão' });
  await nova.getByRole('button', { name: /Iniciar \d+ min/ }).click();
  await expect(nova.getByRole('button', { name: 'Pausar o tempo' })).toBeVisible();

  // Outro paciente inventado do exemplo: inicia o dele.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('list', { name: 'Lista de pacientes' })
    .getByRole('link')
    .filter({ hasNotText: /Juliana Castro/ })
    .first()
    .click();
  await nova.getByRole('button', { name: /Iniciar \d+ min/ }).click();
  await expect(nova.getByRole('button', { name: 'Pausar o tempo' })).toBeVisible();

  // O da Juliana parou onde estava.
  await page.goBack();
  await page.goBack();
  await expect(nova.getByRole('button', { name: 'Continuar o tempo' })).toBeVisible({
    timeout: 20_000,
  });
  const parado = await nova.getByRole('timer', { name: 'Tempo da sessão' }).textContent();
  await page.waitForTimeout(1500);
  await expect(nova.getByRole('timer', { name: 'Tempo da sessão' })).toHaveText(parado ?? '');
});
