// Passo do kit de recuperação nos testes: lê as 24 palavras da tela e confere as 3 que o app pede.
import { expect, type Page } from '@playwright/test';

export async function lerPalavrasDaTela(page: Page): Promise<string[]> {
  const itens = page.getByRole('list', { name: 'Palavras do kit' }).getByRole('listitem');
  await expect(itens).toHaveCount(24, { timeout: 20_000 });
  return (await itens.allInnerTexts()).map((t) => t.replace(/^\s*\d+\.\s*/, '').trim());
}

export async function fazerKit(page: Page): Promise<string[]> {
  const palavras = await lerPalavrasDaTela(page);
  await page.getByRole('button', { name: 'Já guardei o kit' }).click();
  await expect(page.getByLabel(/^Palavra \d+$/)).toHaveCount(3);
  for (let n = 1; n <= 24; n++) {
    const campo = page.getByLabel(`Palavra ${n}`, { exact: true });
    if ((await campo.count()) > 0) await campo.fill(palavras[n - 1] as string);
  }
  await page.getByRole('button', { name: 'Conferir e terminar' }).click();
  return palavras;
}
