// Agenda pública, fase 7 (ADR 0028): o paciente entra com o Google (de mentira, aqui), pede o 1º
// horário pela ficha, a psicóloga cadastra e libera, e ele passa a reservar e cancelar sozinho. A
// reserva vira sessão no app; o servidor nunca vê nome, e-mail ou o número da conta. O Google é
// falso (chaves geradas aqui); o servidor da agenda e o app rodam de verdade. Só dados inventados.
import { type BrowserContext, expect, test } from '@playwright/test';
import { esquecerChaves } from '../../../servidor/agenda/login';
import { esquecerMemoria } from '../../../servidor/agenda/worker';
import { nav, usarExemplo } from './apoio';
import { AGENDA, dadosProfissionais, redirecionar, servidorDaAgenda } from './servidorAgenda';

const GOOGLE_ID = 'app-de-teste.apps.googleusercontent.com';
const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const json64 = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

/** Um Google de mentira: as chaves públicas e a troca do código por um id_token assinado aqui. */
async function googleFalso() {
  const chave = (await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', chave.publicKey);
  let nonce = '';
  const pedidos: string[] = [];
  const buscar = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    pedidos.push(`${u} ${init?.body ?? ''}`);
    if (u.includes('certs')) return Response.json({ keys: [{ ...jwk, kid: 'k1' }] });
    const seg = Math.floor(Date.now() / 1000);
    const cab = json64({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
    const corpo = json64({
      iss: 'https://accounts.google.com',
      aud: GOOGLE_ID,
      sub: '109876543210',
      email: 'maria.inventada@example.com',
      name: 'Maria Inventada Silva',
      nonce,
      iat: seg,
      exp: seg + 3600,
    });
    const sig = await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      chave.privateKey,
      new TextEncoder().encode(`${cab}.${corpo}`),
    );
    return Response.json({ id_token: `${cab}.${corpo}.${b64url(new Uint8Array(sig))}` });
  }) as typeof fetch;
  return {
    pedidos,
    buscar,
    /** A tela do Google: aceita na hora e volta para a agenda com o código. */
    async ligar(contexto: BrowserContext) {
      await contexto.route('https://accounts.google.com/**', async (route) => {
        const u = new URL(route.request().url());
        nonce = u.searchParams.get('nonce') ?? '';
        const volta = new URL(u.searchParams.get('redirect_uri') ?? '');
        volta.searchParams.set('code', 'codigo-de-mentira');
        volta.searchParams.set('state', u.searchParams.get('state') ?? '');
        await route.fulfill(redirecionar(volta.toString()));
      });
    },
  };
}

test('paciente entra com o Google, é liberado e reserva e cancela sozinho', async ({ page }) => {
  test.setTimeout(240_000);
  esquecerChaves();
  const google = await googleFalso();
  const srv = servidorDaAgenda(page, {
    SERVIDOR_SEGREDO: 'segredo-do-servidor-de-teste-com-32-letras-ou-mais',
    LOGIN_GOOGLE_ID: GOOGLE_ID,
    LOGIN_GOOGLE_SEGREDO: 'segredo-do-app-de-teste',
    BUSCAR_LOGIN: google.buscar,
  });
  await srv.ligar();
  await usarExemplo(page);
  await dadosProfissionais(page);
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  await page.evaluate(() => {
    location.hash = '#/configuracoes/horarios';
  });
  await page
    .getByRole('form', { name: 'Horário de atendimento' })
    .getByRole('button', { name: 'Salvar horário' })
    .click();
  await expect(page.getByRole('status').filter({ hasText: 'Salvo.' })).toBeVisible();
  await page.evaluate(() => {
    location.hash = '#/configuracoes/agenda';
  });
  const secao = page.getByRole('region', { name: 'Agenda pública' });
  await secao.getByLabel('Endereço da sua agenda').fill('joana-inventada');
  await secao.getByRole('button', { name: 'Criar meu link' }).click();
  await expect(secao.getByRole('list', { name: 'Links da agenda' })).toBeVisible();
  // WhatsApp e reserva automática ligada (2 horários futuros, cancela até 24 h antes).
  const prefs = secao.getByRole('form', { name: 'Como a agenda aparece' });
  await prefs.getByLabel('WhatsApp para agendamento').fill('(11) 98888-7777');
  await prefs
    .getByRole('radiogroup', { name: 'Paciente liberado reserva sozinho' })
    .getByRole('radio', { name: 'Ligada', exact: true })
    .click();
  await prefs.getByRole('button', { name: 'Salvar' }).click();
  await expect(prefs.getByRole('status')).toHaveText('Salvo.');
  await secao.getByRole('button', { name: 'Publicar agora' }).click();
  await expect(secao.getByRole('status').first()).toContainText(/Publicada|Nada mudou/);

  // O paciente: outro navegador. Entra com o Google; a página só sabe o nome pelo fragmento.
  esquecerMemoria();
  const { viewport, isMobile, hasTouch, userAgent, deviceScaleFactor } = test.info().project.use;
  const visitante = await page
    .context()
    .browser()
    ?.newContext({
      locale: 'pt-BR',
      ...(viewport ? { viewport } : {}),
      ...(isMobile !== undefined ? { isMobile } : {}),
      ...(hasTouch !== undefined ? { hasTouch } : {}),
      ...(userAgent ? { userAgent } : {}),
      ...(deviceScaleFactor ? { deviceScaleFactor } : {}),
    });
  if (!visitante) throw new Error('sem navegador');
  await srv.ligar(visitante);
  await google.ligar(visitante);
  await visitante.route('https://wa.me/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>WhatsApp (de mentira)</title>' }),
  );
  const v = await visitante.newPage();
  const erros: string[] = [];
  // Nada sai para a internet de verdade: só a agenda, o Google de mentira e o WhatsApp de mentira.
  const fora: string[] = [];
  v.on('request', (r) => {
    const u = r.url();
    if (
      !u.startsWith(AGENDA) &&
      !u.startsWith('https://accounts.google.com/') &&
      !u.startsWith('https://wa.me/') &&
      !u.startsWith('data:') &&
      !u.startsWith('blob:')
    )
      fora.push(u);
  });
  v.on('console', (m) => {
    if (m.type() === 'error') erros.push(m.text());
  });
  await v.goto(`${AGENDA}/joana-inventada`);
  const conta = v.getByRole('region', { name: 'Sua conta' });
  await expect(conta).toContainText('O login só confirma quem você é');
  await conta.getByRole('link', { name: 'Entrar com Google' }).click();
  await expect(conta).toContainText('Você entrou como Maria Inventada Silva.');
  await expect(conta).toContainText('O primeiro horário é combinado pelo WhatsApp.');
  expect(v.url()).toBe(`${AGENDA}/joana-inventada`);
  // Só identidade: nada de agenda, Drive ou contatos na ida nem na troca do código.
  expect(google.pedidos.join('\n')).not.toMatch(/calendar|drive|contacts/i);

  // Ainda não liberado: o 1º horário é pela ficha, com nome e e-mail já preenchidos.
  const primeiro = v.locator('.semana.atual .h.livre').first();
  await primeiro.click();
  const ficha = v.getByRole('dialog', { name: 'Pedir este horário' });
  await expect(ficha.getByLabel('Nome completo', { exact: true })).toHaveValue(
    'Maria Inventada Silva',
  );
  await expect(ficha.getByLabel('E-mail')).toHaveValue('maria.inventada@example.com');
  await ficha.getByLabel('CPF').fill('52998224725');
  await ficha.getByLabel('Celular (WhatsApp)').fill('11977776666');
  await ficha.getByRole('checkbox', { name: /Autorizo que Joana Inventada Araújo/ }).check();
  await ficha.getByRole('button', { name: 'Pedir pelo WhatsApp' }).click();
  await expect(v).toHaveTitle('WhatsApp (de mentira)');

  // A psicóloga: o pedido chega com a conta; "Cadastrar e agendar" liga a conta ao paciente.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('link', { name: /Pedidos de horário/ }).click();
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  const cartao = page
    .getByRole('region', { name: 'Pedidos em aberto' })
    .getByRole('listitem', { name: 'Maria Inventada Silva' });
  await cartao.getByRole('button', { name: 'Cadastrar e agendar' }).click();
  const agendar = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await agendar.getByRole('button', { name: 'Agendar', exact: true }).click();
  await agendar.getByRole('button', { name: 'Pronto' }).click();

  // Na ficha da paciente: esperando o 1º atendimento; "Liberar agora" libera antes.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: /Maria Inventada Silva/ }).click();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  const bloco = page.getByRole('region', { name: 'Reserva pela agenda pública' });
  await expect(bloco).toContainText('Esperando o 1º atendimento');
  await bloco.getByRole('button', { name: 'Liberar agora' }).click();
  await expect(bloco).toContainText('Liberada.');
  await expect(bloco.getByRole('button', { name: 'Revogar' })).toBeVisible();
  // A próxima busca avisa o servidor.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('link', { name: /Pedidos de horário/ }).click();
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  await expect
    .poll(
      () =>
        srv.bancos
          .get('joana-inventada')
          ?.db.prepare('SELECT liberada FROM contas')
          .all()
          .map((l) => l.liberada) ?? [],
    )
    .toEqual([1]);

  // O paciente volta à página: agora reserva na hora.
  esquecerMemoria();
  await v.goto(`${AGENDA}/joana-inventada`);
  await expect(conta).toContainText('Toque num horário livre para reservar na hora.');
  // Um horário daqui a 3 dias ou mais, para caber o prazo de cancelar (24 h).
  const minimo = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const datas = () =>
    v
      .locator('.semana.atual .h.livre')
      .evaluateAll((bs) => bs.map((b) => b.getAttribute('data-data') ?? ''));
  if (!(await datas()).some((d) => d >= minimo))
    await v
      .getByRole('navigation', { name: 'Semanas' })
      .getByRole('button', { name: /Próxima/ })
      .click();
  const data = (await datas()).find((d) => d >= minimo) as string;
  expect(data).toBeTruthy();
  await v.locator(`.semana.atual .h.livre[data-data="${data}"]`).first().click();
  const reservar = v.getByRole('dialog', { name: 'Reservar este horário' });
  await expect(reservar).toContainText('cancele por esta página até 24 h antes');
  await reservar.getByRole('button', { name: 'Reservar' }).click();
  const pronto = v.getByRole('dialog', { name: 'Horário reservado' });
  await expect(pronto.getByRole('link', { name: 'Adicionar ao Google Agenda' })).toHaveAttribute(
    'href',
    /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/,
  );
  const baixar = v.waitForEvent('download');
  await pronto.getByRole('button', { name: 'Baixar para a agenda (.ics)' }).click();
  expect((await baixar).suggestedFilename()).toBe('horario.ics');
  await pronto.getByRole('button', { name: 'Fechar' }).click();
  await expect(conta.getByRole('heading', { name: 'Seus horários' })).toBeVisible();

  // O servidor guardou o código embaralhado e o horário; nada da pessoa.
  const noServidor = JSON.stringify(
    ['pedidos', 'contas', 'reservas'].map((t) =>
      srv.bancos.get('joana-inventada')?.db.prepare(`SELECT * FROM ${t}`).all(),
    ),
  );
  expect(noServidor).not.toMatch(/Maria|maria|example|109876543210|52998224725|97777/);

  // A psicóloga busca: a reserva vira sessão e aparece em "Reservas pela página".
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  const reservas = page.getByRole('region', { name: 'Reservas pela página' });
  await expect(reservas.getByRole('listitem', { name: 'Maria Inventada Silva' })).toContainText(
    'Na agenda',
  );

  // O paciente cancela (bem antes de 24 h): a sessão sai da agenda dela na busca seguinte.
  await conta
    .getByRole('button', { name: /^Cancelar / })
    .first()
    .click();
  await expect(conta.getByRole('heading', { name: 'Seus horários' })).toBeHidden();
  await page.getByRole('button', { name: 'Buscar agora' }).click();
  await expect(reservas.getByRole('listitem', { name: 'Maria Inventada Silva' })).toContainText(
    'Cancelada pelo paciente',
  );
  expect(erros).toEqual([]);
  expect(fora).toEqual([]);
  await visitante.close();
});
