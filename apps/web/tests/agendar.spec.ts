// "Agendar nova sessão" (pedido do Bruno, 30/10): só reserva o horário, e o horário fica travado.
import { expect, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

// Um dia bem no futuro, sem nada dos exemplos.
const DIA = '2030-03-12';

test('agendar nova sessão reserva o horário e não deixa marcar outra por cima', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Financeiro' }).click();

  const agendar = async (busca: string, nome: RegExp) => {
    await page.getByRole('button', { name: 'Agendar nova sessão' }).click();
    const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
    await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill(busca);
    await dialogo
      .getByRole('list', { name: 'Pacientes ativos' })
      .getByRole('button', { name: nome })
      .first()
      .click();
    await dialogo.getByLabel('Data').fill(DIA);
    await dialogo.getByLabel('Hora').fill('10:00');
    await dialogo.getByLabel('Minutos').fill('50');
    return dialogo;
  };

  let dialogo = await agendar('carlos', /Carlos Eduardo Nunes/);
  await expect(dialogo.getByRole('region', { name: 'Agenda do dia' })).toContainText(
    'Nenhum horário ocupado',
  );
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(dialogo).toContainText('o horário está reservado');
  await dialogo.getByRole('button', { name: 'Pronto' }).click();

  // Outro paciente no mesmo horário: travado.
  dialogo = await agendar('a', /./);
  await expect(dialogo.getByRole('alert')).toContainText('Carlos Eduardo Nunes às 10:00');
  await expect(dialogo.getByRole('button', { name: 'Agendar', exact: true })).toBeDisabled();
  // Logo depois da outra, libera.
  await dialogo.getByLabel('Hora').fill('10:50');
  await expect(dialogo.getByRole('alert')).toHaveCount(0);
  await expect(dialogo.getByRole('region', { name: 'Agenda do dia' })).toContainText('10:00–10:50');
  await dialogo.getByRole('button', { name: 'Fechar' }).click();
  await expect(dialogo).toHaveCount(0);

  // Também pela Agenda.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Dia' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Agendar nova sessão' }).click();
  dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('carlos');
  await dialogo.getByRole('button', { name: /Carlos Eduardo Nunes/ }).click();
  await dialogo.getByLabel('Data').fill(DIA);
  await dialogo.getByLabel('Hora').fill('10:20');
  await expect(dialogo.getByRole('alert')).toContainText('Horário travado');
});
