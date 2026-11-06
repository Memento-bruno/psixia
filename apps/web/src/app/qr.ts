// QR Code em SVG, feito no aparelho (grupo fiscal, 06/11): o do Pix na tela e no recibo em PDF.
// A biblioteca (qrcode-generator, MIT, sem dependências) só monta a matriz; o desenho é nosso,
// um caminho só, para sair nítido em qualquer tamanho.
import qrcode from 'qrcode-generator';

/** A matriz do QR (`true` = quadradinho preto), com correção de erro média (M), como os bancos. */
export function matrizQr(texto: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(texto, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, l) => Array.from({ length: n }, (_, c) => qr.isDark(l, c)));
}

/** O SVG do QR, com a margem branca de 4 módulos que os leitores pedem. */
export function svgQr(texto: string, margem = 4): string {
  const m = matrizQr(texto);
  const lado = m.length + margem * 2;
  let d = '';
  m.forEach((linha, l) => {
    linha.forEach((preto, c) => {
      if (preto) d += `M${c + margem} ${l + margem}h1v1h-1z`;
    });
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><rect width="${lado}" height="${lado}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
