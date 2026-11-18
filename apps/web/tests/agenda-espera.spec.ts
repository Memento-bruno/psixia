// Grupo F (06/11): lista de espera, horário livre na Agenda, confirmar a sessão com um toque, link
// de agendamento e Kit WhatsApp Business. Só dados inventados (o banco de exemplo).
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

/** A próxima terça (nunca hoje), no fuso de São Paulo, e quantos dias faltam. */
function proximaTerca() {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const d = new Date(`${hoje}T12:00:00Z`);
  let dias = (2 - d.getUTCDay() + 7) % 7 || 7;
  // Fugir dos feriados nacionais de terça (Carnaval e afins): mais uma semana.
  const iso = (n: number) => new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  if (['02-17', '02-10', '03-03', '04-21', '11-02', '12-25'].includes(iso(dias).slice(5)))
    dias += 7;
  return { data: iso(dias), dias };
}

async function abrirDia(page: Page, dias: number) {
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Dia' }).click();
  for (let i = 0; i < dias; i++) await page.getByRole('button', { name: 'Próximo' }).click();
}

test('lista de espera, horário livre e confirmação da sessão', async ({ page }) => {
  const { data, dias } = proximaTerca();
  await usarExemplo(page);

  // Configurações › Horários de atendimento, e depois Google Agenda e Outlook (link de agendamento).
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Horários de atendimento/ }).click();
  const horario = page.getByRole('form', { name: 'Horário de atendimento' });
  // Formulário novo (15/11): vem com segunda a sexta das 8h às 18h; a terça fica das 8h às 12h.
  await expect(horario.getByLabel('Começo do período 1 de terça')).toHaveValue('08:00');
  await horario.getByLabel('Fim do período 1 de terça').fill('12:00');
  await horario.getByRole('button', { name: 'Salvar horário' }).click();
  await expect(horario.getByRole('status')).toHaveText('Salvo.');
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  const link = page.getByRole('form', { name: 'Agendamento pelo paciente' });
  await link.getByLabel('Link da sua página de agendamento').fill('calendar.app.google/x');
  await link.getByRole('button', { name: 'Salvar link' }).click();
  await expect(link.getByText(/começando por https/)).toBeVisible();
  await link
    .getByLabel('Link da sua página de agendamento')
    .fill('https://calendar.app.google/exemplo');
  await link.getByRole('button', { name: 'Salvar link' }).click();
  await expect(link.getByRole('button', { name: 'Copiar: link de agendamento' })).toBeVisible();

  // Pacientes › Lista de espera: uma pessoa nova, de prioridade alta, só às terças de manhã.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Lista de espera' }).click();
  await expect(page.getByRole('heading', { name: 'Lista de espera', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Adicionar' }).click();
  const form = page.getByRole('form', { name: 'Adicionar à lista de espera' });
  await form.getByLabel('Nome').fill('Pessoa Inventada da Espera');
  await form.getByRole('button', { name: 'Salvar' }).click();
  await expect(form.getByText(/celular ou e-mail/)).toBeVisible();
  await form.getByLabel('Celular').fill('(11) 98888-7777');
  await form.getByRole('button', { name: 'terça' }).click();
  await form.getByRole('button', { name: 'Manhã' }).click();
  await form.getByRole('radio', { name: 'Alta' }).click();
  await form.getByRole('button', { name: 'Salvar' }).click();
  const lista = page.getByRole('list', { name: 'Lista de espera' });
  await expect(lista).toContainText('Pessoa Inventada da Espera');
  await expect(lista).toContainText('ter · manhã');
  await expect(lista).toContainText('Prioridade alta');

  // Agenda (Dia), na terça: os horários livres e quem combina.
  await abrirDia(page, dias);
  const livres = page.getByRole('region', { name: 'Horários livres' });
  await expect(livres.getByRole('button', { name: /^0[89]:00|^1[01]:00/ })).toHaveCount(4);
  await livres.getByRole('button', { name: '09:00: 1 pessoa da lista de espera' }).click();
  let dialogo = page.getByRole('dialog', { name: 'Horário livre' });
  const whats = dialogo.getByRole('link', {
    name: 'Avisar Pessoa Inventada da Espera pelo WhatsApp',
  });
  await expect(whats).toHaveAttribute('href', /wa\.me\/5511988887777\?text=.*Abriu%20um%20hor/);
  await dialogo.getByRole('button', { name: 'Fechar' }).click();

  // Uma sessão agendada na terça às 10:00: pedir a confirmação e marcar "Confirmada".
  await page.getByRole('main').getByRole('button', { name: 'Agendar nova sessão' }).click();
  const agendar = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await agendar.getByRole('searchbox', { name: 'Buscar paciente' }).fill('a');
  await agendar.getByRole('list', { name: 'Pacientes ativos' }).getByRole('button').first().click();
  await agendar.getByLabel('Data').fill(data);
  await agendar.getByLabel('Hora').fill('10:00');
  await agendar.getByRole('button', { name: 'Agendar', exact: true }).click();
  await agendar.getByRole('button', { name: 'Pronto' }).click();
  const doDia = page.getByRole('list', { name: 'Sessões do dia' });
  const confirmar = doDia.getByRole('button', { name: /marcar como confirmada/ });
  await expect(confirmar).toBeVisible();
  await expect(livres.getByRole('button', { name: /^10:00/ })).toHaveCount(0);
  await confirmar.click();
  await expect(doDia.getByRole('link').getByText('Confirmada', { exact: true })).toBeVisible();
  await expect(doDia.getByRole('button', { name: /confirmada \(tocar desfaz\)/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Cancelar a sessão: o horário fica livre e a Agenda já mostra quem da lista combina.
  page.once('dialog', (d) => void d.accept());
  await doDia.getByRole('button', { name: /cancelar sessão/ }).click();
  dialogo = page.getByRole('dialog', { name: 'Horário livre' });
  await expect(dialogo).toContainText('às 10:00');
  await expect(dialogo.getByRole('list', { name: 'Quem combina' })).toContainText(
    'Pessoa Inventada da Espera',
  );
  // Pessoa nova vira paciente pelo cadastro, já preenchido.
  await dialogo.getByRole('link', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Novo paciente' })).toBeVisible();
  await expect(page.getByLabel('Nome completo')).toHaveValue('Pessoa Inventada da Espera');
  await expect(page.getByLabel('Celular')).toHaveValue('(11) 98888-7777');
});

test('Kit WhatsApp Business: textos prontos com os dados profissionais', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Campanhas' }).click();
  await page.getByRole('link', { name: 'Kit WhatsApp Business' }).click();
  await expect(
    page.getByRole('heading', { name: 'Kit WhatsApp Business', level: 1 }),
  ).toBeVisible();
  for (const nome of [
    'Mensagem de saudação',
    'Mensagem de ausência',
    'Valores e forma de pagamento',
    'Endereço do consultório',
    'Atendimento online',
    'Remarcar sessão',
    'Chave Pix',
  ])
    await expect(page.getByRole('region', { name: nome, exact: true })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Valores e forma de pagamento' }),
  ).not.toContainText('R$');
  await expect(page.getByRole('region', { name: 'Etiquetas sugeridas' })).toContainText(
    'Lista de espera',
  );
  // A chave Pix entra na resposta /pix e fica guardada.
  await page.getByLabel('Sua chave Pix (para a resposta /pix)').fill('consultorio@exemplo.com');
  await page.getByLabel('Sua chave Pix (para a resposta /pix)').blur();
  const pix = page.getByRole('region', { name: 'Chave Pix', exact: true });
  await expect(pix).toContainText('consultorio@exemplo.com');
  await pix.getByRole('button', { name: 'Copiar: Chave Pix' }).click();
  await expect(pix.getByRole('button', { name: 'Copiar: Chave Pix' })).toContainText('Copiado');
  await page.reload();
  await expect(page.getByRole('region', { name: 'Chave Pix', exact: true })).toContainText(
    'consultorio@exemplo.com',
    { timeout: 20_000 },
  );
});

test('convênio: autorização com contador e exportação TISS', async ({ page }) => {
  await usarExemplo(page);
  // Um convênio com o registro na ANS e o código do prestador.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Tipos de paciente e convênios/ }).click();
  const convenios = page.getByRole('region', { name: 'Convênios' });
  await convenios.getByRole('button', { name: 'Cadastrar' }).click();
  await convenios.getByLabel('Nome').fill('Convênio Inventado');
  await convenios.getByLabel('Desde').fill('2020-01-01');
  await convenios.getByLabel('Registro na ANS').fill('123456');
  await convenios.getByLabel('Seu código no convênio').fill('9876');
  await convenios.getByRole('button', { name: 'Salvar' }).click();
  await expect(convenios).toContainText('Convênio Inventado');

  // O paciente passa a ser do convênio; a ficha ganha a seção Convênio.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: /Mariana Duarte/ }).click();
  await page.getByRole('tab', { name: 'Cadastro' }).click();
  await page.getByRole('button', { name: 'Editar Atendimento' }).click();
  await page.getByLabel('Tipo de paciente').selectOption({ label: 'Convênio' });
  await page.getByLabel('Qual convênio').selectOption({ label: 'Convênio Inventado' });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await page.getByRole('tab', { name: 'Convênio' }).click();
  const secao = page.getByRole('region', { name: 'Autorizações do convênio' });
  await secao.getByRole('button', { name: 'Nova autorização' }).click();
  const form = secao.getByRole('form', { name: 'Nova autorização' });
  await form.getByLabel('Sessões autorizadas').fill('2');
  await form.getByLabel('Número da guia').fill('555');
  await form.getByLabel('Carteirinha do paciente').fill('0001');
  await form.getByLabel('Válida desde').fill('2000-01-01');
  await form.getByRole('button', { name: 'Salvar' }).click();
  const linha = secao.getByRole('list', { name: 'Autorizações' }).getByRole('listitem');
  await expect(linha).toContainText('Guia 555');
  await expect(linha).toContainText(/\d+ de 2 sessões usadas/);

  // Exportar o lote: sem os dados profissionais, o app diz o que falta.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Tipos de paciente e convênios/ }).click();
  const tiss = page.getByRole('region', { name: 'Autorizações e guias TISS' });
  await tiss.getByRole('button', { name: 'Conferir e exportar' }).click();
  await expect(tiss.getByRole('alert')).toContainText('Dados profissionais');
});
