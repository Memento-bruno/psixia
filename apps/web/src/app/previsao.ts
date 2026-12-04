// Previsão estatística de séries mensais (receita, ticket, presença), pedido do Bruno em 04/12:
// "um modelo estatístico olhando para o ano todo e a sazonalidade".
//
// O modelo é o de Holt-Winters (suavização exponencial com tendência amortecida e sazonalidade),
// na família ETS(A,Ad,A) de Hyndman, aplicado ao logaritmo da série. No logaritmo, a sazonalidade
// e a tendência viram multiplicativas ("janeiro costuma ser 20% abaixo"), e a previsão nunca fica
// negativa. Três versões concorrem, da mais simples à completa:
//   - nível: só o patamar atual, que se ajusta mês a mês (suavização exponencial simples);
//   - tendência: patamar + tendência amortecida (o crescimento perde força com o tempo);
//   - sazonal: patamar + tendência amortecida + o peso de cada mês do ano (só com 24 meses ou mais,
//     porque um ano só não separa o que é sazonal do que é acaso).
// Os parâmetros de cada versão saem de uma busca em grade que minimiza o erro de um passo.
// A versão usada é a que teria acertado mais nos meses passados (validação com origem móvel:
// para cada mês recente, ajusta só com o que havia antes e confere a previsão com o real).
// A faixa (pior e melhor cenário) é o intervalo de previsão de 80% do modelo (percentis 10 e 90,
// pela t de Student, que abre mais com pouca história),
// com a variância analítica do ETS por horizonte, recalibrada pelos erros reais da validação.
// Tudo roda no aparelho, em milissegundos; nada sai do navegador.

export type TipoModelo = 'nivel' | 'tendencia' | 'sazonal';

/** Os percentis de um mês previsto. */
export type Faixa = { p10: number; p50: number; p90: number };

type Parametros = { alfa: number; beta: number; gama: number; phi: number };

type Estado = { l: number; b: number; s: number[] };

export type AjusteSerie = {
  tipo: TipoModelo;
  parametros: Parametros;
  /** Desvio do erro de um passo, no logaritmo. */
  sigma: number;
  /** Graus de liberdade do desvio (meses menos parâmetros). */
  gl: number;
  /** Fator que leva a faixa do modelo à oscilação real vista na validação (≥ 1). */
  calibracao: number;
  /** Quantos meses de história o ajuste usou. */
  n: number;
  /** Erro absoluto percentual médio (MAPE) da validação, de 0 a 1; `null` sem validação. */
  erroValidacao: number | null;
};

const PERIODO = 12;
/**
 * O quantil de 90% da t de Student (os percentis 10 e 90, a faixa de 80%) com `gl` graus de
 * liberdade: com pouca história a faixa abre mais, porque o próprio desvio é incerto. Com muitos
 * graus vira o da normal (1,2816).
 */
const T90: [number, number][] = [
  [1, 3.078],
  [2, 1.886],
  [3, 1.638],
  [4, 1.533],
  [5, 1.476],
  [6, 1.44],
  [8, 1.397],
  [10, 1.372],
  [15, 1.341],
  [20, 1.325],
  [30, 1.31],
  [60, 1.296],
  [120, 1.289],
];
export function t90(gl: number): number {
  if (gl <= 1) return 3.078;
  for (let i = 1; i < T90.length; i++) {
    const [g1, t1] = T90[i - 1] as [number, number];
    const [g2, t2] = T90[i] as [number, number];
    if (gl <= g2) return t1 + ((t2 - t1) * (gl - g1)) / (g2 - g1);
  }
  return 1.2816;
}
/** Nenhum cenário passa deste múltiplo do melhor mês do histórico. */
const TETO_SOBRE_MAXIMO = 2;
/** Meses mínimos para ter previsão. */
export const MINIMO_MESES = 3;
/** Meses mínimos para o modelo considerar a sazonalidade. */
export const MINIMO_SAZONAL = 24;

const GRADE_ALFA = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
const GRADE_BETA = [0, 0.02, 0.05, 0.1, 0.2];
const GRADE_GAMA = [0, 0.05, 0.1, 0.2, 0.3];
/**
 * Amortecimento da tendência: 0,5 = o crescimento de hoje some em poucos meses; 0,98 = quase
 * reto. Cada valor é uma versão do modelo na validação (o ajuste de um passo não sabe escolher
 * isso: quem decide é o erro das previsões de vários meses à frente).
 */
const AMORTECIMENTOS = [0.5, 0.8, 0.9, 0.98];

const media = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;

/** O deslocamento antes do logaritmo: meses zerados (férias) não viram −∞. */
function deslocamento(y: readonly (number | null)[]): number {
  const pos = y.filter((v): v is number => v !== null && v > 0);
  if (!pos.length) return 1;
  return 0.1 * media(pos);
}

function estadoInicial(z: readonly (number | null)[], tipo: TipoModelo, mes0: number): Estado {
  const vals = (de: number, ate: number) => z.slice(de, ate).filter((v): v is number => v !== null);
  const s = Array<number>(PERIODO).fill(0);
  if (tipo !== 'sazonal') {
    const ini = vals(0, 3);
    return { l: media(ini.length ? ini : (vals(0, z.length) as number[])), b: 0, s };
  }
  // Decomposição clássica dos dois primeiros anos: média de cada ano dá nível e tendência; o
  // que sobra em cada mês do calendário é o peso inicial do mês.
  const a1 = media(vals(0, 12));
  const a2 = media(vals(12, 24));
  const b = (a2 - a1) / PERIODO;
  const l = a1 - 6.5 * b; // o nível "antes" do primeiro mês
  const somas = Array<number>(PERIODO).fill(0);
  const ns = Array<number>(PERIODO).fill(0);
  for (let t = 0; t < 24; t++) {
    const v = z[t];
    if (v === null || v === undefined) continue;
    const m = (mes0 + t) % PERIODO;
    somas[m] = (somas[m] ?? 0) + v - (l + b * (t + 1));
    ns[m] = (ns[m] ?? 0) + 1;
  }
  for (let m = 0; m < PERIODO; m++) s[m] = ns[m] ? (somas[m] ?? 0) / (ns[m] ?? 1) : 0;
  const ms = media(s);
  const sc = s.map((x) => x - ms);
  // Encolhimento (James-Stein): com só 2 anos, parte do "peso do mês" é acaso. Mede o acaso pelo
  // que sobra depois de nível, tendência e peso, e encolhe os pesos na mesma proporção; em dados
  // sem sazonalidade os pesos vão a zero em vez de inventar um padrão.
  let sobra = 0;
  let nSobra = 0;
  for (let t = 0; t < 24; t++) {
    const v = z[t];
    if (v === null || v === undefined) continue;
    const r = v - (l + b * (t + 1)) - (sc[(mes0 + t) % PERIODO] ?? 0);
    sobra += r * r;
    nSobra++;
  }
  const varAcaso = sobra / Math.max(1, nSobra - PERIODO - 1) / 2;
  const varPeso = media(sc.map((x) => x * x));
  const fator = varPeso > 0 ? Math.max(0, 1 - varAcaso / varPeso) : 0;
  return { l, b, s: sc.map((x) => x * fator) };
}

/** Passa o filtro pela série; devolve a soma dos erros ao quadrado e o estado final. */
function filtrar(
  z: readonly (number | null)[],
  tipo: TipoModelo,
  p: Parametros,
  ini: Estado,
  mes0: number,
): { sse: number; nErros: number; estado: Estado } {
  let { l, b } = ini;
  const s = [...ini.s];
  let sse = 0;
  let nErros = 0;
  const comTendencia = tipo !== 'nivel';
  const sazonal = tipo === 'sazonal';
  for (let t = 0; t < z.length; t++) {
    const m = (mes0 + t) % PERIODO;
    const bt = comTendencia ? p.phi * b : 0;
    const previsto = l + bt + (sazonal ? (s[m] ?? 0) : 0);
    const v = z[t];
    const e = v === null || v === undefined ? 0 : v - previsto;
    if (v !== null && v !== undefined) {
      sse += e * e;
      nErros++;
    }
    l = l + bt + p.alfa * e;
    if (comTendencia) b = bt + p.beta * e;
    if (sazonal) s[m] = (s[m] ?? 0) + p.gama * e;
  }
  return { sse, nErros, estado: { l, b, s } };
}

function grade(tipo: TipoModelo, phis: readonly number[]): Parametros[] {
  const r: Parametros[] = [];
  for (const alfa of GRADE_ALFA) {
    if (tipo === 'nivel') {
      r.push({ alfa, beta: 0, gama: 0, phi: 1 });
      continue;
    }
    for (const beta of GRADE_BETA) {
      if (beta > alfa) continue;
      for (const phi of phis) {
        if (tipo === 'tendencia') {
          r.push({ alfa, beta, gama: 0, phi });
          continue;
        }
        for (const gama of GRADE_GAMA) if (gama <= 1 - alfa) r.push({ alfa, beta, gama, phi });
      }
    }
  }
  return r;
}

type Ajuste = {
  tipo: TipoModelo;
  p: Parametros;
  sigma: number;
  gl: number;
  estado: Estado;
  mesFinal: number;
};

function ajustar(
  z: readonly (number | null)[],
  tipo: TipoModelo,
  mes0: number,
  phis: readonly number[],
): Ajuste {
  const ini = estadoInicial(z, tipo, mes0);
  let melhor: { sse: number; nErros: number; p: Parametros; estado: Estado } | null = null;
  for (const p of grade(tipo, phis)) {
    const f = filtrar(z, tipo, p, ini, mes0);
    if (!melhor || f.sse < melhor.sse) melhor = { ...f, p };
  }
  const m = melhor as NonNullable<typeof melhor>;
  // Graus de liberdade: parâmetros de suavização e estados iniciais estimados.
  const k = tipo === 'nivel' ? 2 : tipo === 'tendencia' ? 4 : 5 + PERIODO;
  const gl = Math.max(1, m.nErros - Math.min(k, m.nErros - 1));
  return {
    tipo,
    p: m.p,
    sigma: Math.sqrt(m.sse / gl),
    gl,
    estado: m.estado,
    mesFinal: (mes0 + z.length) % PERIODO,
  };
}

/** Previsão pontual (no log) e variância relativa (em unidades de σ²) para h = 1..H. */
function projetar(a: Ajuste, horizonte: number): { media: number; fatorVar: number }[] {
  const { l, b, s } = a.estado;
  const { alfa, beta, gama, phi } = a.p;
  const r: { media: number; fatorVar: number }[] = [];
  let somaPhi = 0; // φ + φ² + … + φ^h
  let fator = 1;
  for (let h = 1; h <= horizonte; h++) {
    somaPhi += phi ** h;
    const m = (a.mesFinal + h - 1) % PERIODO;
    const tendencia = a.tipo === 'nivel' ? 0 : somaPhi * b;
    r.push({ media: l + tendencia + (a.tipo === 'sazonal' ? (s[m] ?? 0) : 0), fatorVar: fator });
    // c_h = α + β(φ+…+φ^h) + γ·[h múltiplo de 12]  (Hyndman et al., 2008, classe 1)
    const c =
      alfa +
      (a.tipo === 'nivel' ? 0 : beta * somaPhi) +
      (a.tipo === 'sazonal' && h % PERIODO === 0 ? gama : 0);
    fator += c * c;
  }
  return r;
}

const MINIMO_TIPO: Record<TipoModelo, number> = {
  nivel: MINIMO_MESES,
  tendencia: 6,
  sazonal: MINIMO_SAZONAL,
};

function tiposPossiveis(n: number): TipoModelo[] {
  if (n < 6) return ['nivel'];
  if (n < MINIMO_SAZONAL) return ['nivel', 'tendencia'];
  return ['nivel', 'tendencia', 'sazonal'];
}

/**
 * Validação com origem móvel: para cada um dos últimos meses, ajusta com o que havia antes e
 * prevê de 1 a `h` meses à frente. Devolve o erro médio no log e os erros padronizados.
 */
function validar(
  z: readonly (number | null)[],
  tipo: TipoModelo,
  mes0: number,
  origens: number,
  h: number,
  phis: readonly number[],
  /** A primeira origem: a mesma para todas as versões, para a comparação ser justa. */
  primeira: number,
): { erroAbs: number; padronizados: number[] } | null {
  const n = z.length;
  const erros: number[] = [];
  const padronizados: number[] = [];
  for (let o = Math.max(primeira, n - origens); o < n; o++) {
    const a = ajustar(z.slice(0, o), tipo, mes0, phis);
    const proj = projetar(a, Math.min(h, n - o));
    proj.forEach((pr, i) => {
      const v = z[o + i];
      if (v === null || v === undefined) return;
      const e = v - pr.media;
      erros.push(Math.abs(e));
      const dp = a.sigma * Math.sqrt(pr.fatorVar);
      if (dp > 0) padronizados.push(e / dp);
    });
  }
  if (!erros.length) return null;
  return { erroAbs: media(erros), padronizados };
}

export type ResultadoPrevisao = { faixas: Faixa[]; ajuste: AjusteSerie };

/**
 * Prevê `horizonte` meses depois do último valor de `y` (série mensal, em ordem, `null` = mês sem
 * dado). `mes0` é o mês do calendário do primeiro valor (0 = janeiro). `null` com pouco histórico.
 */
export function preverSerie(
  y: readonly (number | null)[],
  mes0: number,
  horizonte: number,
): ResultadoPrevisao | null {
  const n = y.filter((v) => v !== null).length;
  if (n < MINIMO_MESES || y.length < MINIMO_MESES) return null;
  const c = deslocamento(y);
  const z = y.map((v) => (v === null ? null : Math.log(Math.max(0, v) + c)));

  // A versão que teria errado menos nos últimos 12 meses (previsões de 1 a 6 meses à frente).
  // As versões do modelo: só o nível; e, para tendência e sazonal, uma por amortecimento.
  const candidatos: { tipo: TipoModelo; phis: readonly number[] }[] = [];
  for (const t of tiposPossiveis(y.length))
    if (t === 'nivel') candidatos.push({ tipo: t, phis: [1] });
    else for (const f of AMORTECIMENTOS) candidatos.push({ tipo: t, phis: [f] });
  // Vence a versão que teria errado menos nos últimos 12 meses, prevendo de 1 a 6 meses à frente.
  // A mais simples ganha os empates: a complexa precisa errar pelo menos 2% menos.
  const primeira = Math.max(...candidatos.map((c) => MINIMO_TIPO[c.tipo]));
  let escolhido = candidatos[0] as (typeof candidatos)[number];
  let validacao: ReturnType<typeof validar> = null;
  let melhor = Number.POSITIVE_INFINITY;
  for (const cand of candidatos) {
    const v = validar(z, cand.tipo, mes0, 12, 6, cand.phis, primeira);
    if (v && v.erroAbs < melhor * 0.98) {
      melhor = v.erroAbs;
      escolhido = cand;
      validacao = v;
    }
  }

  const a = ajustar(z, escolhido.tipo, mes0, escolhido.phis);
  // Calibração: se os erros reais foram maiores do que o modelo esperava, a faixa alarga na mesma
  // proporção (raiz da média dos erros padronizados ao quadrado). Nunca estreita.
  const pad = validacao?.padronizados ?? [];
  const calibracao = pad.length >= 4 ? Math.max(1, Math.sqrt(media(pad.map((x) => x * x)))) : 1.25;

  const t = t90(a.gl);
  // Trava de bom senso: com histórico ralo (meses zerados e soltos), a faixa no logaritmo fica
  // enorme e o melhor cenário iria a valores absurdos. Nenhum cenário passa do dobro do melhor
  // mês já visto (um consultório que cresce 60% ao ano não chega a isso em 12 meses).
  const limite = TETO_SOBRE_MAXIMO * Math.max(...y.filter((v): v is number => v !== null));
  const faixas = projetar(a, horizonte).map(({ media: mu, fatorVar }) => {
    const dp = a.sigma * calibracao * Math.sqrt(fatorVar);
    const volta = (x: number) => Math.min(limite, Math.max(0, Math.exp(x) - c));
    return { p10: volta(mu - t * dp), p50: volta(mu), p90: volta(mu + t * dp) };
  });
  // Com os pesos encolhidos quase a zero, a sazonalidade não mudou nada: não diz que usou.
  const amplitude = Math.max(...a.estado.s) - Math.min(...a.estado.s);
  const tipo = escolhido.tipo === 'sazonal' && amplitude < 0.05 ? 'tendencia' : escolhido.tipo;
  return {
    faixas,
    ajuste: {
      tipo,
      parametros: a.p,
      sigma: a.sigma,
      gl: a.gl,
      calibracao,
      n,
      erroValidacao: validacao ? Math.exp(validacao.erroAbs) - 1 : null,
    },
  };
}
