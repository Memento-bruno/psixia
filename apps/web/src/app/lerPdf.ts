// Tira o texto de um PDF no próprio aparelho, com o pdf.js (Mozilla), sem mandar o arquivo para
// lugar nenhum. Carregado só quando alguém importa um questionário. PDF que é só foto (digitalizado)
// não tem texto: volta vazio e a tela pede para colar o texto.
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { carregarModulo } from './carregarModulo';

/** Junta os pedaços de texto de cada página em linhas, de cima para baixo. */
export async function textoDoPdf(dados: ArrayBuffer, maxPaginas = 20): Promise<string> {
  const pdfjs = await carregarModulo(() => import('pdfjs-dist'));
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(dados) });
  const doc = await tarefa.promise;
  const paginas: string[] = [];
  try {
    for (let p = 1; p <= Math.min(doc.numPages, maxPaginas); p++) {
      const pagina = await doc.getPage(p);
      const conteudo = await pagina.getTextContent();
      const linhas = new Map<number, { x: number; s: string }[]>();
      for (const it of conteudo.items as TextItem[]) {
        if (!('str' in it) || !it.str.trim()) continue;
        const y = Math.round(it.transform[5] / 3) * 3;
        const linha = linhas.get(y) ?? [];
        linha.push({ x: it.transform[4], s: it.str });
        linhas.set(y, linha);
      }
      paginas.push(
        [...linhas.entries()]
          .sort((a, b) => b[0] - a[0])
          .map(([, ps]) =>
            ps
              .sort((a, b) => a.x - b.x)
              .map((x) => x.s)
              .join(' '),
          )
          .join('\n'),
      );
    }
  } finally {
    await tarefa.destroy();
  }
  return paginas.join('\n');
}
