// PC e celular sincronizando pela conta Google. O login do Google e a API do Drive são simulados
// (a mesma nuvem falsa da prova 2); o resto é o app de verdade, em navegadores separados. Desde
// 28/10 (ADR 0018) o consultório entra pela conta, sem senha nem kit.
import { type Browser, devices, expect, type Page, test } from '@playwright/test';
import {
  ligarAutenticador,
  nav,
  pularDigital,
  reabrir,
  simularGoogle,
  tocarEntrarComGoogle,
} from './apoio';
import { NuvemFalsa, TOKEN_VALIDO } from './nuvem-falsa';

const SENHA_ANTIGA = 'uma senha de teste';

async function aparelho(
  browser: Browser,
  nuvem: NuvemFalsa,
  baseURL: string,
  tipo: 'Desktop Chrome' | 'Pixel 7',
  { ponte = false }: { ponte?: boolean } = {},
) {
  const contexto = await browser.newContext({
    ...devices[tipo],
    baseURL,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  await simularGoogle(contexto, nuvem, undefined, { ponte });
  const page = await contexto.newPage();
  page.on('dialog', (d) => void d.accept());
  return { contexto, page };
}

async function sincronizarAgora(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Sincronização/ }).click();
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Sincronizado/ })).toBeVisible({
    timeout: 20_000,
  });
}

/** O cofre mais recente da pasta do app (o que os aparelhos usam). */
function ultimoCofre(nuvem: NuvemFalsa) {
  const cofres = [...nuvem.drive.values()]
    .filter((f) => f.nome.startsWith('v1/cofres/'))
    .sort((a, b) => (a.nome.split('/').at(-1) ?? '').localeCompare(b.nome.split('/').at(-1) ?? ''));
  return JSON.parse(Buffer.from(cofres.at(-1)?.dados ?? []).toString()) as {
    conta?: string;
    senha?: unknown;
    kit?: unknown;
    motivo?: string;
  };
}

async function editarEvolucao(page: Page, data: string, texto: string) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page
    .getByRole('list', { name: 'Sessões' })
    .getByRole('button')
    .filter({ hasText: data })
    .click();
  await page.getByLabel('Evolução').fill(texto);
  await page.getByRole('button', { name: 'Salvar sessão' }).click();
  await expect(
    page.getByRole('list', { name: 'Sessões' }).getByRole('button').filter({ hasText: data }),
  ).toContainText(texto.slice(0, 20));
}

test('o celular que já estava no consultório recebe os pacientes que o PC trouxe depois', async ({
  browser,
}, info) => {
  // Bruno, 31/10: o PC carregou os dados depois de o celular já estar ligado, e o celular não os
  // recebia (só iam no retrato, que serve a aparelho novo).
  test.skip(info.project.name !== 'desktop-chromium', 'O teste já usa um PC e um celular.');
  test.setTimeout(180_000);
  const nuvem = new NuvemFalsa();
  const baseURL = info.project.use.baseURL as string;
  const pc = await aparelho(browser, nuvem, baseURL, 'Desktop Chrome');
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page, 'Pacientes');
  const cel = await aparelho(browser, nuvem, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page);
  // Só agora o PC traz os pacientes (como ao importar a versão antiga).
  await pc.page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(pc.page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
  await sincronizarAgora(pc.page);
  await sincronizarAgora(cel.page);
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(cel.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
    { timeout: 30_000 },
  );
  await pc.contexto.close();
  await cel.contexto.close();
});

test('PC e celular entram pela mesma conta, trocam edições, resolvem um conflito e o PC desliga o celular', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'O teste já usa um PC e um celular.');
  test.setTimeout(180_000);
  const nuvem = new NuvemFalsa();
  const baseURL = info.project.use.baseURL as string;

  // PC: entra pela conta (o consultório nasce nela) e usa os pacientes de exemplo.
  const pc = await aparelho(browser, nuvem, baseURL, 'Desktop Chrome');
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page, 'Pacientes');
  await pc.page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(pc.page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
  await sincronizarAgora(pc.page);
  await expect(pc.page.getByText('Computador Windows (este aparelho)')).toBeVisible();
  // Na nuvem só há bytes cifrados, e o cofre abre pela conta: sem senha e sem kit.
  const tudo = [...nuvem.drive.values()]
    .map((f) => Buffer.from(f.dados).toString('latin1'))
    .join('');
  expect(tudo).not.toContain('Juliana');
  const cofre = ultimoCofre(nuvem);
  expect(cofre.conta).toBeTruthy();
  expect(cofre.senha).toBeUndefined();
  expect(cofre.kit).toBeUndefined();

  // Celular: entra pela mesma conta e já recebe os dados, sem senha.
  const cel = await aparelho(browser, nuvem, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page);
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click({ timeout: 30_000 });
  await expect(cel.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
    { timeout: 30_000 },
  );

  // Celular registra uma sessão; o PC recebe.
  await cel.page.getByRole('link', { name: /Juliana Castro/ }).click();
  await cel.page.getByLabel('Data').fill('2026-01-06');
  await cel.page.getByLabel('Evolução').fill('Escrita no celular.');
  await cel.page.getByRole('button', { name: 'Registrar sessão' }).click();
  await cel.page.getByRole('tab', { name: /Sessões/ }).click();
  await expect(cel.page.getByRole('list', { name: 'Sessões' })).toContainText('06/01/2026');
  await sincronizarAgora(cel.page);
  await sincronizarAgora(pc.page);
  await expect(pc.page.getByText('Celular Android', { exact: true })).toBeVisible();
  await nav(pc.page).getByRole('link', { name: 'Pacientes' }).click();
  await pc.page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await pc.page.getByRole('tab', { name: /Sessões/ }).click();
  await expect(pc.page.getByRole('list', { name: 'Sessões' })).toContainText('06/01/2026');

  // Os dois escrevem a mesma evolução sem sincronizar: as duas versões ficam.
  await editarEvolucao(pc.page, '06/01/2026', 'Versão escrita no PC.');
  await editarEvolucao(cel.page, '06/01/2026', 'Versão escrita no celular.');
  await sincronizarAgora(pc.page);
  await sincronizarAgora(cel.page);
  await sincronizarAgora(pc.page);
  const aviso = pc.page.getByRole('link', { name: /1 texto foi escrito em dois aparelhos/ });
  await expect(aviso).toBeVisible();
  await aviso.click();
  await expect(pc.page.getByText('Versão escrita no PC.', { exact: true })).toBeVisible();
  await expect(pc.page.getByText('Versão escrita no celular.', { exact: true })).toBeVisible();
  await pc.page.getByLabel('Ou escreva a versão final').fill('Versão final juntando as duas.');
  await pc.page.getByRole('button', { name: 'Salvar a versão final' }).click();
  await expect(pc.page.getByText('Nenhum conflito.')).toBeVisible();

  await sincronizarAgora(pc.page);
  await sincronizarAgora(cel.page);
  await expect(cel.page.getByRole('link', { name: /em dois aparelhos/ })).toHaveCount(0);
  await editarEvolucaoConferir(cel.page);

  // O celular bloqueia e abre de novo pela conta.
  await nav(cel.page).getByRole('link', { name: 'Configurações' }).click();
  await cel.page.getByRole('button', { name: 'Sair', exact: true }).click();
  await tocarEntrarComGoogle(cel.page);
  await expect(cel.page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible({
    timeout: 20_000,
  });

  // O celular se perde: o PC o desliga, e ele não abre mais pela conta.
  await sincronizarAgora(pc.page);
  await pc.page.getByRole('button', { name: /Desligar Celular Android/ }).click();
  await pc.page.getByRole('button', { name: 'Desligar Celular Android' }).click();
  await expect(pc.page.getByText(/Desligado em/)).toBeVisible({ timeout: 30_000 });
  await reabrir(cel.page);
  await expect(cel.page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await tocarEntrarComGoogle(cel.page);
  // Os dados dele se apagam e ele volta à primeira tela.
  await expect(cel.page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 30_000,
  });
});

test('aparelhos de antes de 28/10, com senha: passam para a conta sem perder nada', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'O teste já usa um PC e um celular.');
  test.setTimeout(180_000);
  const nuvem = new NuvemFalsa();
  const baseURL = info.project.use.baseURL as string;

  // PC "antigo": banco com senha e consultório na nuvem também com senha.
  const pc = await aparelho(browser, nuvem, baseURL, 'Desktop Chrome');
  await pc.page.goto('/');
  await pc.page.getByRole('heading', { name: 'Entrar no Psixia' }).waitFor();
  await pc.page.evaluate(
    async ([senha, token]) => {
      const w = window as unknown as {
        pedirAoBanco: (t: string, d: unknown) => Promise<unknown>;
      };
      await w.pedirAoBanco('legadoParaTeste', { senha, provedor: 'google', token, nome: 'PC' });
      localStorage.setItem('psixia.nuvem.provedor', JSON.stringify('google'));
    },
    [SENHA_ANTIGA, TOKEN_VALIDO],
  );
  expect(ultimoCofre(nuvem).senha).toBeTruthy();

  // Celular novo: a conta tem o consultório antigo, que pede a senha uma vez.
  const cel = await aparelho(browser, nuvem, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await cel.page.getByLabel('Senha antiga do Psixia').fill('senha errada!!');
  await cel.page.getByRole('button', { name: 'Continuar' }).click();
  await expect(cel.page.getByText(/Senha errada/)).toBeVisible({ timeout: 20_000 });
  await cel.page.getByLabel('Senha antiga do Psixia').fill(SENHA_ANTIGA);
  await cel.page.getByRole('button', { name: 'Continuar' }).click();
  await pularDigital(cel.page);
  await sincronizarAgora(cel.page);
  // Daí em diante, o consultório abre pela conta: sem senha nem kit na nuvem.
  const cofre = ultimoCofre(nuvem);
  expect(cofre).toMatchObject({ motivo: 'conta' });
  expect(cofre.senha).toBeUndefined();
  // O celular cadastra um paciente.
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
  await cel.page.getByRole('link', { name: 'Novo', exact: true }).click();
  await cel.page.getByLabel('Nome completo').fill('Cadastrada No Celular');
  await cel.page.getByLabel('E-mail').fill('celular@exemplo.com');
  await cel.page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await cel.page.getByLabel('CPF').fill('529.982.247-25');
  await cel.page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(cel.page.getByRole('heading', { name: 'Cadastrada No Celular' })).toBeVisible();
  await sincronizarAgora(cel.page);

  // O PC abre com a senha uma última vez e passa para a conta.
  await reabrir(pc.page);
  await pc.page.getByLabel('Senha', { exact: true }).fill(SENHA_ANTIGA);
  await pc.page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(pc.page.getByRole('heading', { name: 'Entre pela sua conta' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(pc.page.getByRole('button', { name: /Microsoft/ })).toHaveCount(0);
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page);
  await sincronizarAgora(pc.page);
  await nav(pc.page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(pc.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Cadastrada No Celular',
    { timeout: 20_000 },
  );
  // Recarregado, o PC já não pede senha: abre pela conta.
  await reabrir(pc.page);
  await expect(pc.page.getByLabel('Senha', { exact: true })).toHaveCount(0);
  await tocarEntrarComGoogle(pc.page);
  await expect(nav(pc.page)).toBeVisible({ timeout: 20_000 });
});

async function editarEvolucaoConferir(page: Page) {
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page
    .getByRole('link', { name: /Juliana Castro/ })
    .first()
    .click();
  await page.getByRole('tab', { name: /Sessões/ }).click();
  await page
    .getByRole('list', { name: 'Sessões' })
    .getByRole('button')
    .filter({ hasText: '06/01/2026' })
    .click();
  await expect(page.getByLabel('Evolução')).toHaveValue('Versão final juntando as duas.');
}

test('aparelho desligado que abre pela digital se apaga: ao abrir com internet e quando a internet volta', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'O teste já usa três aparelhos.');
  test.setTimeout(240_000);
  const nuvem = new NuvemFalsa();
  const baseURL = info.project.use.baseURL as string;
  const AVISO =
    'Este aparelho foi desligado pelo consultório. Os dados foram apagados deste aparelho.';

  // Com a ponte, como em produção: o acesso fica só na memória da aba, e depois de reabrir volta
  // pela renovação guardada no banco cifrado (é com ele que o aparelho confere a conta).
  const ponte = { ponte: true };
  const pc = await aparelho(browser, nuvem, baseURL, 'Desktop Chrome', ponte);
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page, 'Pacientes');
  await pc.page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect(pc.page.getByRole('list', { name: 'Lista de pacientes' })).toBeVisible();
  await sincronizarAgora(pc.page);

  // Celular e notebook entram pela conta e ligam a digital.
  const comDigital = async (tipo: 'Desktop Chrome' | 'Pixel 7') => {
    const a = await aparelho(browser, nuvem, baseURL, tipo, ponte);
    const avisos: string[] = [];
    a.page.on('dialog', (d) => avisos.push(d.message()));
    await ligarAutenticador(a.page);
    await a.page.goto('/');
    await tocarEntrarComGoogle(a.page);
    await a.page.getByRole('button', { name: 'Abrir com a digital ou o rosto' }).click();
    await expect(nav(a.page)).toBeVisible({ timeout: 30_000 });
    await a.page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => a.page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await sincronizarAgora(a.page);
    return { ...a, avisos };
  };
  const cel = await comDigital('Pixel 7');
  const note = await comDigital('Desktop Chrome');
  await sincronizarAgora(pc.page);
  await expect(pc.page.getByText('Celular Android', { exact: true })).toBeVisible();

  // 1) O notebook está bloqueado quando o PC o desliga. Aberto pela digital, com internet, ele
  // confere a conta antes de mostrar os dados e se apaga.
  await reabrir(note.page);
  await expect(note.page.getByRole('heading', { name: 'Psixia bloqueado' })).toBeVisible();
  await pc.page.getByRole('button', { name: /Desligar Computador/ }).click();
  await pc.page.getByRole('button', { name: /Desligar Computador/ }).click();
  await expect(pc.page.getByText(/Desligado em/)).toBeVisible({ timeout: 30_000 });
  await note.page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(note.page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 30_000,
  });
  expect(note.avisos).toContain(AVISO);

  // 2) O celular está em modo avião quando o PC o desliga: sem internet, abre pela digital como
  // sempre (não há como saber). Quando a internet volta, a sincronização descobre e ele se apaga.
  await reabrir(cel.page);
  await cel.contexto.setOffline(true);
  await sincronizarAgora(pc.page);
  await pc.page.getByRole('button', { name: /Desligar Celular Android/ }).click();
  await pc.page.getByRole('button', { name: 'Desligar Celular Android' }).click();
  await expect(pc.page.getByText(/Desligado em/)).toHaveCount(2, { timeout: 30_000 });
  await cel.page.getByRole('button', { name: /Entrar com digital/ }).click();
  await expect(nav(cel.page)).toBeVisible({ timeout: 20_000 });
  expect(cel.avisos).toEqual([]);
  await cel.contexto.setOffline(false);
  await expect(cel.page.getByRole('heading', { name: 'Entrar no Psixia' })).toBeVisible({
    timeout: 60_000,
  });
  expect(cel.avisos).toContain(AVISO);

  // O PC, que desligou os dois, continua com tudo.
  await sincronizarAgora(pc.page);
  await nav(pc.page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(pc.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Juliana Castro',
  );
  for (const a of [pc, cel, note]) await a.contexto.close();
});

test('gravou durante uma rodada e saiu do app: a gravação vai numa rodada logo depois', async ({
  browser,
}, info) => {
  // O "manda ao sair" pegava carona na rodada que já tinha passado do envio, e a gravação ficava
  // no celular até abrir o app de novo.
  test.skip(info.project.name !== 'desktop-chromium', 'Um celular só, com a rede controlada.');
  test.setTimeout(120_000);
  const nuvem = new NuvemFalsa();
  const cel = await aparelho(browser, nuvem, info.project.use.baseURL as string, 'Pixel 7');
  // A rede do teste: depois do envio de uma rodada, segura os pedidos seguintes (a leitura da nuvem).
  let segurarDepoisDoEnvio = false;
  let segurando = false;
  let soltar = () => {};
  const presa = new Promise<void>((ok) => {
    soltar = ok;
  });
  const envios: string[] = [];
  await cel.contexto.route('https://www.googleapis.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'POST' && req.url().includes('/upload/')) {
      envios.push(req.url());
      if (segurarDepoisDoEnvio) {
        segurarDepoisDoEnvio = false;
        segurando = true;
      }
    } else if (segurando && req.method() !== 'OPTIONS') {
      await presa;
    }
    return route.fallback();
  });
  const cadastrar = async (nome: string, cpf: string) => {
    await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
    await cel.page.getByRole('link', { name: 'Novo', exact: true }).click();
    await cel.page.getByLabel('Nome completo').fill(nome);
    await cel.page.getByLabel('E-mail').fill('paciente@exemplo.com');
    await cel.page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
    await cel.page.getByLabel('CPF').fill(cpf);
    await cel.page.getByRole('button', { name: 'Cadastrar paciente' }).click();
    await expect(cel.page.getByRole('heading', { name: nome })).toBeVisible();
  };
  const pendentes = () =>
    cel.page.evaluate(async () => {
      const w = window as unknown as {
        pedirAoBanco: (t: string, d: unknown) => Promise<{ pendentes: number }>;
      };
      return (await w.pedirAoBanco('prontoParaSair', {})).pendentes;
    });

  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page, 'Pacientes');
  await sincronizarAgora(cel.page);
  // Uma gravação e a rodada que a manda; depois do envio dela, a internet fica parada.
  await cadastrar('Antes Da Rodada', '111.444.777-35');
  segurarDepoisDoEnvio = true;
  await nav(cel.page).getByRole('link', { name: 'Configurações' }).click();
  await cel.page.getByRole('link', { name: /Sincronização/ }).click();
  await cel.page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect.poll(() => segurando, { timeout: 20_000 }).toBe(true);
  // Enquanto a rodada lê a nuvem, cadastra outro paciente e sai do app (apaga a tela).
  await cadastrar('Gravada No Meio', '529.982.247-25');
  await cel.page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const enviosAntes = envios.length;
  segurando = false;
  soltar();
  await expect.poll(pendentes, { timeout: 30_000 }).toBe(0);
  expect(envios.length).toBeGreaterThan(enviosAntes);
  await cel.contexto.close();
});
