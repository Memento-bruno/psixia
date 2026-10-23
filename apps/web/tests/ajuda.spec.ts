// Fase 6: Configurações › Ajuda e suporte. O texto para o suporte nunca leva dado de paciente.
import { expect, test } from '@playwright/test';
import { PACIENTES_EXEMPLO } from '../src/dados/exemplo';
import { nav, usarExemplo } from './apoio';

test('ajuda: dúvidas comuns e informações para o suporte sem dado de paciente', async ({
  page,
}) => {
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Ajuda e suporte/ }).click();
  await expect(page.getByRole('heading', { name: 'Ajuda e suporte' })).toBeVisible();
  await page.getByText('Uso o PsiEasy antigo. Como trago meus dados?').click();
  await expect(page.getByText('Documentos\\PsiEasy\\data')).toBeVisible();
  const info = page.getByLabel('Informações para o suporte');
  await expect(info).toContainText(`Pacientes: ${PACIENTES_EXEMPLO.length}`);
  await expect(info).toContainText('Versão: 2.0.0-beta+');
  const texto = (await info.textContent()) ?? '';
  for (const p of PACIENTES_EXEMPLO) expect(texto).not.toContain(p.nome);
  const email = page.getByRole('link', { name: 'Escrever e-mail' });
  await expect(email).toHaveAttribute('href', /^mailto:psieasy@outlook\.com\?subject=/);
});
