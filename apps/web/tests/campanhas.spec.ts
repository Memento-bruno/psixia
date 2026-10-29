// Campanhas (pedido do Bruno, 29/10): a lista de quem contatar, o WhatsApp com o texto pronto, a
// pausa depois do contato, quem pediu para não receber e o aviso do Código de Ética.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

test('campanha de inativos: WhatsApp com texto pronto, contatado e quem não quer', async ({
  page,
  context,
}) => {
  // O WhatsApp abre em outra aba; aqui ele só responde, para o teste não sair para a internet.
  await context.route('https://wa.me/**', (r) => r.fulfill({ body: 'WhatsApp' }));
  await usarExemplo(page);
  // No computador, Campanhas está no menu; no celular, no alto de Pacientes.
  const menu = nav(page).getByRole('link', { name: 'Campanhas' });
  if (await menu.count()) await menu.click();
  else await page.getByRole('link', { name: 'Campanhas' }).click();
  await expect(page.getByRole('heading', { name: 'Campanhas', level: 1 })).toBeVisible();

  // Sem próxima sessão: quem veio há pouco e não marcou.
  await page.getByRole('button', { name: /Marcar a próxima sessão/ }).click();
  const proxima = page.getByRole('region', { name: 'Marcar a próxima sessão' });
  await expect(proxima.getByRole('list', { name: 'Para contatar' })).toContainText(
    'Mariana Duarte',
  );

  await page.getByRole('button', { name: /Retomar a terapia/ }).click();
  const campanha = page.getByRole('region', { name: 'Retomar a terapia' });
  const contatar = campanha.getByRole('list', { name: 'Para contatar' });
  await expect(contatar).toContainText('Gustavo Prado');
  await expect(contatar).toContainText('José Ângelo Prado');
  // Alta nunca entra.
  await expect(campanha).not.toContainText('Igor Tavares');

  const whats = campanha.getByRole('link', { name: 'WhatsApp para Gustavo Prado' });
  await expect(whats).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/5511900000033\?text=Ol%C3%A1%2C%20Gustavo!/,
  );
  await expect(campanha.getByRole('link', { name: 'E-mail para Gustavo Prado' })).toHaveAttribute(
    'href',
    /^mailto:gustavo@exemplo\.invalid\?subject=Lembrei%20de%20voc%C3%AA/,
  );
  // José não tem contato: o app aponta o cadastro.
  await expect(contatar.getByText(/completar cadastro/)).toBeVisible();

  const aba = context.waitForEvent('page');
  await whats.click();
  await (await aba).close();
  const contatados = campanha.getByRole('list', { name: 'Já contatados' });
  await expect(contatados).toContainText('Gustavo Prado');
  await expect(contatados).toContainText('Aguardando');
  await expect(contatar).not.toContainText('Gustavo Prado');
  await expect(page.getByRole('button', { name: /Retomar a terapia/ })).toContainText(
    '1 contatados, 0 voltaram',
  );

  await campanha
    .getByRole('button', { name: 'José Ângelo Prado não quer receber mensagens' })
    .click();
  const naoQuerem = campanha.getByRole('list', { name: 'Pediram para não receber' });
  await expect(naoQuerem).toContainText('José Ângelo Prado');
  await naoQuerem.getByRole('button', { name: 'Incluir de novo' }).click();
  await expect(contatar).toContainText('José Ângelo Prado');

  // Preço ou desconto no texto: o aviso do Código de Ética aparece.
  await campanha.getByRole('button', { name: 'Editar mensagem' }).click();
  const editor = page.getByRole('form', { name: 'Editar campanha' });
  await editor.getByLabel('Mensagem').fill('Olá, {nome}! Volte com 20% de desconto.');
  await expect(editor.getByRole('alert')).toContainText('art. 20');
  await editor.getByRole('button', { name: 'Voltar ao texto sugerido' }).click();
  await expect(editor.getByRole('alert')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Salvar' }).click();
  await expect(editor).toHaveCount(0);
});
