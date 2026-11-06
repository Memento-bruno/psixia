import { describe, expect, it } from 'vitest';
import { temMetadados } from './imagens';

/** Um pedaço do PNG: tamanho, tipo, dados e um CRC qualquer (aqui só a estrutura importa). */
function pedaco(tipo: string, dados: number[] = []): number[] {
  const n = dados.length;
  return [
    (n >>> 24) & 255,
    (n >>> 16) & 255,
    (n >>> 8) & 255,
    n & 255,
    ...[...tipo].map((c) => c.charCodeAt(0)),
    ...dados,
    0,
    0,
    0,
    0,
  ];
}
const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (...pedacos: number[][]) => new Uint8Array([...ASSINATURA_PNG, ...pedacos.flat()]);

/** Um segmento do JPEG: marcador e tamanho (que conta os 2 bytes dele). */
const segmento = (m: number, dados: number[]) => [
  0xff,
  m,
  ((dados.length + 2) >> 8) & 255,
  (dados.length + 2) & 255,
  ...dados,
];
const jpeg = (...segmentos: number[][]) =>
  new Uint8Array([0xff, 0xd8, ...segmentos.flat(), 0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9]);
const texto = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe('metadados da logo e da assinatura (06/11)', () => {
  it('PNG: acha EXIF e textos; o desenho, a cor e a transparência não contam', () => {
    const ihdr = pedaco('IHDR', Array(13).fill(0));
    expect(temMetadados(png(ihdr, pedaco('IDAT', [1]), pedaco('IEND')), 'image/png')).toBe(false);
    expect(
      temMetadados(
        png(ihdr, pedaco('sRGB', [0]), pedaco('tRNS', [0]), pedaco('IDAT'), pedaco('IEND')),
        'image/png',
      ),
    ).toBe(false);
    for (const tipo of ['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME'])
      expect(temMetadados(png(ihdr, pedaco(tipo, [1, 2]), pedaco('IEND')), 'image/png')).toBe(true);
    // Depois do fim não é lido.
    expect(temMetadados(png(ihdr, pedaco('IEND'), pedaco('tEXt')), 'image/png')).toBe(false);
  });

  it('JPEG: acha EXIF, XMP, IPTC e comentário; JFIF, perfil de cor e Adobe ficam', () => {
    const jfif = segmento(0xe0, texto('JFIF\0'));
    expect(temMetadados(jpeg(jfif), 'image/jpeg')).toBe(false);
    expect(
      temMetadados(
        jpeg(jfif, segmento(0xe2, texto('ICC_PROFILE')), segmento(0xee, texto('Adobe'))),
        'image/jpeg',
      ),
    ).toBe(false);
    expect(temMetadados(jpeg(jfif, segmento(0xe1, texto('Exif\0\0GPS'))), 'image/jpeg')).toBe(true);
    expect(temMetadados(jpeg(segmento(0xed, texto('Photoshop 3.0'))), 'image/jpeg')).toBe(true);
    expect(temMetadados(jpeg(jfif, segmento(0xfe, texto('celular'))), 'image/jpeg')).toBe(true);
  });

  it('outro formato ou bytes estranhos: não inventa', () => {
    expect(temMetadados(new Uint8Array([1, 2, 3]), 'image/png')).toBe(false);
    expect(temMetadados(new Uint8Array([1, 2, 3]), 'image/jpeg')).toBe(false);
    expect(temMetadados(new Uint8Array([0x47, 0x49, 0x46]), 'image/gif')).toBe(false);
  });
});
