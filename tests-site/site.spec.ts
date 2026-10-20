// Confere o site montado (pnpm build:provas) com os cabeçalhos de segurança do Cloudflare.
import { expect, test } from '@playwright/test';

test('as quatro provas do site funcionam no site publicado, com CSP e isolamento', async ({
  page,
}) => {
  const erros: string[] = [];
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  page.on('pageerror', (e) => erros.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('link')).toHaveCount(4);

  await page.goto('/prova-1/');
  await page.waitForFunction(() => 'prova1' in window);
  const p1 = await page.evaluate(() =>
    (
      window as unknown as { prova1: { etapa1(): Promise<{ abrir: { total: number } }> } }
    ).prova1.etapa1(),
  );
  expect(p1.abrir.total).toBe(1000);

  await page.goto('/prova-2/');
  await page.waitForFunction(() => 'prova2' in window);

  await page.goto('/prova-3/');
  await page.waitForFunction(() => 'prova3' in window);
  const tamanho = await page.evaluate(async () => {
    const p = (
      window as unknown as {
        prova3: {
          gerarPdf(d: unknown): Promise<{ pdf: Uint8Array }>;
          exemplos: { recibo(): unknown };
        };
      }
    ).prova3;
    return (await p.gerarPdf(p.exemplos.recibo())).pdf.length;
  });
  expect(tamanho).toBeGreaterThan(10_000);

  await page.goto('/prova-4/');
  await page.waitForFunction(() => 'prova4' in window);
  expect(erros).toEqual([]);
});
