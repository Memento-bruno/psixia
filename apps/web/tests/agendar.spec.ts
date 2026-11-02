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

// A segunda e a quarta da semana que vem, no fuso de São Paulo (o do navegador nos testes).
function semanaQueVem() {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const d = new Date(`${hoje}T12:00:00Z`);
  const segunda = new Date(d.getTime() + (8 - (d.getUTCDay() || 7)) * 86_400_000);
  const dia = (n: number) =>
    new Date(segunda.getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return { segunda: dia(0), quarta: dia(2), br };
}

test('o + num horário do futuro abre "Agendar nova sessão" com o dia e a hora', async ({
  page,
}, info) => {
  const celular = info.project.name === 'celular-chromium';
  const { segunda, br } = semanaQueVem();
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Semana' }).click();
  await page.getByRole('button', { name: 'Próximo' }).click();
  if (celular)
    await page
      .getByRole('button', { name: `Marcar sessão em ${br(segunda)}`, exact: true })
      .click();
  else await page.getByRole('button', { name: `Marcar sessão em ${br(segunda)} às 10:00` }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('carlos');
  await dialogo.getByRole('button', { name: /Carlos Eduardo Nunes/ }).click();
  await expect(dialogo.getByLabel('Data')).toHaveValue(segunda);
  if (!celular) await expect(dialogo.getByLabel('Hora')).toHaveValue('10:00');
  await dialogo.getByLabel('Hora').fill('10:00');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(dialogo).toContainText('o horário está reservado');
  await dialogo.getByRole('button', { name: 'Pronto' }).click();
  await expect(page.getByRole('link', { name: /^10:00, Carlos Eduardo Nunes/ })).toBeVisible();
});

test('arrastar a sessão agendada muda o dia e a hora, com desfazer', async ({ page }, info) => {
  const celular = info.project.name === 'celular-chromium';
  const { segunda, quarta, br } = semanaQueVem();
  await usarExemplo(page);
  // Agenda Carlos na segunda que vem às 10:00.
  await page.getByRole('button', { name: 'Agendar nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('carlos');
  await dialogo.getByRole('button', { name: /Carlos Eduardo Nunes/ }).click();
  await dialogo.getByLabel('Data').fill(segunda);
  await dialogo.getByLabel('Hora').fill('10:00');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pronto' }).click();

  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Semana' }).click();
  await page.getByRole('button', { name: 'Próximo' }).click();
  const bloco = page.getByRole('link', { name: /^10:00, Carlos Eduardo Nunes/ });
  await expect(bloco).toBeVisible();
  const caixa = await bloco.boundingBox();
  if (!caixa) throw new Error('sem o bloco');

  if (celular) {
    // No toque: segura parado um instante, arrasta até a quarta e escolhe a hora.
    const quartaCaixa = await page.getByRole('region', { name: /^quarta-feira/ }).boundingBox();
    if (!quartaCaixa) throw new Error('sem a quarta');
    const cdp = await page.context().newCDPSession(page);
    const toque = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      x: number,
      y: number,
    ) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    const x0 = caixa.x + 30;
    const y0 = caixa.y + caixa.height / 2;
    await toque('touchStart', x0, y0);
    await page.waitForTimeout(600);
    const y1 = quartaCaixa.y + 20;
    for (let i = 1; i <= 10; i++) await toque('touchMove', x0, y0 + ((y1 - y0) * i) / 10);
    await toque('touchEnd', x0, y1);
    const mover = page.getByRole('dialog', { name: 'Mudar de horário' });
    await expect(mover.getByLabel('Dia')).toHaveValue(quarta);
    await expect(mover.getByLabel('Hora')).toHaveValue('10:00');
    await mover.getByLabel('Hora').fill('14:00');
    await mover.getByRole('button', { name: 'Mover' }).click();
  } else {
    // Com o mouse: até a coluna da quarta, quatro horas abaixo (52 px por hora).
    const coluna = await page
      .getByRole('button', { name: `Marcar sessão em ${br(quarta)} às 10:00` })
      .boundingBox();
    if (!coluna) throw new Error('sem a quarta');
    const x0 = caixa.x + caixa.width / 2;
    const y0 = caixa.y + 10;
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 10, y0 + 10);
    await page.mouse.move(coluna.x + coluna.width / 2, coluna.y + 10 + 4 * 52, { steps: 8 });
    await expect(page.getByText(/^14:00 a 14:50$/)).toBeVisible();
    await page.mouse.up();
  }
  await expect(page.getByRole('status')).toContainText(
    'Sessão de Carlos Eduardo Nunes movida para qua',
  );
  await expect(page.getByRole('link', { name: /^14:00, Carlos Eduardo Nunes/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^10:00, Carlos Eduardo Nunes/ })).toHaveCount(0);
  // Soltar não abre a sessão.
  await expect(page.getByRole('heading', { name: 'Agenda', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('link', { name: /^10:00, Carlos Eduardo Nunes/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^14:00, Carlos Eduardo Nunes/ })).toHaveCount(0);
});
