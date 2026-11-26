// Detalhe do mês no Financeiro (pedido do Bruno, 02/11): tocar no mês da tabela abre as sessões,
// cobra quem deve, troca pago/não pago e cria uma campanha só para quem deve aquele mês.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

const NOMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

// O banco de exemplo põe as dívidas 4, 7 e 14 dias antes de hoje. O teste abre o mês da dívida mais
// antiga (14 dias atrás), que sempre tem alguém devendo, em qualquer dia do mês (antes abria o mês
// passado e falhava do dia 15 em diante). `HOJE_TESTE=2026-11-20T12:00:00-03:00` fixa o relógio do
// navegador para provar isso em dias difíceis.
test('mês a mês: abrir o mês, cobrar, marcar pago e criar a campanha de quem deve', async ({
  page,
}) => {
  const fixo = process.env.HOJE_TESTE;
  if (fixo) await page.clock.setFixedTime(new Date(fixo));
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await expect(page.getByRole('heading', { name: 'Financeiro', level: 1 })).toBeVisible();

  // O mês da dívida mais antiga do exemplo (14 dias atrás), no fuso do app.
  const base = fixo ? new Date(fixo) : new Date();
  const fuso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
  });
  const [ano, mes] = fuso
    .format(new Date(base.getTime() - 14 * 86_400_000))
    .split('-')
    .map(Number) as [number, number];
  // O ano de hoje no fuso do app (o do computador que roda o teste pode já estar no ano seguinte).
  const anoHoje = Number(fuso.format(base).slice(0, 4));
  const nome = NOMES[mes - 1] ?? '';
  // O seletor de ano fica no ano da dívida (nos primeiros dias de janeiro, o ano anterior).
  const seletorAno = page.getByRole('combobox', { name: 'Ano', exact: true });
  if (ano !== anoHoje) {
    await expect(seletorAno.first().locator('option', { hasText: String(ano) })).toBeAttached();
    await seletorAno.first().selectOption(String(ano));
    await expect(seletorAno.first()).toHaveValue(String(ano));
  }
  await page.getByRole('link', { name: `Abrir ${nome} de ${ano}` }).click();

  await expect(
    page.getByRole('heading', {
      name: `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${ano}`,
    }),
  ).toBeVisible();
  const devendo = page.getByRole('list', { name: `Devendo ${nome}` });
  await expect(devendo).toBeVisible();
  const linhas = devendo.getByRole('listitem');
  const antes = await linhas.count();
  expect(antes).toBeGreaterThan(0);

  // Cobrar abre o WhatsApp (ou o e-mail) com o texto já escrito.
  // (no banco de exemplo nem todo paciente tem celular: aí aparece o link para cadastrar).
  const cobrar = devendo.getByRole('link', { name: /^Cobrar / });
  const semContato = devendo.getByRole('link', { name: 'Cadastrar celular para cobrar' });
  await expect(cobrar.or(semContato).first()).toBeVisible();
  for (const link of await cobrar.all())
    await expect(link).toHaveAttribute('href', /wa\.me|mailto:/);

  // "Pagou" tira o paciente da lista.
  await linhas
    .first()
    .getByRole('button', { name: /como pagas$/ })
    .click();
  await expect(linhas).toHaveCount(antes - 1);

  // Trocar uma sessão na lista de sessões: a receber → paga.
  const sessoes = page.getByRole('list', { name: `Sessões de ${nome}` });
  const primeira = sessoes.getByRole('button', { name: /: a receber\. Marcar como paga$/ }).first();
  // Só com devedores de sobra: marcar a última sessão em aberto esvaziaria a lista (e a campanha).
  if (antes > 2) {
    await primeira.click();
    await page.getByRole('radio', { name: 'Pagas' }).click();
    await expect(
      sessoes.getByRole('button', { name: /: paga\. Marcar como não paga$/ }).first(),
    ).toBeVisible();
    await page.getByRole('radio', { name: /A receber/ }).click();
  }

  // Criar campanha: abre a campanha nova com quem deve aquele mês.
  const criar = page.getByRole('button', { name: 'Criar campanha' });
  // Com um devedor só, "Pagou" esvaziou a lista: não há campanha a criar.
  if (antes === 1) {
    await expect(criar).toBeDisabled();
    return;
  }
  await expect(criar).toBeEnabled();
  await criar.click();
  await expect(page).toHaveURL(/\/campanhas$/);
  const form = page.getByRole('form', { name: 'Nova campanha' });
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Nome da campanha', { exact: true })).toHaveValue(
    `Cobrança de ${nome} de ${ano}`,
  );
  await expect(form.getByLabel('Com pagamento em aberto')).toHaveValue(
    `${ano}-${String(mes).padStart(2, '0')}`,
  );
});
