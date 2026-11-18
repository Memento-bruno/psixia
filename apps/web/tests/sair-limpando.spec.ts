// Configurações › Sair e limpar este navegador (pedido do Bruno, 01/11): apaga tudo o que o Psixia
// guardou neste navegador e NUNCA apaga nem troca o banco na conta. Entrar de novo traz tudo da
// nuvem.
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { nav, pularDigital, simularGoogle, tocarEntrarComGoogle, usarExemplo } from './apoio';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const RENOVACAO = 'renovacao-do-google-de-teste';

/** Tudo o que o navegador guarda no localStorage e no sessionStorage desta aba, num texto só. */
const armazenado = (page: Page) =>
  page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));

/**
 * Login do Google com a ponte (código + verificador, como em produção): a ponte devolve o acesso e
 * a renovação. Guarda os pedidos feitos à ponte e à revogação do Google.
 */
async function simularPonte(contexto: BrowserContext) {
  const ponte: string[] = [];
  const revogados: string[] = [];
  await contexto.route('**/api/google/estado', (r) => r.fulfill({ json: { pronto: true } }));
  await contexto.route('**/api/google/token', (r) => {
    ponte.push(JSON.parse(r.request().postData() ?? '{}').tipo);
    return r.fulfill({
      json: {
        access_token: TOKEN_VALIDO,
        refresh_token: RENOVACAO,
        expires_in: 3599,
        scope: 'https://www.googleapis.com/auth/drive.appdata',
      },
    });
  });
  await contexto.route('https://accounts.google.com/**', (r) => {
    const u = new URL(r.request().url());
    const volta = `${u.searchParams.get('redirect_uri')}?code=codigo-de-teste&state=${u.searchParams.get('state')}`;
    return r.fulfill({ status: 302, headers: { Location: volta } });
  });
  await contexto.route('https://oauth2.googleapis.com/revoke', (r) => {
    revogados.push(new URLSearchParams(r.request().postData() ?? '').get('token') ?? '');
    return r.fulfill({ status: 200, body: '' });
  });
  return { ponte, revogados };
}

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
  // Sem marcar "Desconectar o Psixia da conta Google", nenhum pedido de revogação ao Google.
  const revogacoes: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith('https://oauth2.googleapis.com/')) revogacoes.push(r.url());
  });
  await expect(page.getByRole('checkbox', { name: /Desconectar o Psixia/ })).not.toBeChecked();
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
  // O aviso final: sair também da conta Google (noutra aba) e apagar os arquivos baixados.
  const aviso = page.getByRole('region', { name: 'Navegador limpo' });
  const sairDaConta = aviso.getByRole('link', { name: 'Sair também da conta Google' });
  await expect(sairDaConta).toHaveAttribute('href', 'https://accounts.google.com/Logout');
  await expect(sairDaConta).toHaveAttribute('target', '_blank');
  await expect(aviso).toContainText('pasta Downloads');
  await expect(aviso.getByRole('link', { name: /Microsoft/ })).toHaveCount(0);
  // O endereço volta ao normal (o aviso aparece uma vez só).
  expect(new URL(page.url()).search).toBe('');

  // O Drive continua com tudo o que tinha, byte a byte.
  expect(mexeuNaNuvem).toEqual([]);
  expect(revogacoes).toEqual([]);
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

test('acesso e renovação da conta nunca ficam no armazenamento da aba; sair e limpar revoga se marcado', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um navegador basta.');
  test.setTimeout(120_000);
  const nuvem = await simularGoogle(page.context());
  const { ponte, revogados } = await simularPonte(page.context());
  await page.goto('/');
  // Uma versão de antes de 06/11 deixou o acesso, com a renovação, no sessionStorage: sai na
  // primeira abertura.
  await page.evaluate(
    (r) =>
      sessionStorage.setItem(
        'psixia.nuvem.acesso',
        JSON.stringify({ provedor: 'google', token: 'velho', expiraEm: 0, renovacao: r }),
      ),
    RENOVACAO,
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible();
  expect(await armazenado(page)).not.toContain(RENOVACAO);

  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  expect(ponte).toEqual(['codigo']);
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
  );
  // Nem a renovação nem o acesso ficam no localStorage ou no sessionStorage (o Chrome os grava no
  // disco do perfil).
  let guardado = await armazenado(page);
  expect(guardado).not.toContain(RENOVACAO);
  expect(guardado).not.toContain(TOKEN_VALIDO);

  // F5: o acesso, que só estava na memória, volta pela renovação guardada no banco cifrado, e a
  // sincronização continua sem pedir o login.
  const antes = nuvem.pedidos;
  await page.reload();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
    { timeout: 20_000 },
  );
  await expect.poll(() => ponte.filter((t) => t === 'renovar').length).toBe(1);
  await expect.poll(() => nuvem.pedidos).toBeGreaterThan(antes);
  guardado = await armazenado(page);
  expect(guardado).not.toContain(RENOVACAO);
  expect(guardado).not.toContain(TOKEN_VALIDO);

  // Marcado, Sair e limpar tira do Google a permissão dada ao Psixia (em todos os aparelhos).
  await abrirSairLimpando(page);
  await page.getByRole('checkbox', { name: /Desconectar o Psixia da conta Google/ }).check();
  await page.getByRole('button', { name: 'Sincronizar, sair e limpar' }).click();
  await expect(page.getByRole('region', { name: 'Navegador limpo' })).toBeVisible({
    timeout: 30_000,
  });
  expect(revogados).toContain(RENOVACAO);
  expect(revogados).toContain(TOKEN_VALIDO);
});
