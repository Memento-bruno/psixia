// Licença (13/11) com a cobrança desligada (15/11), e o código do autenticador no primeiro login do
// dia, que continua valendo.
import { expect, test } from '@playwright/test';
import { entrarNoApp, nav, pularDigital, simularGoogle, tocarEntrarComGoogle } from './apoio';
import { type ServidorDeLicenca, simularLicenca } from './licenca-teste';

const DIA = 86_400_000;

function servidor(parte: Partial<ServidorDeLicenca> = {}): ServidorDeLicenca {
  return {
    ate: Date.now() + 10 * DIA,
    tipo: 'teste',
    doisFatores: false,
    codigoCerto: '246810',
    conferencias: 0,
    ...parte,
  };
}

// Cobrança desligada desde 15/11 (COBRANCA_LIGADA = false em src/app/licenca.ts): mesmo com uma
// licença vencida vinda do servidor, nada é barrado, sem aviso e sem a tela Licença.
test('cobrança desligada: licença vencida não barra, sem aviso e sem a tela Licença', async ({
  page,
}) => {
  await simularLicenca(page.context(), servidor({ ate: Date.now() - DIA }));
  await entrarNoApp(page);
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Paciente Depois Do Fim');
  await page.getByLabel('E-mail').fill('paciente@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Paciente Depois Do Fim' })).toBeVisible();
  await expect(page.getByText(/licença venceu|teste grátis acaba/i)).toHaveCount(0);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('link', { name: /Segurança/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Licença/ })).toHaveCount(0);
  await page.goto('/#/configuracoes/licenca');
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
});

test('código do autenticador no login: pede, recusa o errado, aceita o certo e não pede de novo no mesmo dia', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Um aparelho basta.');
  const s = servidor({ ate: Date.now() + 200 * DIA, tipo: 'pago', doisFatores: true });
  await simularLicenca(page.context(), s);
  await simularGoogle(page.context());
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  const campo = page.getByLabel('Código do autenticador');
  await expect(campo).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Google Authenticator')).toBeVisible();
  await campo.fill('111111');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByText(/Código errado/)).toBeVisible();
  await campo.fill(s.codigoCerto);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await pularDigital(page, 'Pacientes');
  expect(s.conferencias).toBe(2);
  // Mesmo dia: guardado neste aparelho, não pede outra vez.
  expect(await page.evaluate(() => localStorage.getItem('psixia.2fa.dia'))).toBe(
    await page.evaluate(() => new Date().toLocaleDateString('sv-SE')),
  );
});
