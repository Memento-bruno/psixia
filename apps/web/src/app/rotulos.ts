// Rótulos de dados dos gráficos (telas/GraficosPainel.tsx): caber na coluna sem encavalar.

/** Largura aproximada do texto em px (algarismos ~0,56 em, vírgula e ponto ~0,28 em). */
export function larguraTexto(texto: string, fonte: number): number {
  let em = 0;
  for (const c of texto) em += /[.,:; ]/.test(c) ? 0.28 : /[%mMW]/.test(c) ? 0.85 : 0.58;
  return em * fonte;
}

/**
 * Versão curta do rótulo para colunas estreitas (celular): "R$ 1,7 mil" vira "1,7k", "100%"
 * vira "100". O eixo ao lado já diz a unidade, e assim o número fica deitado, fácil de ler.
 */
export function rotuloCurto(texto: string): string {
  return texto
    .replace(/R\$\s?/g, '')
    .replace(/\s?mil\b/g, 'k')
    .replace(/\s?%/g, '')
    .trim();
}
