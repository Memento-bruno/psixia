// A rede cai (o navegador ainda acha que está on-line) ou a nuvem responde 429/500: a tela fala em
// português, sem "Failed to fetch" nem o JSON da nuvem (caça 3, #9).
import { expect, test } from '@playwright/test';
import { pularDigital, tocarEntrarComGoogle } from './apoio';
import { abrirSincronizacao, Contas } from './contas';

test('sem internet de verdade e nuvem fora do ar: mensagens simples em português', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Só a mensagem; o layout é o mesmo.');
  const contas = new Contas();
  await contas.simular(page.context());
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  await abrirSincronizacao(page);
  const situacao = page.getByRole('status').filter({ hasText: /Sincroniza|Sem internet|erro/ });
  await expect(situacao).toContainText('Sincronizado', { timeout: 20_000 });

  contas.falhar = () => 'rede';
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(situacao).toContainText('Sem internet', { timeout: 20_000 });
  await expect(situacao).not.toContainText('Failed to fetch');

  for (const codigo of [429, 500]) {
    contas.falhar = () => codigo;
    await page.getByRole('button', { name: 'Sincronizar agora' }).click();
    await expect(situacao).toContainText(`ocupado ou fora do ar agora (código ${codigo})`, {
      timeout: 20_000,
    });
    await expect(situacao).not.toContainText('{');
  }
  contas.falhar = null;
  await page.getByRole('button', { name: 'Sincronizar agora' }).click();
  await expect(situacao).toContainText('Sincronizado', { timeout: 20_000 });
});
