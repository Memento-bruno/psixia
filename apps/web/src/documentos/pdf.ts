// Gera o PDF com o Typst dentro do navegador, sem internet (prova 3 da Fase 0). Este arquivo só é
// carregado quando alguém pede um documento: o compilador tem ~28 MB e não pesa na abertura do app.
import interRegular from '@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf?url';
import interBold from '@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf?url';
import {
  CompileFormatEnum,
  createTypstCompiler,
  type TypstCompiler,
} from '@myriaddreamin/typst.ts/compiler';
import type { BeforeBuildFn } from '@myriaddreamin/typst.ts/options.init';
import wasmUrl from '@myriaddreamin/typst-ts-web-compiler/pkg/typst_ts_web_compiler_bg.wasm?url';
import type { Imagem, TipoImagem } from '../banco/profissional';
import moldeKit from './kit.typ?raw';
import molde from './molde.typ?raw';
import moldeRelatorio from './relatorio.typ?raw';
import type { DadosDocumento, DadosRelatorio } from './textos';

let compilador: Promise<TypstCompiler> | undefined;

/**
 * O código que liga o compilador ao navegador (wasm-bindgen) cria algumas funções minúsculas a
 * partir de texto (`Function("return 0")`, `Function("path", "return path")`, funções que só
 * lançam um erro), e a política de segurança do app proíbe isso ('unsafe-eval'). Em vez de liberar
 * para o app inteiro, estes casos conhecidos recebem a função pronta, sem avaliar nada; qualquer
 * outro texto continua bloqueado pela política (e o teste ponta a ponta acusa).
 */
function permitirSoOsCasosConhecidos(): void {
  const original = globalThis.Function;
  if ((original as { psieasy?: true }).psieasy) return;
  // Chave: os argumentos de `Function(...)` em JSON.
  const conhecidos: Record<string, (...a: unknown[]) => unknown> = {
    '["return 0"]': () => 0,
    '["return true"]': () => true,
    '["path","return path"]': (path) => path,
  };
  // `throw new Error('texto simples')`: só lança a mensagem, sem avaliar nada.
  const lancar = /^throw new Error\('([^'\\]*)'\)$/;
  globalThis.Function = new Proxy(original, {
    apply(alvo, este, args: unknown[]) {
      const mensagem = args.length === 1 ? lancar.exec(String(args[0]))?.[1] : undefined;
      const pronta =
        mensagem !== undefined
          ? () => {
              throw new Error(mensagem);
            }
          : args.every((a) => typeof a === 'string')
            ? conhecidos[JSON.stringify(args)]
            : undefined;
      return pronta ?? Reflect.apply(alvo, este, args);
    },
    get(alvo, chave, receptor) {
      return chave === 'psieasy' ? true : Reflect.get(alvo, chave, receptor);
    },
  });
}

async function baixar(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falhou ao carregar ${url}: ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

/** No build o .wasm vem compactado (ver vite.config.ts); em desenvolvimento, não. */
async function carregarWasm(): Promise<ArrayBuffer> {
  if (!import.meta.env.PROD) return (await baixar(wasmUrl)).buffer as ArrayBuffer;
  const bytes = await baixar(`${wasmUrl}.gz`);
  // Se o servidor já descompactou (Content-Encoding), os bytes começam com "\0asm".
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer as ArrayBuffer;
  const fluxo = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(fluxo).arrayBuffer();
}

/**
 * Carrega só as fontes do app. O `loadFonts` da biblioteca usa `new Function`, que a política de
 * segurança do app (sem 'unsafe-eval') bloqueia; aqui as fontes vão direto para o compilador. As
 * marcas `_kind` e `assets: false` dizem à biblioteca que já há fontes e que não deve buscar as
 * padrão num CDN.
 */
function fontesDoApp(fontes: Uint8Array[]): BeforeBuildFn {
  const carregar = async (
    _: unknown,
    { builder }: { builder: { add_raw_font(f: Uint8Array): Promise<void> } },
  ) => {
    for (const f of fontes) await builder.add_raw_font(f);
  };
  return Object.assign(carregar, {
    _kind: 'fontLoader',
    _preloadRemoteFontOptions: { assets: false },
  }) as unknown as BeforeBuildFn;
}

function preparar(): Promise<TypstCompiler> {
  compilador ??= (async () => {
    permitirSoOsCasosConhecidos();
    const [regular, bold] = await Promise.all([baixar(interRegular), baixar(interBold)]);
    const c = createTypstCompiler();
    await c.init({
      getModule: carregarWasm,
      beforeBuild: [fontesDoApp([regular, bold])],
    });
    c.addSource('/main.typ', molde);
    c.addSource('/kit.typ', moldeKit);
    c.addSource('/relatorio.typ', moldeRelatorio);
    return c;
  })();
  return compilador;
}

const EXTENSAO: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

export async function gerarPdf(
  dados: DadosDocumento | DadosRelatorio,
  imagens: Partial<Record<TipoImagem, Imagem>>,
): Promise<Uint8Array> {
  const c = await preparar();
  const inputs: Record<string, string> = { dados: JSON.stringify(dados) };
  for (const tipo of ['logo', 'assinatura'] as const) {
    const img = imagens[tipo];
    // Sem a imagem, o molde nem tenta ler o arquivo.
    if (!img) continue;
    const caminho = `/${tipo}.${EXTENSAO[img.mime] ?? 'png'}`;
    c.mapShadow(caminho, img.bytes);
    inputs[tipo] = caminho;
  }
  const r = await c.compile({
    mainFilePath: dados.tipo === 'relatorio' ? '/relatorio.typ' : '/main.typ',
    format: CompileFormatEnum.pdf,
    inputs,
    diagnostics: 'unix',
  });
  if (!r.result) throw new Error(`Não deu para gerar o PDF: ${(r.diagnostics ?? []).join('\n')}`);
  return r.result;
}

/** A folha do kit de recuperação: as palavras e o QR (SVG) com as mesmas palavras. */
export async function gerarPdfKit(
  dados: { palavras: string[]; criadoEm: string },
  qrSvg: string,
): Promise<Uint8Array> {
  const c = await preparar();
  c.mapShadow('/qr.svg', new TextEncoder().encode(qrSvg));
  try {
    const r = await c.compile({
      mainFilePath: '/kit.typ',
      format: CompileFormatEnum.pdf,
      inputs: { dados: JSON.stringify(dados), qr: '/qr.svg' },
      diagnostics: 'unix',
    });
    if (!r.result) {
      throw new Error(`Não deu para gerar o PDF: ${(r.diagnostics ?? []).join('\n')}`);
    }
    return r.result;
  } finally {
    // As palavras não ficam na memória do compilador além do necessário.
    c.unmapShadow('/qr.svg');
  }
}
