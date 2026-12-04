// Teste histórico (backtest) da previsão de receita, pedido do Bruno em 04/12: bancos fictícios de
// consultórios com sazonalidade, tendência, ruído, feriados, férias e saída de pacientes; prevê o
// passado (mês a mês, só com o que havia antes) e o futuro (últimos 12 meses escondidos) e compara
// com o real. Compara também com o método antigo (média dos últimos 6 meses).
//
//   pnpm --filter @psixia/web exec tsx scripts/backtest-previsao.ts [sementes] [arquivo-series.json]
//
// O arquivo opcional tem { "nome": { "2025-09": 2100, ... } } (faturado por mês em reais), para
// rodar também em bancos de verdade sem que os dados entrem no repositório.
// Os consultórios são simulados sessão a sessão; os parâmetros vêm de como um consultório
// costuma ser, e não foram ajustados para o modelo acertar mais.
import { readFileSync } from 'node:fs';
import { type Mes, somarMeses } from '../src/app/analises';
import { diasDeAtendimento, feriados, preverReceita } from '../src/app/capacidade';

// ─── Números aleatórios com semente (o mesmo resultado a cada rodada) ─────────────────────────
function gerador(semente: number) {
  let a = semente >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const poisson = (l: number) => {
    // Knuth para l pequeno, normal para l grande.
    if (l > 30) return Math.max(0, Math.round(l + Math.sqrt(l) * normal()));
    const L = Math.exp(-l);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= u();
    } while (p > L);
    return k - 1;
  };
  const normal = () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
  return { u, poisson, normal };
}

// ─── Consultório simulado ─────────────────────────────────────────────────────────────────
type Cenario = {
  nome: string;
  inicio: string; // primeiro mês
  fim: string; // último mês completo
  /** Pacientes novos por mês no começo e o crescimento disso por ano (1 = estável). */
  novosPorMes: number;
  crescimentoAnual: number;
  /** Chance de um paciente sair em cada mês. */
  saidaMensal: number;
  /** Peso da procura por mês do calendário (jan..dez); `null` = igual o ano todo. */
  procura: number[] | null;
  /** Férias da psicóloga: [mês, dia inicial, dia final]. */
  ferias: [number, number, number][];
  /** Pacientes faltam e cancelam mais em dezembro, janeiro e julho. */
  ausenciaSazonal: boolean;
  preco: number; // reais, no primeiro ano
};

// Procura típica: cai em dez/jan/jul, sobe em mar e ago (volta das férias). Mesma para todos.
const PROCURA_TIPICA = [0.7, 1.0, 1.3, 1.1, 1.05, 0.95, 0.75, 1.25, 1.1, 1.05, 0.95, 0.6];

const CENARIOS: Cenario[] = [
  {
    nome: 'estável, com férias e sazonalidade',
    inicio: '2022-01',
    fim: '2026-11',
    novosPorMes: 4,
    crescimentoAnual: 1,
    saidaMensal: 0.12,
    procura: PROCURA_TIPICA,
    ferias: [
      [1, 2, 20],
      [7, 10, 20],
      [12, 22, 31],
    ],
    ausenciaSazonal: true,
    preco: 180,
  },
  {
    nome: 'crescendo (começou há 3 anos)',
    inicio: '2023-06',
    fim: '2026-11',
    novosPorMes: 2,
    crescimentoAnual: 1.6,
    saidaMensal: 0.1,
    procura: PROCURA_TIPICA,
    ferias: [
      [1, 5, 20],
      [12, 23, 31],
    ],
    ausenciaSazonal: true,
    preco: 150,
  },
  {
    nome: 'encolhendo',
    inicio: '2022-01',
    fim: '2026-11',
    novosPorMes: 5,
    crescimentoAnual: 0.8,
    saidaMensal: 0.12,
    procura: PROCURA_TIPICA,
    ferias: [
      [1, 2, 15],
      [7, 15, 25],
    ],
    ausenciaSazonal: true,
    preco: 200,
  },
  {
    nome: 'pequeno (poucos pacientes, muito ruído)',
    inicio: '2022-01',
    fim: '2026-11',
    novosPorMes: 1.2,
    crescimentoAnual: 1,
    saidaMensal: 0.1,
    procura: PROCURA_TIPICA,
    ferias: [[1, 2, 25]],
    ausenciaSazonal: true,
    preco: 220,
  },
  {
    nome: 'volume real (≈750 pacientes, ≈2.000 sessões, alta rotatividade)',
    inicio: '2022-09',
    fim: '2026-11',
    novosPorMes: 15,
    crescimentoAnual: 1,
    saidaMensal: 0.75,
    procura: PROCURA_TIPICA,
    ferias: [
      [1, 2, 20],
      [7, 10, 20],
    ],
    ausenciaSazonal: true,
    preco: 160,
  },
  {
    nome: 'sem sazonalidade (atende o ano todo)',
    inicio: '2022-01',
    fim: '2026-11',
    novosPorMes: 4,
    crescimentoAnual: 1,
    saidaMensal: 0.12,
    procura: null,
    ferias: [],
    ausenciaSazonal: false,
    preco: 180,
  },
  {
    nome: 'pouco histórico (15 meses)',
    inicio: '2025-09',
    fim: '2026-11',
    novosPorMes: 4,
    crescimentoAnual: 1,
    saidaMensal: 0.12,
    procura: PROCURA_TIPICA,
    ferias: [
      [1, 2, 20],
      [7, 10, 20],
    ],
    ausenciaSazonal: true,
    preco: 180,
  },
];

const SEG_A_SEX = new Set([1, 2, 3, 4, 5]);
const somarDias = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

/**
 * Faturado de cada mês (reais) de um consultório simulado. Com `bifurcar`, a partir daquele mês a
 * sorte muda (outra semente): o mesmo consultório, com a mesma carteira, vivendo outro futuro.
 */
function simular(
  c: Cenario,
  semente: number,
  bifurcar?: { mes: string; semente: number },
): Map<string, number> {
  let r = gerador(semente);
  type Pac = { dia: number; quinzenal: boolean; preco: number; desde: string };
  let pacientes: Pac[] = [];
  const fat = new Map<string, number>();
  const anoIni = Number(c.inicio.slice(0, 4));
  // Começa com uma carteira (salvo o consultório que está começando).
  const inicial = c.crescimentoAnual > 1.3 ? 0 : Math.round((c.novosPorMes / c.saidaMensal) * 0.8);
  const novoPac = (mes: string): Pac => {
    const anos = Number(mes.slice(0, 4)) - anoIni;
    return {
      dia: 1 + Math.floor(r.u() * 5),
      quinzenal: r.u() < 0.25,
      preco: Math.round(c.preco * 1.06 ** anos * (0.85 + 0.3 * r.u())),
      desde: mes,
    };
  };
  for (let i = 0; i < inicial; i++) pacientes.push(novoPac(c.inicio));
  for (let k = c.inicio; k <= c.fim; k = somarMeses(`${k}-01`, 1).slice(0, 7)) {
    if (bifurcar && k === bifurcar.mes) r = gerador(bifurcar.semente);
    const mes = Number(k.slice(5, 7));
    const anos = (Number(k.slice(0, 4)) - anoIni) * 12 + mes - 1;
    const proc = c.procura ? (c.procura[mes - 1] ?? 1) : 1;
    const lambda = c.novosPorMes * c.crescimentoAnual ** (anos / 12) * proc;
    for (let i = r.poisson(lambda); i > 0; i--) pacientes.push(novoPac(k));
    // Mais saídas em dezembro (fim de ano) quando há sazonalidade.
    const saida = c.saidaMensal * (c.ausenciaSazonal && mes === 12 ? 1.5 : 1);
    pacientes = pacientes.filter((p) => p.desde === k || r.u() > saida);
    const f = feriados(Number(k.slice(0, 4)));
    let total = 0;
    for (let d = `${k}-01`; d.startsWith(k); d = somarDias(d, 1)) {
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      const dia = Number(d.slice(8, 10));
      if (!SEG_A_SEX.has(dow) || f.has(d)) continue;
      if (c.ferias.some(([m, a, b]) => m === mes && dia >= a && dia <= b)) continue;
      const semana = Math.floor((new Date(`${d}T12:00:00Z`).getTime() / 86400000 + 3) / 7);
      for (const p of pacientes) {
        if (p.dia !== dow || (p.quinzenal && semana % 2 === 1)) continue;
        // Ausência: falta (cobrada), justificada (não cobrada) ou o paciente sumiu na semana.
        const aus = c.ausenciaSazonal && (mes === 1 || mes === 7 || mes === 12) ? 0.25 : 0.12;
        const x = r.u();
        if (x < aus * 0.6) continue; // justificada / desmarcou
        total += p.preco; // veio, ou faltou e foi cobrado
      }
    }
    fat.set(k, total);
  }
  return fat;
}

// ─── Os dois métodos ──────────────────────────────────────────────────────────────────────
const mesInfo = (chave: string, reais: number): Mes => ({
  chave,
  faturadoCentavos: Math.round(reais * 100),
  recebidoCentavos: Math.round(reais * 100),
  ticketMedioCentavos: null,
  presenca: null,
  sessoes: 0,
});

type Cen = { pior: number; medio: number; melhor: number };

/** Modelo novo: Holt-Winters por dia de atendimento (o que o app usa). */
function novo(hist: Mes[], hoje: string): Map<string, Cen> | null {
  return preverReceita(hist, null, hoje)?.meses ?? null;
}

/** Método antigo (até 03/12): média dos últimos 6 meses, faixa pelos erros p20/p80. */
function antigo(hist: Mes[], hoje: string): Map<string, Cen> | null {
  const mesHoje = hoje.slice(0, 7);
  const nDias = (m: string) => diasDeAtendimento(m, SEG_A_SEX).length;
  const serie = hist
    .filter((m) => m.chave < mesHoje)
    .map((m) => ({ chave: m.chave, valor: m.faturadoCentavos / nDias(m.chave) }));
  const media = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;
  const porAno = new Map<string, (number | null)[]>();
  for (const m of serie) {
    const l = porAno.get(m.chave.slice(0, 4)) ?? Array<number | null>(12).fill(null);
    l[Number(m.chave.slice(5, 7)) - 1] = m.valor;
    porAno.set(m.chave.slice(0, 4), l);
  }
  const razoes: number[][] = Array.from({ length: 12 }, () => []);
  for (const l of porAno.values()) {
    if (l.some((v) => v === null || v <= 0)) continue;
    const md = media(l as number[]);
    l.forEach((v, i) => {
      razoes[i]?.push((v as number) / md);
    });
  }
  const saz = (razoes[0]?.length ?? 0) < 2 ? Array(12).fill(1) : razoes.map((x) => media(x));
  const peso = (k: string) => saz[Number(k.slice(5, 7)) - 1] || 1;
  const limpos = serie.map((m) => ({ ...m, semSaz: m.valor / peso(m.chave) }));
  if (limpos.length < 3) return null;
  const nivel = (ate: number) =>
    media(limpos.slice(Math.max(0, ate - 6), ate).map((m) => m.semSaz));
  const erros: number[] = [];
  for (let i = 3; i < limpos.length; i++) {
    const prev = nivel(i) * peso(limpos[i]?.chave ?? '');
    if (prev > 0) erros.push((limpos[i]?.valor ?? 0) / prev);
  }
  const o = erros.slice(-24).sort((a, b) => a - b);
  const pct = (p: number) => {
    const pos = (o.length - 1) * p;
    const i = Math.floor(pos);
    return (o[i] ?? 0) + ((o[Math.min(i + 1, o.length - 1)] ?? 0) - (o[i] ?? 0)) * (pos - i);
  };
  const [baixo, alto] =
    o.length >= 4 ? [Math.min(1, pct(0.2)), Math.max(1, pct(0.8))] : [0.85, 1.15];
  const base = nivel(limpos.length);
  const r = new Map<string, Cen>();
  for (let i = 0; i < 12; i++) {
    const k = somarMeses(`${mesHoje}-01`, i).slice(0, 7);
    const medio = base * peso(k) * nDias(k);
    r.set(k, { pior: medio * baixo, medio, melhor: medio * alto });
  }
  return r;
}

// ─── Medidas ──────────────────────────────────────────────────────────────────────────────
// Acerto = 100% − erro absoluto somado ÷ real somado (WAPE): cada real errado pesa igual. O MAPE
// (média dos erros percentuais) explode em mês de férias com faturamento perto de zero (errar
// R$ 300 num mês de R$ 500 vira 60%), então ele não serve para dizer "quanto acerta em dinheiro".
type Acum = { erro: number; real: number; dentro: number; n: number };
const novoAcum = (): Acum => ({ erro: 0, real: 0, dentro: 0, n: 0 });
function somar(a: Acum, previsto: Cen, real: number) {
  a.erro += Math.abs(previsto.medio - real);
  a.real += real;
  a.n++;
  if (real >= previsto.pior - 1e-6 && real <= previsto.melhor + 1e-6) a.dentro++;
}
const acerto = (a: Acum) => 100 - (100 * a.erro) / a.real;
const fmt = (a: Acum) =>
  a.n
    ? `acerto ${acerto(a).toFixed(1).padStart(5)}%  ·  real dentro da faixa ${((100 * a.dentro) / a.n).toFixed(0).padStart(3)}% (${a.n} previsões)`
    : 'sem dados'.padStart(12);

type Metodo = (h: Mes[], hoje: string) => Map<string, Cen> | null;

function avaliar(fat: Map<string, number>, metodo: Metodo) {
  const chaves = [...fat.keys()];
  const hist = chaves.map((k) => mesInfo(k, fat.get(k) ?? 0));
  const passado1 = novoAcum(); // 1 mês à frente, em todo o passado
  const passado3 = novoAcum(); // 1 a 3 meses à frente
  const futuro = novoAcum(); // últimos 12 meses escondidos, mês a mês
  const ano = novoAcum(); // soma dos 12 meses escondidos
  for (let o = 6; o < chaves.length; o++) {
    const hoje = `${chaves[o]}-01`;
    const p = metodo(hist.slice(0, o), hoje);
    if (!p) continue;
    for (let h = 0; h < 3 && o + h < chaves.length; h++) {
      const k = chaves[o + h] as string;
      const c = p.get(k);
      if (!c) continue;
      if (h === 0) somar(passado1, c, (fat.get(k) ?? 0) * 100);
      somar(passado3, c, (fat.get(k) ?? 0) * 100);
    }
  }
  const oFut = chaves.length - 12;
  if (oFut >= 3) {
    const p = metodo(hist.slice(0, oFut), `${chaves[oFut]}-01`);
    if (p) {
      const soma = { pior: 0, medio: 0, melhor: 0 };
      let real = 0;
      for (let i = oFut; i < chaves.length; i++) {
        const k = chaves[i] as string;
        const c = p.get(k);
        if (!c) continue;
        somar(futuro, c, (fat.get(k) ?? 0) * 100);
        soma.pior += c.pior;
        soma.medio += c.medio;
        soma.melhor += c.melhor;
        real += (fat.get(k) ?? 0) * 100;
      }
      somar(ano, soma, real);
    }
  }
  return { passado1, passado3, futuro, ano };
}

function juntar(xs: ReturnType<typeof avaliar>[]) {
  const r = { passado1: novoAcum(), passado3: novoAcum(), futuro: novoAcum(), ano: novoAcum() };
  for (const x of xs)
    for (const k of Object.keys(r) as (keyof typeof r)[]) {
      r[k].erro += x[k].erro;
      r[k].real += x[k].real;
      r[k].dentro += x[k].dentro;
      r[k].n += x[k].n;
    }
  return r;
}

/**
 * O limite do possível: o acerto de quem soubesse TUDO do consultório (as regras da simulação e
 * cada paciente da carteira no dia da previsão), menos a sorte dos meses seguintes. Para cada
 * banco, o mesmo consultório vive 60 futuros diferentes a partir do mês da previsão; a média
 * deles é a melhor previsão possível, e o quanto o futuro real se afasta dela é puro acaso.
 */
function limiteTeorico(c: Cenario, sementes: number[]): { mes: Acum; ano: Acum } {
  const mes = novoAcum();
  const ano = novoAcum();
  for (const s of sementes) {
    const real = simular(c, s);
    const chaves = [...real.keys()];
    if (chaves.length < 15) continue;
    const futuro = chaves.slice(-12);
    const outros = Array.from({ length: 60 }, (_, j) =>
      simular(c, s, { mes: futuro[0] as string, semente: s * 977 + j + 1 }),
    );
    let somaEsp = 0;
    let somaReal = 0;
    for (const k of futuro) {
      const esp = outros.reduce((t, o) => t + (o.get(k) ?? 0), 0) / outros.length;
      const v = real.get(k) ?? 0;
      somar(mes, { pior: 0, medio: esp, melhor: 0 }, v);
      somaEsp += esp;
      somaReal += v;
    }
    somar(ano, { pior: 0, medio: somaEsp, melhor: 0 }, somaReal);
  }
  return { mes, ano };
}

function relatorio(
  nome: string,
  bancos: Map<string, number>[],
  cenario?: { c: Cenario; sementes: number[] },
) {
  console.log(`\n## ${nome} (${bancos.length} banco${bancos.length > 1 ? 's' : ''})`);
  if (cenario) {
    const l = limiteTeorico(cenario.c, cenario.sementes);
    console.log(
      `- limite do possível (sabendo tudo, menos a sorte): 12 meses mês a mês ${acerto(l.mes).toFixed(1)}%, total dos 12 meses ${acerto(l.ano).toFixed(1)}%`,
    );
  }
  for (const [rotulo, metodo] of [
    ['novo (Holt-Winters)', novo],
    ['antigo (média 6 meses)', antigo],
  ] as const) {
    const r = juntar(bancos.map((b) => avaliar(b, metodo)));
    console.log(`- ${rotulo}`);
    console.log(`  passado, 1 mês à frente ....... ${fmt(r.passado1)}`);
    console.log(`  passado, 1 a 3 meses à frente . ${fmt(r.passado3)}`);
    console.log(`  futuro, 12 meses mês a mês .... ${fmt(r.futuro)}`);
    console.log(`  futuro, total dos 12 meses .... ${fmt(r.ano)}`);
  }
}

const sementes = Number(process.argv[2] ?? 20);
console.log(`# Backtest da previsão de receita — ${sementes} bancos fictícios por cenário`);
console.log(
  'acerto = 100% − (erro absoluto somado ÷ faturado real somado); faixa = entre o pior e o melhor cenário (meta: 80%)',
);
// PREVISAO_SEMENTE muda o conjunto de bancos (para testar ideias num conjunto e conferir no outro).
const base = Number(process.env.PREVISAO_SEMENTE ?? 1000);
CENARIOS.forEach((c, n) => {
  const ss = Array.from({ length: sementes }, (_, i) => base * (n + 1) + i);
  relatorio(
    c.nome,
    ss.map((s) => simular(c, s)),
    { c, sementes: ss },
  );
});
if (process.argv[3]) {
  const extra = JSON.parse(readFileSync(process.argv[3], 'utf8')) as Record<
    string,
    Record<string, number>
  >;
  for (const [nome, meses] of Object.entries(extra))
    relatorio(nome, [new Map(Object.entries(meses).sort())]);
}
