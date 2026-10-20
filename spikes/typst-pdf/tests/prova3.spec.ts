import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { DadosDocumento } from '../src/documentos';

type Prova3 = {
  preparar(): Promise<{ ms: number }>;
  gerarPdf(d: DadosDocumento): Promise<{ pdf: Uint8Array; ms: number }>;
  exemplos: Record<'recibo' | 'declaracao', () => DadosDocumento>;
};
declare global {
  interface Window {
    prova3: Prova3;
  }
}

async function textoDoPdf(bytes: Uint8Array): Promise<string> {
  const doc = await getDocument({ data: bytes.slice() }).promise;
  const partes: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const pagina = await doc.getPage(i);
    const conteudo = await pagina.getTextContent();
    for (const item of conteudo.items) if ('str' in item) partes.push(item.str);
  }
  return partes.join(' ').replace(/\s+/g, ' ');
}

const normalizar = (s: string) => s.replace(/\s+/g, '');

test('recibo e declaração em PDF, gerados offline, com o texto do app antigo', async ({
  context,
}, info) => {
  const externos: string[] = [];
  context.on('request', (r) => {
    if (!r.url().startsWith('http://localhost') && !r.url().startsWith('blob:')) {
      externos.push(r.url());
    }
  });
  const pagina = await context.newPage();
  await pagina.goto('/');
  await pagina.waitForFunction(() => 'prova3' in window);
  const preparo = await pagina.evaluate(() => window.prova3.preparar());
  console.log(`preparar: ${preparo.ms} ms`);

  await context.setOffline(true);
  mkdirSync('out', { recursive: true });
  for (const tipo of ['recibo', 'declaracao'] as const) {
    const r = await pagina.evaluate(async (t) => {
      const dados = window.prova3.exemplos[t]();
      const { pdf, ms } = await window.prova3.gerarPdf(dados);
      return { pdf: Array.from(pdf), ms, dados };
    }, tipo);
    const bytes = new Uint8Array(r.pdf);
    writeFileSync(`out/${tipo}-${info.project.name}.pdf`, bytes);
    const texto = await textoDoPdf(bytes);
    console.log(`${tipo}: ${r.ms} ms, ${bytes.length} bytes`);

    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(normalizar(texto)).toContain(normalizar(r.dados.titulo.toUpperCase()));
    // O texto corrido inteiro, com acentos, tem de sair igual ao montado pelo app antigo.
    expect(normalizar(texto)).toContain(normalizar(r.dados.texto));
    expect(texto).toContain('CRP: 06/123456');
  }
  await context.setOffline(false);
  expect(externos, 'nenhum pedido a servidores externos (CDN de fontes etc.)').toEqual([]);
});
