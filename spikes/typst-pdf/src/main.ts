import interRegular from '@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?url';
import interBold from '@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?url';
import {
  CompileFormatEnum,
  createTypstCompiler,
  type TypstCompiler,
} from '@myriaddreamin/typst.ts/compiler';
import { disableDefaultFontAssets, loadFonts } from '@myriaddreamin/typst.ts/options.init';
import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import modelo from './documento.typ?raw';
import {
  type DadosDocumento,
  declaracao,
  PROFISSIONAL_EXEMPLO,
  recibo,
  SESSAO_EXEMPLO,
} from './documentos';

let compilador: TypstCompiler | undefined;

/** No build publicado o .wasm vem compactado (ver vite.config.ts); em desenvolvimento, não. */
async function carregarWasm(): Promise<ArrayBuffer> {
  if (!import.meta.env.PROD) return (await baixar(wasmUrl)).buffer as ArrayBuffer;
  const bytes = await baixar(`${wasmUrl}.gz`);
  // Se o servidor já descompactou (Content-Encoding), os bytes começam com "\0asm".
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer as ArrayBuffer;
  const fluxo = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(fluxo).arrayBuffer();
}

async function baixar(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falhou ao baixar ${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** Assinatura sintética em PNG (o legado usa PNG enviado pelo usuário). */
async function assinaturaPng(): Promise<Uint8Array> {
  const canvas = new OffscreenCanvas(480, 180);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível');
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(30, 120);
  ctx.bezierCurveTo(90, 10, 130, 170, 190, 80);
  ctx.bezierCurveTo(240, 10, 270, 160, 330, 90);
  ctx.bezierCurveTo(370, 50, 410, 130, 450, 70);
  ctx.stroke();
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Carrega o compilador e TUDO que ele usa (wasm, fontes, imagens) a partir do próprio site.
 * Nenhuma fonte vem de CDN: depois disso, gerar PDF não acessa a rede.
 */
export async function preparar(): Promise<{ ms: number }> {
  const t0 = performance.now();
  if (!compilador) {
    const [regular, bold] = await Promise.all([baixar(interRegular), baixar(interBold)]);
    const c = createTypstCompiler();
    await c.init({
      getModule: carregarWasm,
      // Sem isto o typst.ts busca as fontes padrão num CDN; aqui só entram as fontes do próprio app.
      beforeBuild: [disableDefaultFontAssets(), loadFonts([regular, bold])],
    });
    c.addSource('/main.typ', modelo);
    c.mapShadow('/logo.svg', await baixar(`${import.meta.env.BASE_URL}logo.svg`));
    c.mapShadow('/assinatura.png', await assinaturaPng());
    compilador = c;
  }
  return { ms: Math.round(performance.now() - t0) };
}

export async function gerarPdf(dados: DadosDocumento): Promise<{ pdf: Uint8Array; ms: number }> {
  await preparar();
  const c = compilador as TypstCompiler;
  const t0 = performance.now();
  const r = await c.compile({
    mainFilePath: '/main.typ',
    format: CompileFormatEnum.pdf,
    inputs: { dados: JSON.stringify(dados) },
    diagnostics: 'unix',
  });
  if (!r.result) throw new Error(`Typst falhou: ${(r.diagnostics ?? []).join('\n')}`);
  return { pdf: r.result, ms: Math.round(performance.now() - t0) };
}

const hoje = () => new Date().toLocaleDateString('pt-BR');
export const exemplos = {
  declaracao: () => declaracao(PROFISSIONAL_EXEMPLO, SESSAO_EXEMPLO, hoje()),
  recibo: () => recibo(PROFISSIONAL_EXEMPLO, SESSAO_EXEMPLO, hoje()),
};

function elemento<T extends HTMLElement>(seletor: string): T {
  const el = document.querySelector<T>(seletor);
  if (!el) throw new Error(`Elemento ${seletor} não encontrado`);
  return el;
}

async function gerarEAbrir(tipo: keyof typeof exemplos): Promise<void> {
  const status = elemento<HTMLParagraphElement>('#status');
  status.textContent = 'Gerando…';
  try {
    const { pdf, ms } = await gerarPdf(exemplos[tipo]());
    status.textContent = `PDF gerado em ${ms} ms (${Math.round(pdf.length / 1024)} KB), sem usar a internet.`;
    const url = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    const a = elemento<HTMLAnchorElement>('#baixar');
    a.href = url;
    a.download = `${tipo}-exemplo.pdf`;
    a.hidden = false;
    a.textContent = `Abrir ${tipo === 'recibo' ? 'o recibo' : 'a declaração'}`;
  } catch (e) {
    status.textContent = `Erro: ${(e as Error).message}`;
  }
}

elemento('#preparar').addEventListener('click', async () => {
  const status = elemento<HTMLParagraphElement>('#status');
  status.textContent = 'Baixando o gerador (só na primeira vez)…';
  const { ms } = await preparar();
  status.textContent = `Gerador pronto em ${ms} ms. Agora pode desligar a internet e gerar os PDFs.`;
});
elemento('#recibo').addEventListener('click', () => gerarEAbrir('recibo'));
elemento('#declaracao').addEventListener('click', () => gerarEAbrir('declaracao'));

Object.assign(window, { prova3: { preparar, gerarPdf, exemplos } });
