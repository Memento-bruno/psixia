// Cor da clínica (Fase 5): a psicóloga escolhe uma cor, ou o app tira do logo, e daqui sai a
// paleta do app no tema claro e no escuro e a cor dos documentos. A conta é feita em OKLCH, um
// jeito de descrever cor em que "mais clara" e "mais escura" mudam só a claridade, sem desbotar
// nem mudar o tom. Cada tom passa pela conta de contraste da WCAG 2.2 (texto 4,5:1): se a cor
// escolhida não dá leitura, o app ajusta só a claridade até dar.

export type Rgb = { r: number; g: number; b: number };
type Oklch = { l: number; c: number; h: number };

/** Tons que a cor da clínica substitui nos tokens do design system. */
export type TonsClinica = {
  primaria: string;
  primariaForte: string;
  sobrePrimaria: string;
  foco: string;
};

export type PaletaClinica = {
  /** A cor como a psicóloga escolheu, normalizada (`#2549b8`). */
  base: string;
  claro: TonsClinica;
  escuro: TonsClinica;
  /** Cor dos documentos (papel branco): a mesma do tema claro. */
  documento: string;
  /** Verdadeiro quando a cor escolhida precisou ficar mais clara ou mais escura para dar leitura. */
  ajustada: boolean;
};

/**
 * A cor de sempre do Psixia: Raven Black (paleta do Bruno, 21/12/2026). Sem cor da clínica, nada
 * muda. No escuro ela vira Powder Blue (tokens.css), por isso tem paleta própria em `paletaClinica`.
 */
export const COR_PADRAO = '#0b0b0b';

/** As cores de sempre, iguais às de tokens.css. Documentos saem em Midnight Navy. */
const PALETA_PADRAO: PaletaClinica = {
  base: COR_PADRAO,
  claro: {
    primaria: '#0b0b0b',
    primariaForte: '#002941',
    sobrePrimaria: '#ffffff',
    foco: '#002941',
  },
  escuro: {
    primaria: '#b9e2f5',
    primariaForte: '#ddf1fa',
    sobrePrimaria: '#0b0b0b',
    foco: '#b9e2f5',
  },
  documento: '#002941',
  ajustada: false,
};

/** Fundos em que a cor primária aparece como texto (tokens.css: fundo, campos, cartões). */
const FUNDOS_CLARO = ['#ffffff', '#f1f6f9', '#e6eef3'];
const FUNDOS_ESCURO = ['#0b0b0b', '#00213a', '#06324f'];
const CONTRASTE = 4.5;

export function lerHex(hex: string): Rgb | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const n = Number.parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function paraHex({ r, g, b }: Rgb): string {
  const p = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${p(r)}${p(g)}${p(b)}`;
}

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const gama = (c: number) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** Luminância relativa (WCAG). */
function luminancia(rgb: Rgb): number {
  return 0.2126 * linear(rgb.r) + 0.7152 * linear(rgb.g) + 0.0722 * linear(rgb.b);
}

/** Contraste entre duas cores, de 1 (iguais) a 21 (preto no branco). */
export function contraste(a: string, b: string): number {
  const ra = lerHex(a);
  const rb = lerHex(b);
  if (!ra || !rb) return 1;
  const [x, y] = [luminancia(ra), luminancia(rb)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

function paraOklch(rgb: Rgb): Oklch {
  const r = linear(rgb.r);
  const g = linear(rgb.g);
  const b = linear(rgb.b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

function deOklch({ l: L, c, h }: Oklch): { rgb: Rgb; cabe: boolean } {
  const A = c * Math.cos(h);
  const B = c * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const cabe = [r, g, b].every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  const lim = (v: number) => Math.min(1, Math.max(0, v));
  return { rgb: { r: gama(lim(r)), g: gama(lim(g)), b: gama(lim(b)) }, cabe };
}

/** A cor com outra claridade, reduzindo a saturação só o necessário para caber na tela. */
function comClaridade(cor: Oklch, l: number): string {
  let c = cor.c;
  for (let i = 0; i < 40; i++) {
    const r = deOklch({ l, c, h: cor.h });
    if (r.cabe) return paraHex(r.rgb);
    c *= 0.94;
  }
  return paraHex(deOklch({ l, c: 0, h: cor.h }).rgb);
}

const passaEm = (cor: string, fundos: readonly string[]) =>
  fundos.every((f) => contraste(cor, f) >= CONTRASTE);

/**
 * A claridade mais próxima da original que dá leitura nos fundos. `sentido` -1 escurece (tema
 * claro), +1 clareia (tema escuro).
 */
function ajustar(cor: Oklch, fundos: readonly string[], sentido: -1 | 1): string {
  for (let passo = 0; passo <= 100; passo++) {
    const l = Math.min(0.98, Math.max(0.05, cor.l + sentido * passo * 0.01));
    const hex = comClaridade(cor, l);
    if (passaEm(hex, fundos)) return hex;
  }
  return sentido < 0 ? '#000000' : '#ffffff';
}

/** Texto em cima da cor (botões): branco ou um escuro do mesmo tom, o que der mais leitura. */
function textoSobre(fundo: string, cor: Oklch): string {
  const escuro = comClaridade({ ...cor, c: Math.min(cor.c, 0.08) }, 0.2);
  return contraste('#ffffff', fundo) >= contraste(escuro, fundo) ? '#ffffff' : escuro;
}

export function paletaClinica(hex: string): PaletaClinica | null {
  const rgb = lerHex(hex);
  if (!rgb) return null;
  const base = paraHex(rgb);
  if (base === COR_PADRAO) return PALETA_PADRAO;
  const ok = paraOklch(rgb);
  // Cinzas não têm tom: o ajuste só mexe na claridade, então tudo continua cinza.
  const cor = ok.c < 0.02 ? { ...ok, c: 0 } : ok;

  const claro = passaEm(base, FUNDOS_CLARO) ? base : ajustar(cor, FUNDOS_CLARO, -1);
  // No escuro a cor precisa ser clara; começa da claridade do tema escuro de sempre (#8eaaff ~ 0,75)
  // se a original for mais escura que isso, para não ficar apagada.
  const okEscuro = { ...cor, l: Math.max(cor.l, 0.72) };
  const escuroInicio = comClaridade(cor, okEscuro.l);
  const escuro = passaEm(escuroInicio, FUNDOS_ESCURO)
    ? escuroInicio
    : ajustar(okEscuro, FUNDOS_ESCURO, 1);
  const okClaro = paraOklch(lerHex(claro) as Rgb);
  const okEsc = paraOklch(lerHex(escuro) as Rgb);

  return {
    base,
    claro: {
      primaria: claro,
      primariaForte: comClaridade(
        { ...okClaro, c: okClaro.c || 0 },
        Math.max(0.12, okClaro.l - 0.12),
      ),
      sobrePrimaria: textoSobre(claro, cor),
      foco: claro,
    },
    escuro: {
      primaria: escuro,
      primariaForte: comClaridade(okEsc, Math.min(0.95, okEsc.l + 0.08)),
      sobrePrimaria: comClaridade({ ...cor, c: Math.min(cor.c, 0.08) }, 0.2),
      foco: escuro,
    },
    documento: claro,
    ajustada: claro !== base,
  };
}

/**
 * A cor que mais marca uma imagem (o logo): a mais frequente entre as que têm cor de verdade,
 * deixando de fora fundo transparente, branco, preto e cinzas. `pixels` é RGBA, como no canvas.
 * Sem nenhuma cor viva (logo preto e branco), devolve `null`.
 */
export function corPredominante(pixels: Uint8ClampedArray | Uint8Array): string | null {
  // Agrupa por tom (36 faixas de 10°); dentro da faixa vencedora, a média das cores.
  const faixas = new Map<number, { n: number; peso: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const a = pixels[i + 3] ?? 0;
    if (a < 128) continue;
    const rgb = { r: pixels[i] ?? 0, g: pixels[i + 1] ?? 0, b: pixels[i + 2] ?? 0 };
    const o = paraOklch(rgb);
    if (o.c < 0.05 || o.l < 0.2 || o.l > 0.95) continue;
    const faixa = Math.floor((((o.h * 180) / Math.PI + 360) % 360) / 10);
    const f = faixas.get(faixa) ?? { n: 0, peso: 0, r: 0, g: 0, b: 0 };
    // Cores mais vivas pesam mais: num logo, o detalhe colorido importa mais que o contorno.
    const peso = o.c;
    f.n++;
    f.peso += peso;
    f.r += rgb.r * peso;
    f.g += rgb.g * peso;
    f.b += rgb.b * peso;
    faixas.set(faixa, f);
  }
  let melhor: { n: number; peso: number; r: number; g: number; b: number } | undefined;
  for (const f of faixas.values()) if (!melhor || f.peso > melhor.peso) melhor = f;
  if (!melhor || melhor.n < 4) return null;
  return paraHex({
    r: melhor.r / melhor.peso,
    g: melhor.g / melhor.peso,
    b: melhor.b / melhor.peso,
  });
}
