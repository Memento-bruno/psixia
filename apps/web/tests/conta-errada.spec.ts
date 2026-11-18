// Reconectar com OUTRA conta Google (a escolhida por engano na tela do Google): o app recusa, nada vai
// para ela, e "Sair e limpar" não apaga o que ainda não chegou à conta do consultório (caça 3, #1).
import { expect, test } from '@playwright/test';
import { nav, pularDigital, reabrir, tocarEntrarComGoogle } from './apoio';
import { abrirSincronizacao, aparelho, Contas, cadastrar, sincronizarAgora } from './contas';

const RECUSA = /Esta conta não é a do seu consultório/;
/** O acesso à nuvem, que só fica na memória da aba (main.tsx, só nos testes). */
type TesteAcesso = { acessoParaTeste: { nuvem: () => unknown; vencer: () => void } };

test('outra conta no login é recusada: nada vai para ela e Sair e limpar não perde dados', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Abre o PC e o celular por conta própria.');
  test.setTimeout(240_000);
  const contas = new Contas();
  const baseURL = info.project.use.baseURL as string;
  const pc = await aparelho(browser, contas, baseURL);
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page, 'Pacientes');
  await cadastrar(pc.page, 'Antes Da Troca', '529.982.247-25');
  await sincronizarAgora(pc.page);

  // O acesso de 1 hora venceu (sem a ponte, o Google não renova sozinho).
  await pc.page.evaluate(() => (window as unknown as TesteAcesso).acessoParaTeste.vencer());
  await cadastrar(pc.page, 'Depois Da Troca', '111.444.777-35');
  await abrirSincronizacao(pc.page);
  await pc.page.getByRole('button', { name: 'Sincronizar agora' }).click();
  // Na tela do Google, a psicóloga escolhe a outra conta dela.
  contas.atual = 'conta-b';
  await tocarEntrarComGoogle(pc.page);
  await expect(pc.page.getByRole('alert').filter({ hasText: RECUSA }).first()).toBeVisible({
    timeout: 20_000,
  });
  // Ela continua com o botão para entrar na conta certa, e o acesso da outra não fica na aba.
  await expect(pc.page.getByRole('button', { name: 'Entrar com Google' })).toBeVisible();
  expect(
    await pc.page.evaluate(() =>
      JSON.stringify((window as unknown as TesteAcesso).acessoParaTeste.nuvem() ?? ''),
    ),
  ).not.toContain('conta-b');
  expect(contas.nomes('conta-b'), 'nada foi para a conta errada').toEqual([]);

  // "Sair e limpar" com a conta errada: recusa e não apaga nada.
  await nav(pc.page).getByRole('link', { name: 'Configurações' }).click();
  await pc.page.getByRole('link', { name: /Sair e apagar o Psixia deste aparelho/ }).click();
  await pc.page.getByRole('button', { name: 'Sincronizar, sair e limpar' }).click();
  await expect(pc.page.getByRole('alert')).toContainText('Entre de novo', { timeout: 20_000 });
  await tocarEntrarComGoogle(pc.page, pc.page.getByRole('alert'));
  await expect(pc.page.getByRole('alert')).toContainText(RECUSA, { timeout: 20_000 });
  await expect(pc.page.getByRole('alert')).toContainText('Nada foi apagado');
  expect(contas.nomes('conta-b')).toEqual([]);

  // Com a conta certa, sincroniza e só então limpa.
  contas.atual = 'conta-a';
  await tocarEntrarComGoogle(pc.page);
  await expect(pc.page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 60_000,
  });

  // O celular entra pela conta do consultório e tem os dois pacientes.
  const cel = await aparelho(browser, contas, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page);
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
  const lista = cel.page.getByRole('list', { name: 'Lista de pacientes' });
  await expect(lista).toContainText('Antes Da Troca', { timeout: 30_000 });
  await expect(lista).toContainText('Depois Da Troca');

  // Na tela de bloqueio, entrar com a outra conta não abre e não deixa o acesso dela na aba.
  await reabrir(cel.page);
  await expect(cel.page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  contas.atual = 'conta-b';
  await tocarEntrarComGoogle(cel.page);
  await expect(cel.page.getByRole('alert')).toContainText('Esta conta não tem os dados', {
    timeout: 20_000,
  });
  expect(
    await cel.page.evaluate(() =>
      JSON.stringify((window as unknown as TesteAcesso).acessoParaTeste.nuvem() ?? ''),
    ),
  ).not.toContain('conta-b');
  expect(contas.nomes('conta-b')).toEqual([]);
  await pc.contexto.close();
  await cel.contexto.close();
});
