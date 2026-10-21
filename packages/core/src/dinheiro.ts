// Dinheiro sempre em centavos inteiros (plano §5.1): nunca mais um "150,00" guardado como texto.

/** `15000` → `R$ 150,00`. Espaço comum (não o espaço especial do `Intl`), para caber em mensagens. */
export function formatarReais(centavos: number): string {
  if (!Number.isSafeInteger(centavos)) throw new RangeError(`centavos inválidos: ${centavos}`);
  const sinal = centavos < 0 ? '-' : '';
  const abs = Math.abs(centavos);
  const inteiro = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = (abs % 100).toString().padStart(2, '0');
  return `${sinal}R$ ${inteiro},${frac}`;
}

/**
 * Lê um valor digitado em reais e devolve centavos, ou `null` se não der para ler sem chutar.
 * Aceita `150`, `150,5`, `150,00`, `1.500,00`, `R$ 1.500` e, sem vírgula, ponto com 1 ou 2 casas
 * como decimal (`150.50`). Negativos não são aceitos.
 */
export function lerReais(texto: string): number | null {
  let s = texto.trim().replace(/^R\$\s*/i, '');
  if (s === '') return null;
  if (s.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)) return null;
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    // ponto decimal: "150.50"
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  } else if (!/^\d+$/.test(s)) {
    return null;
  }
  const [int = '0', dec = ''] = s.split('.');
  const centavos = Number(int) * 100 + Number(dec.padEnd(2, '0'));
  return Number.isSafeInteger(centavos) ? centavos : null;
}

const UNIDADES = [
  '',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];
const DEZENAS = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];
const CENTENAS = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

/** 1 a 999 por extenso. */
function ate999(n: number): string {
  if (n === 100) return 'cem';
  const c = Math.floor(n / 100);
  const resto = n % 100;
  const partes: string[] = [];
  if (c) partes.push(CENTENAS[c] ?? '');
  if (resto < 20) {
    if (resto) partes.push(UNIDADES[resto] ?? '');
  } else {
    const d = Math.floor(resto / 10);
    const u = resto % 10;
    partes.push(u ? `${DEZENAS[d]} e ${UNIDADES[u]}` : (DEZENAS[d] ?? ''));
  }
  return partes.join(' e ');
}

/** Número inteiro (0 a 999.999.999) por extenso. */
export function numeroPorExtenso(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 999_999_999)
    throw new RangeError(`fora do limite: ${n}`);
  if (n === 0) return 'zero';
  const grupos = [
    { valor: Math.floor(n / 1_000_000), um: 'um milhão', varios: 'milhões' },
    { valor: Math.floor(n / 1000) % 1000, um: 'mil', varios: 'mil' },
    { valor: n % 1000, um: 'um', varios: '' },
  ];
  const usados = grupos.filter((g) => g.valor > 0);
  let texto = '';
  usados.forEach((g, i) => {
    const parte =
      g.valor === 1 ? g.um : `${ate999(g.valor)}${g.varios ? ` ${g.varios}` : ''}`.trim();
    if (i === 0) texto = parte;
    else {
      // "mil e duzentos", "mil e quinze", mas "mil, duzentos e quinze" (regra usual dos cheques)
      const liga = g.valor < 100 || g.valor % 100 === 0 ? ' e ' : ', ';
      texto += liga + parte;
    }
  });
  return texto;
}

/** `15050` → `cento e cinquenta reais e cinquenta centavos` (para recibos). */
export function reaisPorExtenso(centavos: number): string {
  if (!Number.isSafeInteger(centavos) || centavos < 0) {
    throw new RangeError(`centavos inválidos: ${centavos}`);
  }
  const reais = Math.floor(centavos / 100);
  const cent = centavos % 100;
  const partes: string[] = [];
  if (reais > 0) {
    const exato = reais >= 1_000_000 && reais % 1_000_000 === 0;
    partes.push(
      `${numeroPorExtenso(reais)}${exato ? ' de' : ''} ${reais === 1 ? 'real' : 'reais'}`,
    );
  }
  if (cent > 0) partes.push(`${numeroPorExtenso(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`);
  return partes.length ? partes.join(' e ') : 'zero real';
}
