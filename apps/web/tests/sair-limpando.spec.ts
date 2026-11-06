// Configurações › Sair e limpar este navegador (pedido do Bruno, 01/11): apaga tudo o que o Psixia
// guardou neste navegador e NUNCA apaga nem troca o banco na conta. Entrar de novo traz tudo da
// nuvem.
import { expect, type Page, test } from '@playwright/test';
import { nav, pularDigital, simularGoogle, tocarEntrarComGoogle, usarExemplo } from './apoio';
import { NuvemFalsa } from './nuvem-falsa';

async function abrirSairLimpando(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sair e apagar o Psixia deste aparelho/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Sair e apagar o Psixia deste aparelho', level: 1 }),
  ).toBeVisible();
}

/** Nomes dos arquivos do OPFS deste site (o banco e o cofre ficam lá, pelo SQLite). */
const arquivosOpfs = (page: Page) =>
  page.evaluate(async () => {
    const nomes: string[] = [];
    async function andar(pasta: FileSystemDirectoryHandle, caminho: string) {
      for await (const [nome, h] of (
        pasta as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }
      ).entries()) {
        if (h.kind === 'directory')
          await andar(h as FileSystemDirectoryHandle, `${caminho}${nome}/`);
        else nomes.push(`${caminho}${nome}`);
      }
    }
    await andar(await navigator.storage.getDirectory(), '');
    return nomes;
  });

test('sincroniza, limpa o navegador sem tocar no Drive e, ao entrar de novo, tudo volta', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um navegador basta.');
  test.setTimeout(120_000);
  const nuvem = new NuvemFalsa();
  // A mesma nuvem precisa servir para entrar de novo depois de limpar.
  await simularGoogle(page.context(), nuvem);
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
  );

  await abrirSairLimpando(page);
  // Daqui em diante, nenhum arquivo do Drive pode ser apagado ou reescrito.
  const naNuvemAntes = new Map([...nuvem.drive].map(([id, f]) => [id, Buffer.from(f.dados)]));
  const mexeuNaNuvem: string[] = [];
  page.on('request', (r) => {
    if (
      r.url().startsWith('https://www.googleapis.com/') &&
      ['DELETE', 'PATCH', 'PUT'].includes(r.method())
    ) {
      mexeuNaNuvem.push(`${r.method()} ${r.url()}`);
    }
  });
  await page.getByRole('button', { name: 'Sincronizar, sair e limpar' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 30_000,
  });

  // O Drive continua com tudo o que tinha, byte a byte.
  expect(mexeuNaNuvem).toEqual([]);
  for (const [id, dados] of naNuvemAntes) {
    expect(nuvem.drive.has(id), `o arquivo ${id} sumiu da nuvem`).toBe(true);
    expect(Buffer.from(nuvem.drive.get(id)?.dados ?? []).equals(dados)).toBe(true);
  }
  // O navegador ficou sem nada do consultório: sem banco, sem cofre, sem preferências.
  expect((await arquivosOpfs(page)).filter((n) => /psieasy\.db|cofre\.db/.test(n))).toEqual([]);
  const guardado = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    sessao: Object.keys(sessionStorage),
  }));
  expect(guardado).toEqual({ local: [], sessao: [] });

  // Entrar de novo pela conta traz os pacientes de volta da nuvem.
  await tocarEntrarComGoogle(page);
  await pularDigital(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
    { timeout: 30_000 },
  );
});

test('sem internet, avisa e não apaga nada sem a psicóloga confirmar', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um navegador basta.');
  test.setTimeout(90_000);
  await usarExemplo(page);
  await abrirSairLimpando(page);
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Sincronizar, sair e limpar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Sem internet/ })).toBeVisible();
  const mesmoAssim = page.getByRole('button', { name: 'Limpar este navegador mesmo assim' });
  await expect(mesmoAssim).toBeDisabled();
  // Nada foi apagado: os pacientes continuam aqui.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
  );
  expect((await arquivosOpfs(page)).length).toBeGreaterThan(0);
});
