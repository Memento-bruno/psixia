// Comprovantes e certificados (grupo B, 06/11/2026): ler o arquivo escolhido (foto grande é
// reduzida antes de guardar, porque vai para a nuvem da psicóloga) e abrir o que está guardado.
import { pedir } from '../banco/cliente';
import type { ArquivoEnviado } from '../banco/despesas';
import { entregar } from '../documentos/emitir';

/** Fotos acima disso são reduzidas (lado maior 1600 px, JPEG). */
const REDUZIR_ACIMA = 1_200_000;
const LADO = 1600;

async function reduzir(f: File): Promise<Blob | null> {
  try {
    const img = await createImageBitmap(f);
    const escala = Math.min(1, LADO / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return await new Promise((ok) => c.toBlob((b) => ok(b), 'image/jpeg', 0.82));
  } catch {
    return null;
  }
}

export async function lerArquivo(f: File): Promise<ArquivoEnviado> {
  let blob: Blob = f;
  let mime = f.type || (f.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
  if (mime.startsWith('image/') && f.size > REDUZIR_ACIMA) {
    const menor = await reduzir(f);
    if (menor) {
      blob = menor;
      mime = 'image/jpeg';
    }
  }
  return { mime, bytes: new Uint8Array(await blob.arrayBuffer()), nome: f.name };
}

const EXTENSAO: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Abre (baixa no computador, compartilha no celular) o comprovante ou o certificado guardado. */
export async function abrirArquivo(id: string, nome: string): Promise<void> {
  const a = await pedir('obterArquivo', { id });
  if (!a) return;
  // Sem acentos, como os PDFs do app: alguns navegadores trocam o nome acentuado por "download".
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .trim();
  await entregar(
    new File([a.bytes as BlobPart], `${limpo}.${EXTENSAO[a.mime] ?? 'bin'}`, { type: a.mime }),
  );
}
