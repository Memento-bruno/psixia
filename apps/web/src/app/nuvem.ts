// Nuvem de palavras em espiral (pedido do Bruno, 2026-10-23): a palavra mais citada no centro e as
// outras em volta, no sentido horário, da mais para a menos citada, abrindo uma espiral com cara de
// nuvem (mais larga que alta). Cálculo puro: quem desenha passa a função que mede o texto.

/** Até quantas palavras a nuvem mostra (no celular, menos, para caber legível). */
export const MAX_PALAVRAS_NUVEM = 40;
export const MAX_PALAVRAS_NUVEM_CELULAR = 25;

export type PalavraNaNuvem = {
  palavra: string;
  sessoes: number;
  /** Centro do texto, com a primeira palavra em 0,0. */
  x: number;
  y: number;
  largura: number;
  altura: number;
  tamanho: number;
  /** 0 a 1: o quanto a palavra é citada entre a menos e a mais citada. */
  peso: number;
};

export type Nuvem = {
  palavras: PalavraNaNuvem[];
  /** Retângulo que contém todas, para o viewBox. */
  caixa: { x: number; y: number; largura: number; altura: number };
};

/** Negrito conforme o peso: as mais citadas mais fortes. */
export const pesoDaFonte = (peso: number) => (peso > 0.55 ? 700 : peso > 0.25 ? 600 : 500);

type Caixa = { x0: number; y0: number; x1: number; y1: number };
const bate = (a: Caixa, b: Caixa) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Monta a nuvem. As palavras vêm da mais para a menos citada. O tamanho segue a raiz das citações
 * (para a primeira não esmagar as outras). Cada palavra anda pela espiral a partir de onde a
 * anterior parou, sempre no sentido horário (na tela o y cresce para baixo), até achar um lugar
 * livre: por isso a ordem se lê girando a partir do centro.
 */
export function montarNuvem(
  palavras: readonly { palavra: string; sessoes: number }[],
  medir: (texto: string, tamanho: number, negrito: number) => number,
  { maximo = MAX_PALAVRAS_NUVEM, menor = 13, maior = 46 } = {},
): Nuvem {
  const lista = palavras.slice(0, maximo);
  const raizMax = Math.sqrt(lista[0]?.sessoes ?? 1);
  const raizMin = Math.sqrt(lista.at(-1)?.sessoes ?? 1);
  const postas: PalavraNaNuvem[] = [];
  const caixas: Caixa[] = [];
  const folga = 3;
  // Espiral de Arquimedes, achatada: mais larga que alta, como uma nuvem.
  const passo = 0.08;
  const abertura = 1.6;
  const achatamento = 0.62;
  let angulo = 0;
  for (const p of lista) {
    const peso = raizMax === raizMin ? 1 : (Math.sqrt(p.sessoes) - raizMin) / (raizMax - raizMin);
    const tamanho = Math.round(menor + peso * (maior - menor));
    const largura = medir(p.palavra, tamanho, pesoDaFonte(peso));
    const altura = tamanho * 0.92;
    let x = 0;
    let y = 0;
    for (let tentativas = 0; tentativas < 20_000; tentativas++) {
      const raio = abertura * angulo;
      x = raio * Math.cos(angulo);
      y = raio * Math.sin(angulo) * achatamento;
      const caixa = {
        x0: x - largura / 2 - folga,
        y0: y - altura / 2 - folga,
        x1: x + largura / 2 + folga,
        y1: y + altura / 2 + folga,
      };
      if (!caixas.some((c) => bate(c, caixa))) {
        caixas.push(caixa);
        break;
      }
      // Passo menor longe do centro, para a espiral não pular buracos grandes.
      angulo += passo / Math.max(1, Math.sqrt(raio / 40));
    }
    postas.push({ palavra: p.palavra, sessoes: p.sessoes, x, y, largura, altura, tamanho, peso });
  }
  const x0 = Math.min(0, ...caixas.map((c) => c.x0));
  const y0 = Math.min(0, ...caixas.map((c) => c.y0));
  const x1 = Math.max(0, ...caixas.map((c) => c.x1));
  const y1 = Math.max(0, ...caixas.map((c) => c.y1));
  return { palavras: postas, caixa: { x: x0, y: y0, largura: x1 - x0, altura: y1 - y0 } };
}
