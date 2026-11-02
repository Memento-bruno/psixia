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

test('mês a mês: abrir o mês, cobrar, marcar pago e criar a campanha de quem deve', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();
  await expect(page.getByRole('heading', { name: 'Financeiro', level: 1 })).toBeVisible();

  // O mês passado: no banco de exemplo sempre tem sessões, e algumas a receber.
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  const nome = NOMES[d.getMonth()] ?? '';
  const ano = d.getFullYear();
  // O seletor de ano fica no ano do mês passado (em janeiro, o ano anterior).
  const seletorAno = page.getByLabel('Ano', { exact: true });
  if ((await seletorAno.count()) > 0) await seletorAno.first().selectOption(String(ano));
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
  if (antes > 1) {
    await primeira.click();
    await page.getByRole('radio', { name: 'Pagas' }).click();
    await expect(
      sessoes.getByRole('button', { name: /: paga\. Marcar como não paga$/ }).first(),
    ).toBeVisible();
    await page.getByRole('radio', { name: /A receber/ }).click();
  }

  // Criar campanha: abre a campanha nova com quem deve aquele mês.
  const restantes = await linhas.count();
  if (restantes > 0) {
    await page.getByRole('button', { name: 'Criar campanha' }).click();
    await expect(page).toHaveURL(/\/campanhas$/);
    const form = page.getByRole('form', { name: 'Nova campanha' });
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Nome da campanha', { exact: true })).toHaveValue(
      `Cobrança de ${nome} de ${ano}`,
    );
    await expect(form.getByLabel('Com pagamento em aberto')).toHaveValue(
      `${ano}-${String(d.getMonth() + 1).padStart(2, '0')}`,
    );
  }
});
