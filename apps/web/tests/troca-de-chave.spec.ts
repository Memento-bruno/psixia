// Troca da chave dos dados (item 7 da revisão de 06/11, banco/trocaDeChave.ts): um aparelho de
// antes troca a chave do banco uma vez, ao abrir, sem perder nada e sem a pessoa notar. A digital,
// a conta, o F5 e os backups antigos continuam abrindo; a chave antiga não abre mais nada daqui.
import { expect, type Page, test } from '@playwright/test';
import {
  entrarNoApp,
  ligarAutenticador,
  nav,
  reabrir,
  simularGoogle,
  tocarEntrarComGoogle,
} from './apoio';

type Banco = { pedirAoBanco: (t: string, d: unknown) => Promise<unknown> };

const arquivos = (page: Page, d: { antigo?: boolean; queda?: 'copia' | 'cofre' } = {}) =>
  page.evaluate(
    async (d) =>
      (
        (await (window as unknown as Banco).pedirAoBanco('arquivosParaTeste', d)) as string[]
      ).sort(),
    d,
  );

const contar = (page: Page) =>
  page.evaluate(() => (window as unknown as Banco).pedirAoBanco('contarDados', {}));

/** A chave do banco aberto agora, em hexadecimal (a mesma que ia para o F5). */
const chaveAtual = (page: Page) =>
  page.evaluate(async () => {
    const b = (await (window as unknown as Banco).pedirAoBanco('chaveDaAba', {})) as ArrayBuffer;
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  });

/** Com o app bloqueado: a chave `hex` abre o banco deste aparelho? */
const abreCom = (page: Page, hex: string) =>
  page.evaluate(async (hex) => {
    const w = window as unknown as Banco;
    await w.pedirAoBanco('bloquear', {});
    const chave = new Uint8Array((hex.match(/../g) ?? []).map((x) => Number.parseInt(x, 16)));
    try {
      await w.pedirAoBanco('abrirPelaAba', { chave: chave.buffer });
      return true;
    } catch {
      return false;
    }
  }, hex);

/** Aparelho com a digital ligada, os pacientes de exemplo e o banco no arquivo de antes da troca. */
async function aparelhoDeAntes(page: Page) {
  await ligarAutenticador(page);
  // Com a ponte, como em produção: depois do F5 o acesso volta pela renovação guardada no banco.
  const nuvem = await simularGoogle(page.context(), undefined, undefined, { ponte: true });
  page.on('dialog', (d) => void d.accept());
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await page.getByRole('button', { name: 'Abrir com a digital ou o rosto' }).click();
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click({ timeout: 20_000 });
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(await arquivos(page, { antigo: true })).toEqual(['/psieasy.db']);
  return nuvem;
}

async function abrirComDigital(page: Page) {
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
}

test('aparelho de antes troca a chave do banco uma vez, sem perder nada', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  await aparelhoDeAntes(page);
  const antes = await contar(page);
  const chaveAntiga = await chaveAtual(page);

  // Um backup feito ainda com a chave antiga.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fazer backup agora' }).click();
  const backup = info.outputPath('antes-da-troca.psixia');
  await (await download).saveAs(backup);

  // Abre pela digital: a chave é trocada aqui, e a pessoa só vê o app abrir.
  await reabrir(page);
  const inicio = Date.now();
  await abrirComDigital(page);
  console.log(`abrir pela digital com a troca de chave: ${Date.now() - inicio} ms`);
  expect(await arquivos(page)).toEqual(['/psixia.db']);
  expect(await contar(page)).toEqual(antes);
  const chaveNova = await chaveAtual(page);
  expect(chaveNova).not.toBe(chaveAntiga);

  // A chave antiga não abre mais o banco deste aparelho; a nova abre.
  expect(await abreCom(page, chaveAntiga)).toBe(false);
  expect(await abreCom(page, chaveNova)).toBe(true);

  // A digital e a conta continuam abrindo (com a chave nova), e não há segunda troca.
  await reabrir(page);
  const inicio2 = Date.now();
  await abrirComDigital(page);
  console.log(`abrir pela digital sem troca: ${Date.now() - inicio2} ms`);
  await reabrir(page);
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await tocarEntrarComGoogle(page);
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
  expect(await chaveAtual(page)).toBe(chaveNova);
  // O F5 também (a chave guardada para ele já é a nova).
  await page.reload();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
  expect(await arquivos(page)).toEqual(['/psixia.db']);

  // O backup feito com a chave antiga continua restaurando.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  await page.getByText('Restaurar um backup').click();
  await page.getByLabel('Escolher o arquivo do backup').setInputFiles(backup);
  await page.getByText(/Entendi: os dados deste e de todos/).click();
  await page.getByRole('button', { name: 'Restaurar este backup' }).click();
  await expect(page.getByText('Backup restaurado.')).toBeVisible({ timeout: 30_000 });
  expect(await contar(page)).toEqual(antes);
  expect(await chaveAtual(page)).toBe(chaveNova);
  expect(await arquivos(page)).toEqual(['/psixia.db']);
  await reabrir(page);
  await abrirComDigital(page);
});

test('sem digital, a troca acontece ao entrar pela conta', async ({ page }) => {
  test.setTimeout(90_000);
  page.on('dialog', (d) => void d.accept());
  await entrarNoApp(page);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Carlos');
  expect(await arquivos(page, { antigo: true })).toEqual(['/psieasy.db']);
  const antes = await contar(page);
  const chaveAntiga = await chaveAtual(page);
  await reabrir(page);
  await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await tocarEntrarComGoogle(page);
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
  expect(await arquivos(page)).toEqual(['/psixia.db']);
  expect(await contar(page)).toEqual(antes);
  expect(await chaveAtual(page)).not.toBe(chaveAntiga);
  expect(await abreCom(page, chaveAntiga)).toBe(false);
  await reabrir(page);
  await tocarEntrarComGoogle(page);
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
  expect(await contar(page)).toEqual(antes);
});

for (const queda of ['copia', 'cofre'] as const) {
  test(`a aba fecha no meio da troca de chave (depois ${queda === 'copia' ? 'da cópia' : 'do cofre novo'}): nada se perde`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await aparelhoDeAntes(page);
    const antes = await contar(page);
    await reabrir(page);
    await arquivos(page, { queda });
    await page.getByRole('button', { name: /Entrar com digital/ }).click();
    await expect(page.getByText('Queda (teste).')).toBeVisible({ timeout: 20_000 });
    // Os dois arquivos ficaram, como numa queda de verdade.
    expect(await arquivos(page)).toEqual(['/psieasy.db', '/psixia.db']);

    // A aba abre de novo (worker novo): a digital abre, o arquivo certo fica, e a troca termina.
    await reabrir(page);
    await abrirComDigital(page);
    expect(await arquivos(page)).toEqual(['/psixia.db']);
    expect(await contar(page)).toEqual(antes);
    await reabrir(page);
    await expect(page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
    await tocarEntrarComGoogle(page);
    await expect(nav(page)).toBeVisible({ timeout: 20_000 });
    expect(await contar(page)).toEqual(antes);
  });
}
