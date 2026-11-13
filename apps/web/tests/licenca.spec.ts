// Licença (13/11): aviso do fim do teste, licença vencida sem registros novos (mas com tudo à
// vista), tela dos planos e o código do autenticador no primeiro login do dia.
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

test('teste acabando: aviso no alto e planos em Configurações › Licença', async ({ page }) => {
  await simularLicenca(page.context(), servidor());
  await entrarNoApp(page);
  const aviso = page
    .getByRole('status')
    .filter({ hasText: /O teste grátis acaba em (10|11) dias/ });
  await expect(aviso).toBeVisible({ timeout: 20_000 });
  await aviso.getByRole('link', { name: 'Ver planos' }).click();
  await expect(page.getByRole('heading', { name: 'Licença', level: 1 })).toBeVisible();
  await expect(page.getByText('Teste grátis', { exact: true })).toBeVisible();
  for (const preco of ['R$ 100', 'R$ 150', 'R$ 200'])
    await expect(page.getByText(preco, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pagar' })).toHaveCount(3);
});

test('licença vencida: não cadastra paciente novo, mas o app abre e mostra o aviso', async ({
  page,
}) => {
  await simularLicenca(page.context(), servidor({ ate: Date.now() - DIA }));
  await entrarNoApp(page);
  await expect(page.getByRole('status').filter({ hasText: 'Sua licença venceu' })).toBeVisible({
    timeout: 20_000,
  });
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Paciente Depois Do Fim');
  await page.getByLabel('E-mail').fill('paciente@exemplo.com');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText(/Sua licença do Psixia venceu/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Paciente Depois Do Fim' })).toHaveCount(0);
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
