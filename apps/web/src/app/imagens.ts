// Logo e assinatura saem para os pacientes, no PDF e em cada e-mail de campanha (06/11). A foto
// do celular leva junto o EXIF (GPS de onde foi tirada, aparelho, data): redesenhada no canvas, a
// imagem sai só com o desenho. PNG continua PNG (a transparência fica), JPEG continua JPEG.
import type { Imagem } from '../banco/profissional';

/** Lado maior: sobra para o PDF impresso e o cabeçalho do e-mail, e cabe no limite de 2 MB. */
const LADOS = [1600, 1200, 800];
const MAX_BYTES = 2 * 1024 * 1024;

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Pedaços do PNG que levam texto, data ou EXIF; os do desenho e da cor ficam. */
const PEDACOS_PNG = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

/** A imagem traz metadados (EXIF, XMP, IPTC, comentário, textos do PNG)? */
export function temMetadados(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/png') {
    if (!PNG.every((b, i) => bytes[i] === b)) return false;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 8; i + 8 <= bytes.length; ) {
      const tamanho = v.getUint32(i);
      const tipo = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
      if (PEDACOS_PNG.has(tipo)) return true;
      if (tipo === 'IEND') return false;
      i += 12 + tamanho;
    }
    return false;
  }
  if (mime === 'image/jpeg') {
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
    for (let i = 2; i + 4 <= bytes.length; ) {
      if (bytes[i] !== 0xff) return true; // Fora do formato: na dúvida, redesenha.
      const m = bytes[i + 1] ?? 0;
      if (m === 0xff) {
        i++;
        continue;
      }
      // Começo da imagem ou fim: daqui em diante só vem o desenho.
      if (m === 0xda || m === 0xd9) return false;
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
        i += 2;
        continue;
      }
      // APP0 (JFIF), APP2 (perfil de cor) e APP14 (Adobe, as cores) ficam; o resto é metadado.
      if ((m >= 0xe1 && m <= 0xef && m !== 0xe2 && m !== 0xee) || m === 0xfe) return true;
      i += 2 + (((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0));
    }
    return false;
  }
  return false;
}

/** Redesenha no canvas (a orientação do EXIF já vem aplicada pelo navegador). */
export async function redesenhar(img: Imagem): Promise<Imagem> {
  const bitmap = await createImageBitmap(new Blob([img.bytes as BlobPart], { type: img.mime }));
  try {
    const png = img.mime === 'image/png';
    for (const lado of LADOS) {
      const escala = Math.min(1, lado / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * escala));
      canvas.height = Math.max(1, Math.round(bitmap.height * escala));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não deu para preparar a imagem neste navegador.');
      if (!png) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) =>
        canvas.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.9),
      );
      if (blob && blob.size <= MAX_BYTES)
        return { mime: img.mime, bytes: new Uint8Array(await blob.arrayBuffer()) };
    }
    throw new Error('Imagem grande demais (máx. 2 MB).');
  } finally {
    bitmap.close();
  }
}

/** Ao escolher a logo ou a assinatura: sempre redesenhada; se o navegador não conseguir, a original. */
export async function prepararImagem(img: Imagem): Promise<Imagem> {
  try {
    return await redesenhar(img);
  } catch {
    return img;
  }
}

/**
 * Na hora de sair (PDF, e-mail): as guardadas antes de 06/11 podem ter metadados; essas são
 * redesenhadas ali mesmo, sem mudar a guardada. Se não der, vai a original: a imagem nunca some.
 */
export async function semMetadados(img: Imagem): Promise<Imagem> {
  if (!temMetadados(img.bytes, img.mime)) return img;
  try {
    return await redesenhar(img);
  } catch {
    return img;
  }
}
