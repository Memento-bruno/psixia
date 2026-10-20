import { expect, test } from '@playwright/test';
import type { ResultadoEtapa1 } from '../src/main';

type Prova1 = {
  etapa1(): Promise<ResultadoEtapa1>;
  etapa2(): Promise<{ total: number; msAbrir: number; msLista: number }>;
  apagar(): Promise<void>;
};
declare global {
  interface Window {
    prova1: Prova1;
  }
}

test('banco cifrado no OPFS: grava, fecha, reabre e é ilegível sem a chave', async ({
  context,
}) => {
  const pagina = await context.newPage();
  await pagina.goto('/');
  await pagina.waitForFunction(() => 'prova1' in window);
  const r1 = await pagina.evaluate(() => window.prova1.etapa1());
  console.log('etapa 1', JSON.stringify(r1));

  expect(r1.abrir.total).toBe(1000);
  expect(r1.senhaErradaRecusada).toBe(true);
  expect(r1.arquivo.cabecalhoSqlitePuro).toBe(false);
  expect(r1.arquivo.textoClinicoVisivel).toBe(false);
  expect(r1.abrir.msLista).toBeLessThan(100);

  // "Fechar a aba": a página é destruída; o OPFS pertence ao perfil do navegador e deve sobreviver.
  await pagina.close();
  const nova = await context.newPage();
  await nova.goto('/');
  await nova.waitForFunction(() => 'prova1' in window);
  const r2 = await nova.evaluate(() => window.prova1.etapa2());
  console.log('etapa 2', JSON.stringify(r2));
  expect(r2.total).toBe(1000);
  expect(r2.msLista).toBeLessThan(100);

  await nova.evaluate(() => window.prova1.apagar());
});
