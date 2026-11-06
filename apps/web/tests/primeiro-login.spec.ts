// A internet cai no primeiro login de uma conta nova, entre gravar o cofre e o retrato: a conta não
// pode travar (caça 3, #2). O aparelho que começou continua e manda o retrato que falta; sem ele, o
// login oferece começar de novo.
import { expect, test } from '@playwright/test';
import { nav, pularDigital, tocarEntrarComGoogle } from './apoio';
import { aparelho, Contas, cadastrar, sincronizarAgora } from './contas';

/** A rede cai em todo envio de retrato (o banco inteiro), até `contas.falhar = null`. */
function cairNoRetrato(contas: Contas) {
  contas.falhar = (metodo, url, corpo) =>
    metodo === 'POST' && url.pathname.startsWith('/upload/') && corpo.includes('"v1/retratos/')
      ? 'rede'
      : null;
}

const retratos = (contas: Contas) => contas.nomes().filter((n) => n.startsWith('v1/retratos/'));

test('a rede cai antes do retrato: o aparelho entra e manda o retrato depois', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Abre o PC e o celular por conta própria.');
  test.setTimeout(180_000);
  const contas = new Contas();
  const baseURL = info.project.use.baseURL as string;
  const pc = await aparelho(browser, contas, baseURL);
  cairNoRetrato(contas);
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await pularDigital(pc.page, 'Pacientes');
  expect(retratos(contas)).toEqual([]);
  contas.falhar = null;
  await cadastrar(pc.page, 'Paciente Do Primeiro Dia', '529.982.247-25');
  await sincronizarAgora(pc.page);
  expect(retratos(contas).length).toBeGreaterThan(0);

  // Outro aparelho entra na mesma conta, com tudo.
  const cel = await aparelho(browser, contas, baseURL, 'Pixel 7');
  await cel.page.goto('/');
  await tocarEntrarComGoogle(cel.page);
  await pularDigital(cel.page);
  await nav(cel.page).getByRole('link', { name: 'Pacientes' }).click();
  await expect(cel.page.getByRole('list', { name: 'Lista de pacientes' })).toContainText(
    'Paciente Do Primeiro Dia',
    { timeout: 30_000 },
  );
  await pc.contexto.close();
  await cel.contexto.close();
});

test('conta com o consultório pela metade (sem retrato): o login oferece começar de novo', async ({
  browser,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Abre dois navegadores por conta própria.');
  test.setTimeout(180_000);
  const contas = new Contas();
  const baseURL = info.project.use.baseURL as string;
  // O aparelho que começou o consultório perdeu a internet no retrato e nunca mais voltou.
  const perdido = await aparelho(browser, contas, baseURL);
  cairNoRetrato(contas);
  await perdido.page.goto('/');
  await tocarEntrarComGoogle(perdido.page);
  await pularDigital(perdido.page, 'Pacientes');
  await perdido.contexto.close();
  contas.falhar = null;
  expect(contas.nomes().some((n) => n.startsWith('v1/cofres/'))).toBe(true);
  expect(retratos(contas)).toEqual([]);

  const pc = await aparelho(browser, contas, baseURL);
  await pc.page.goto('/');
  await tocarEntrarComGoogle(pc.page);
  await expect(pc.page.getByRole('alert')).toContainText('não terminou de ser criado', {
    timeout: 20_000,
  });
  // O diálogo de confirmação é aceito (aparelho()).
  await pc.page.getByRole('button', { name: 'Começar de novo nesta conta' }).click();
  await pularDigital(pc.page, 'Pacientes');
  expect(retratos(contas).length).toBeGreaterThan(0);
  await cadastrar(pc.page, 'Paciente Do Recomeço', '111.444.777-35');
  await sincronizarAgora(pc.page);
  await pc.contexto.close();
});
