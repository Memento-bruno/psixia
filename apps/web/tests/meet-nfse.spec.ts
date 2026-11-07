// Grupo meet-nfse (06/11): "Entrar no Meet" no Início e na ficha, e a NFS-e com passo a passo,
// marca de emitida com o número e o filtro do que falta. Banco de exemplo (pessoas inventadas).
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

async function ir(page: Page, url: string) {
  await page.evaluate((u) => {
    location.hash = `#${u}`;
  }, url);
}

/** Simula a psicóloga saindo e voltando para o app (a tela recalcula ao voltar). */
async function voltarParaOApp(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

test('Entrar no Meet: o cartão do Início e o botão da ficha aparecem na hora da sessão', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // Um dia fixo (fuso do app); a sessão online é às 10:00, com 10 minutos. O relógio anda em
  // passos de menos de 10 minutos: mais que isso parado, o app se bloqueia (como deve).
  const hora = (h: string) => page.clock.setFixedTime(new Date(`2026-11-10T${h}:00-03:00`));
  await hora('09:40');
  await usarExemplo(page);
  await page.getByRole('list', { name: 'Lista de pacientes' }).getByRole('link').first().click();
  await expect(page.getByRole('tablist', { name: 'Seções da ficha' })).toBeVisible();
  const id = /#\/pacientes\/([^/?]+)/.exec(page.url())?.[1] ?? '';
  const nome = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
  expect(id).not.toBe('');

  await ir(page, `/pacientes/${id}/sessoes/nova?data=2026-11-10&hora=10:00`);
  await page.getByLabel('Sessão online (por vídeo)').check();
  await page.getByLabel('Link da chamada').fill('https://meet.google.com/abc-defg-hij');
  await page.getByText('Objetivo, observações e duração').click();
  await page.getByLabel('Minutos').fill('10');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect(
    page.getByRole('link', { name: 'https://meet.google.com/abc-defg-hij' }),
  ).toBeVisible();

  // 09:40: o cartão mostra a sessão, mas o botão ainda não.
  await nav(page).getByRole('link', { name: 'Início' }).click();
  const cartao = page.getByRole('region', { name: 'Próxima sessão online' });
  await expect(cartao).toContainText(nome);
  await expect(cartao).toContainText('Hoje às 10:00');
  await expect(cartao.getByRole('link', { name: 'Entrar no Meet' })).toHaveCount(0);

  // 09:46: ao voltar para o app, o botão aparece (15 min antes).
  await hora('09:46');
  await voltarParaOApp(page);
  await expect(cartao).toContainText('Começa em 14 min, às 10:00');
  await expect(cartao.getByRole('link', { name: 'Entrar no Meet' })).toHaveAttribute(
    'href',
    'https://meet.google.com/abc-defg-hij',
  );

  // Na ficha do paciente, o mesmo botão.
  await cartao.getByRole('link', { name: nome }).click();
  await expect(page.getByRole('link', { name: 'Entrar no Meet' })).toHaveAttribute(
    'href',
    'https://meet.google.com/abc-defg-hij',
  );

  await hora('09:54');
  await nav(page).getByRole('link', { name: 'Início' }).click();
  await hora('10:02');
  await voltarParaOApp(page);
  await expect(cartao).toContainText('Agora, até 10:10');
  // 10:11: a sessão acabou; o cartão some.
  await hora('10:11');
  await voltarParaOApp(page);
  await expect(cartao).toHaveCount(0);
});

test('NFS-e: passo a passo, marcar emitida com o número e filtrar o que falta', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await usarExemplo(page);
  await ir(page, '/financeiro/recibos');
  await page.getByRole('radio', { name: 'NFS-e (PJ)' }).click();

  // Primeira vez: o passo a passo aberto, com o serviço favorito e os tomadores do mês.
  const primeira = page.getByRole('region', { name: 'Primeira vez no Emissor Nacional' });
  await expect(primeira.getByText('Cadastre o serviço como favorito')).toBeVisible();
  await expect(primeira.getByText('04.16.01 - Psicologia e psicanálise')).toBeVisible();
  await expect(
    primeira.getByRole('list', { name: 'Tomadores do mês' }).getByRole('listitem').first(),
  ).toBeVisible();
  await primeira.getByRole('button', { name: 'Já fiz o cadastro' }).click();
  await expect(primeira.getByText('Cadastre o serviço como favorito')).toHaveCount(0);

  const falta = page.getByRole('radio', { name: /^Falta emitir/ });
  await expect(falta).toHaveAttribute('aria-checked', 'true');
  const antes = Number((await falta.textContent())?.replace(/\D/g, ''));
  expect(antes).toBeGreaterThan(0);

  const form = page.getByRole('form', { name: /^NFS-e de / }).first();
  await form.getByLabel('Número da NFS-e').fill('12a');
  await form.getByRole('button', { name: 'Marcar NFS-e emitida' }).click();
  await expect(page.getByRole('alert')).toContainText('só algarismos');
  await form.getByLabel('Número da NFS-e').fill('1234');
  await form.getByRole('button', { name: 'Marcar NFS-e emitida' }).click();
  await expect(falta).toHaveText(`Falta emitir${antes - 1}`);

  await page.getByRole('radio', { name: /^Emitidas/ }).click();
  const notas = page.getByRole('list', { name: /^Notas de / });
  await expect(notas.getByRole('listitem')).toHaveCount(1);
  await expect(notas).toContainText('NFS-e nº 1234 emitida');
  await notas.getByRole('button', { name: 'Desmarcar' }).click();
  await expect(page.getByText('Nenhuma nota marcada como emitida neste mês.')).toBeVisible();
  await expect(falta).toHaveText(`Falta emitir${antes}`);
});
