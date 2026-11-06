// A internet cai no meio de "Restaurar um backup" com o app aberto: a sincronização deste aparelho
// não pode ficar desligada para sempre (caça 3, #3).
import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { nav, pularDigital, tocarEntrarComGoogle } from './apoio';
import {
  abrirSincronizacao,
  aparelho,
  Contas,
  cadastrar,
  pedirAoBanco,
  sincronizarAgora,
} from './contas';

/** O mesmo pedido que a tela "Restaurar este backup" faz ao worker, com o acesso desta aba. */
function restaurar(page: Page, b64: string) {
  return page.evaluate(async (b) => {
    const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)).buffer;
    // O acesso fica só na memória da aba (06/11): main.tsx o mostra aos testes.
    const acesso =
      (
        window as unknown as { acessoParaTeste: { nuvem: () => { token?: string } | null } }
      ).acessoParaTeste.nuvem() ?? {};
    try {
      await (
        window as unknown as { pedirAoBanco: (t: string, d: unknown) => Promise<unknown> }
      ).pedirAoBanco('restaurarBackup', {
        bytes,
        provedor: 'google',
        token: acesso.token,
        nome: 'PC',
      });
      return 'ok';
    } catch (e) {
      return `erro: ${(e as Error).message}`;
    }
  }, b64);
}

const ligada = async (page: Page) =>
  (await pedirAoBanco<{ ligada: boolean }>(page, 'syncSituacao')).ligada;

test('a rede cai no meio da restauração: o aparelho continua sincronizando', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Abre o PC e o celular por conta própria.');
  test.setTimeout(240_000);
  const contas = new Contas();
  const baseURL = info.project.use.baseURL as string;
  const { page, contexto } = await aparelho(browser, contas, baseURL);
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(page.getByRole('list', { name: 'Lista de pacientes' })).toContainText('Juliana');
  await sincronizarAgora(page);

  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Banco de dados/ }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fazer backup agora' }).click();
  const caminho = info.outputPath('backup.psixia');
  await (await download).saveAs(caminho);
  const b64 = readFileSync(caminho).toString('base64');
  await cadastrar(page, 'Depois Do Backup', '529.982.247-25');
  await sincronizarAgora(page);

  // 1) A rede cai logo depois de ler o cofre da conta: nada muda neste aparelho.
  let leuCofre = false;
  contas.falhar = (metodo, url) => {
    if (leuCofre) return 'rede';
    if (metodo === 'GET' && url.searchParams.get('alt') === 'media') leuCofre = true;
    return null;
  };
  expect(await restaurar(page, b64)).toMatch(/^erro: Sem conexão/);
  contas.falhar = null;
  expect(await ligada(page)).toBe(true);
  expect(JSON.stringify(await pedirAoBanco(page, 'listarPacientes'))).toContain('Depois Do Backup');

  // 2) A rede cai ao gravar o cofre novo na nuvem, com o banco daqui já trocado pelo do backup.
  contas.falhar = (metodo, url, corpo) =>
    metodo === 'POST' && url.pathname.startsWith('/upload/') && corpo.includes('"v1/cofres/')
      ? 'rede'
      : null;
  expect(await restaurar(page, b64)).toBe('ok');
  contas.falhar = null;
  // A internet volta; ela recarrega e continua trabalhando.
  await page.reload();
  await expect(nav(page)).toBeVisible({ timeout: 30_000 });
  expect(await ligada(page), 'a sincronização continua ligada').toBe(true);
  // O acesso fica só na memória (06/11) e, sem a ponte (como aqui), o de 1 hora não se renova pelo
  // banco depois do F5: um toque para entrar de novo.
  await abrirSincronizacao(page);
  await tocarEntrarComGoogle(page);
  await cadastrar(page, 'Depois Da Restauracao', '111.444.777-35');
  await sincronizarAgora(page);
  expect(await ligada(page)).toBe(true);

  // O celular entra pela conta: tem o backup restaurado e o que veio depois.
  const cel = await aparelho(browser, contas, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page);
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
  const lista = cel.page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista).toContainText('Depois Da Restauracao', { timeout: 30_000 });
  await expect(lista).toContainText('Juliana');
  await expect(lista).not.toContainText('Depois Do Backup');
  await contexto.close();
  await cel.contexto.close();
});
