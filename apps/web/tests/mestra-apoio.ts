// Chave mestra inventada para os testes (a parte secreta são os bytes 1..32). O build dos testes
// (`vite build --mode e2e`, playwright.config.ts) põe a parte pública no app.
import { expect, type Page } from '@playwright/test';

export const PUBLICA_TESTE = 'B6N8vBQgk8i3VdwbEOhstCY3StFqqFPtC9_AsrhtHHw';
const PALAVRAS_TESTE =
  'abotoar amostra povoar agulha exalar inquieto bilhete cratera alfinete figurado inovador barulho anel agradar donativo mosaico arsenal poupar declive chatice predador leitura holofote aresta';

/** O suporte abre o pedido na ferramenta /mestra/ e devolve a resposta (texto). */
export async function responderNoSuporte(
  suporte: Page,
  pedido: string,
  provisoria: string,
): Promise<string> {
  await suporte.goto('/mestra/');
  await suporte.getByText('Perdi o arquivo: usar as 24 palavras').click();
  await suporte.getByLabel('As 24 palavras da chave mestra').fill(PALAVRAS_TESTE);
  await suporte.getByRole('button', { name: 'Abrir com as palavras' }).click();
  await expect(suporte.getByText('Chave mestra aberta.')).toBeVisible({ timeout: 20_000 });
  await suporte.getByLabel('Escolher o pedido de recuperação').setInputFiles({
    name: 'pedido.json',
    mimeType: 'application/json',
    buffer: Buffer.from(pedido),
  });
  await suporte.getByLabel('Senha provisória').fill(provisoria);
  const baixando = suporte.waitForEvent('download');
  await suporte.getByRole('button', { name: 'Gerar a resposta' }).click();
  const resposta = await baixando;
  expect(resposta.suggestedFilename()).toBe('PsiEasy recuperacao.json');
  await expect(suporte.getByText(provisoria)).toBeVisible();
  const { readFileSync } = await import('node:fs');
  return readFileSync(await resposta.path()).toString('utf8');
}

/** Baixa o pedido de recuperação e devolve o texto. */
export async function baixarPedido(page: Page): Promise<string> {
  const baixando = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar o pedido de recuperação' }).click();
  const pedido = await baixando;
  const { readFileSync } = await import('node:fs');
  return readFileSync(await pedido.path()).toString('utf8');
}

/** Escolhe a resposta do suporte, a senha provisória e a senha nova. */
export async function usarResposta(page: Page, resposta: string, provisoria: string, nova: string) {
  const form = page.getByRole('form', { name: 'Arquivo do suporte' });
  await form.getByLabel('Escolher o arquivo do suporte').setInputFiles({
    name: 'PsiEasy recuperacao.json',
    mimeType: 'application/json',
    buffer: Buffer.from(resposta),
  });
  await form.getByLabel('Senha provisória do suporte').fill(provisoria);
  await form.getByLabel('Senha nova', { exact: true }).fill(nova);
  await form.getByLabel('Repita a senha nova').fill(nova);
}
