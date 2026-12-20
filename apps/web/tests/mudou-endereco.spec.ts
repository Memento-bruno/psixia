// Sair do workers.dev (20/12): o endereço antigo leva direto ao novo quem não tem dados neste
// navegador. O endereço antigo é simulado: os pedidos a ele são respondidos pelo app de teste.
import { expect, test } from '@playwright/test';

const ANTIGO = 'https://psieasy-provas.brunofelixf.workers.dev';

test('endereço antigo, navegador sem dados: vai direto para psixia.com.br', async ({
  context,
  page,
}) => {
  await context.route(`${ANTIGO}/**`, async (rota) => {
    const caminho = new URL(rota.request().url()).pathname.replace(/^\/app\//, '/');
    await rota.fulfill({ response: await rota.fetch({ url: `http://localhost:4177${caminho}` }) });
  });
  await context.route('https://psixia.com.br/**', (rota) =>
    rota.fulfill({ contentType: 'text/html', body: '<h1>Psixia novo</h1>' }),
  );
  await page.goto(`${ANTIGO}/app/?conta=google`);
  await page.waitForURL('https://psixia.com.br/app/?conta=google');
  await expect(page.getByRole('heading', { name: 'Psixia novo' })).toBeVisible();
});
