// As análises do painel novo (redesign, 2026-10-23): comparação de períodos, previsão em três
// cenários, risco de abandono, aniversários e os gráficos de perfil. Tudo puro (sem banco, sem
// tela) para testar; as contas de dinheiro e presença continuam as de packages/core, as mesmas
// dos cards, para card e gráfico nunca discordarem.
import { hojeLocal, resumoFinanceiro, situacaoFinanceira } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { MINIMO_SAZONAL, preverSerie, type TipoModelo } from './previsao';

// ─── Parcelas de pacote (grupo fiscal, 06/11) ──────────────────────────────────────────────
// O dinheiro de um pacote está nas parcelas, pela data de vencimento: paga = recebido; vencida e
// não paga = a receber; a vencer e não paga ainda não conta. As sessões do pacote não somam valor
// (situação `pacote`), então nada conta duas vezes. Parcela que vence depois de hoje e já foi paga
// é como a sessão futura paga: fica fora dos totais (vai para `adiantado`), senão o Total do ano
// somava um mês que a tabela ainda não mostra.

export type SomaParcelas = {
  recebido: number;
  aReceber: number;
  nAReceber: number;
  /** Paga antes de vencer (vencimento depois de hoje): fora de `recebido`. */
  adiantado: number;
  nAdiantadas: number;
};

export function somaParcelas(
  p: Pick<PacienteLista, 'parcelas'>,
  filtro: (data: string | null) => boolean,
  hoje: string = hojeLocal(),
): SomaParcelas {
  const r: SomaParcelas = { recebido: 0, aReceber: 0, nAReceber: 0, adiantado: 0, nAdiantadas: 0 };
  for (const x of p.parcelas ?? []) {
    if (!filtro(x.vencimento)) continue;
    if (x.vencimento > hoje) {
      if (x.paga) {
        r.adiantado += x.valor_centavos;
        r.nAdiantadas++;
      }
    } else if (x.paga) r.recebido += x.valor_centavos;
    else {
      r.aReceber += x.valor_centavos;
      r.nAReceber++;
    }
  }
  return r;
}

// ─── Datas (texto AAAA-MM-DD, sem fuso: o dia é o do consultório) ──────────────────────────

const dia = (d: string) =>
  Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const DIA_MS = 86_400_000;
export const diasEntre = (de: string, ate: string) => Math.round((dia(ate) - dia(de)) / DIA_MS);
const doisDigitos = (n: number) => String(n).padStart(2, '0');
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

/** Soma meses mantendo o dia (31/03 − 1 mês = 28 ou 29/02). */
export function somarMeses(d: string, meses: number): string {
  const total = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + meses;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const dd = Math.min(Number(d.slice(8, 10)), ultimoDia(ano, mes));
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dd)}`;
}

export function somarDias(d: string, dias: number): string {
  const x = new Date(dia(d) + dias * DIA_MS);
  return `${x.getUTCFullYear()}-${doisDigitos(x.getUTCMonth() + 1)}-${doisDigitos(x.getUTCDate())}`;
}

// ─── Períodos e comparação ─────────────────────────────────────────────────────────────────

/** Parte do ano escolhida no filtro: um mês (`01`…`12`), um trimestre (`T1`…`T4`) ou semestre (`S1`, `S2`). */
export type ParteAno = string;

export const PARTES: { valor: ParteAno; nome: string }[] = [
  { valor: 'S1', nome: '1º semestre' },
  { valor: 'S2', nome: '2º semestre' },
  { valor: 'T1', nome: '1º trimestre' },
  { valor: 'T2', nome: '2º trimestre' },
  { valor: 'T3', nome: '3º trimestre' },
  { valor: 'T4', nome: '4º trimestre' },
];

/** Os meses (1 a 12) que a parte cobre; `null` = o ano todo. */
export function mesesDaParte(parte: ParteAno | null): [number, number] {
  if (!parte) return [1, 12];
  if (parte[0] === 'T') {
    const t = Number(parte.slice(1));
    return [t * 3 - 2, t * 3];
  }
  if (parte[0] === 'S') {
    const s = Number(parte.slice(1));
    return [s * 6 - 5, s * 6];
  }
  const m = Number(parte);
  return [m, m];
}

export type Comparar = 'anterior' | 'ano_anterior' | null;

export type Intervalo = { de: string; ate: string };

/** O período do filtro como datas; sem ano não há intervalo (o mês vale para todos os anos). */
export function intervaloDoFiltro(ano: string | null, parte: ParteAno | null): Intervalo | null {
  if (!ano) return null;
  const [m1, m2] = mesesDaParte(parte);
  const a = Number(ano);
  return {
    de: `${ano}-${doisDigitos(m1)}-01`,
    ate: `${ano}-${doisDigitos(m2)}-${doisDigitos(ultimoDia(a, m2))}`,
  };
}

export type Comparacao = {
  /** O período atual, cortado em hoje quando hoje cai dentro dele. */
  atual: Intervalo;
  anterior: Intervalo;
  /** "set/2026", "3º tri/2025", "1/1 a 23/10 de 2025". */
  rotulo: string;
  /** O período atual foi cortado em hoje (comparação "até o mesmo dia"). */
  cortado: boolean;
};

const MES_CURTO = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
];
const dm = (d: string) => `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))}`;

function rotuloIntervalo(i: Intervalo, meses: number, cortado: boolean): string {
  const ano = i.de.slice(0, 4);
  const m = Number(i.de.slice(5, 7));
  const nome =
    meses === 1
      ? `${MES_CURTO[m - 1]}/${ano}`
      : meses === 3
        ? `${Math.ceil(m / 3)}º tri/${ano}`
        : meses === 6
          ? `${Math.ceil(m / 6)}º sem/${ano}`
          : ano;
  return cortado ? `${nome} até ${dm(i.ate)}` : nome;
}

/**
 * O período a comparar. "anterior" = o mês, trimestre, semestre ou ano imediatamente antes;
 * "ano_anterior" = a mesma parte do ano anterior. Se hoje está dentro do período, os dois param
 * no mesmo dia (ex.: 1/1 a 23/10 de 2026 contra 1/1 a 23/10 de 2025), para a conta ser justa.
 */
export function comparacao(
  ano: string | null,
  parte: ParteAno | null,
  comparar: Comparar,
  hoje: string,
): Comparacao | null {
  const i = intervaloDoFiltro(ano, parte);
  if (!i || !comparar) return null;
  if (i.de > hoje) return null;
  const [m1, m2] = mesesDaParte(parte);
  const meses = m2 - m1 + 1;
  const passo = comparar === 'anterior' ? meses : 12;
  const cortado = hoje >= i.de && hoje < i.ate;
  const atual = cortado ? { de: i.de, ate: hoje } : i;
  const fimAnt = somarMeses(`${i.ate.slice(0, 7)}-01`, -passo);
  const ateCheio = `${fimAnt.slice(0, 8)}${doisDigitos(ultimoDia(Number(fimAnt.slice(0, 4)), Number(fimAnt.slice(5, 7))))}`;
  const deAnt = somarMeses(i.de, -passo);
  // Cortado: o mesmo número de dias já passados no período atual, sem passar do fim do anterior
  // (trimestres e semestres têm tamanhos diferentes; contar por mês perdia o último dia).
  const ateAnt = cortado ? somarDias(deAnt, diasEntre(i.de, hoje)) : ateCheio;
  const anterior = { de: deAnt, ate: ateAnt < ateCheio ? ateAnt : ateCheio };
  return { atual, anterior, rotulo: rotuloIntervalo(anterior, meses, cortado), cortado };
}

export const noIntervalo = (data: string | null, i: Intervalo) =>
  !!data && data >= i.de && data <= i.ate;

// ─── A regra das sessões futuras (uma só, para todas as telas) ─────────────────────────────

/**
 * Sessão marcada para depois de hoje não conta como sessão, faturado, a receber, presença, custo
 * nem atendido/novo. Sessão sem data (do app antigo) não é futura: continua contando.
 */
export const jaAconteceu = (data: string | null, hoje: string) => !data || data <= hoje;

/** As sessões que já aconteceram (ou não têm data); a lista de entrada não muda. */
export function ateHoje<T extends { data: string | null }>(
  sessoes: readonly T[],
  hoje: string,
): T[] {
  return sessoes.filter((s) => jaAconteceu(s.data, hoje));
}

/**
 * Dinheiro já recebido por sessão marcada para depois de hoje (pago adiantado). Fica fora dos
 * totais, para a soma dos meses bater com o Total, e aparece à parte como "Recebido adiantado".
 */
export function recebidoAdiantado(
  sessoes: readonly SessaoResumo[],
  hoje: string,
  filtro: (data: string | null) => boolean = () => true,
): { centavos: number; sessoes: number } {
  let centavos = 0;
  let n = 0;
  for (const s of sessoes) {
    if (jaAconteceu(s.data, hoje) || !filtro(s.data) || s.paga !== true) continue;
    centavos += s.valor_centavos ?? 0;
    n++;
  }
  return { centavos, sessoes: n };
}

// ─── Indicadores (os números do painel) ────────────────────────────────────────────────────

/** Atendimento = sessão em que o paciente veio (presente, ou sem presença marcada, como no app antigo). */
export const veio = (s: SessaoResumo) =>
  s.presenca !== 'falta' && s.presenca !== 'falta_justificada';

export type Indicadores = {
  atendidos: number;
  sessoes: number;
  presenca: number | null;
  recebidoCentavos: number;
  aReceberCentavos: number;
  sessoesAReceber: number;
  /** Recebido + a receber: tudo o que as sessões do período valem (faltas cobradas incluídas). */
  faturadoCentavos: number;
  ticketMedioCentavos: number | null;
  faltas: number;
  /** Pacientes cuja primeira sessão (de todos os tempos) caiu no período. */
  novos: number;
  sessoesPorPaciente: number | null;
  /** A receber ÷ faturado, de 0 a 1. */
  inadimplencia: number | null;
  /** Pago adiantado: sessões do período marcadas para depois de hoje. Fora dos totais acima. */
  adiantadoCentavos: number;
  sessoesAdiantadas: number;
};

/** Os indicadores de um conjunto de sessões; `filtro` escolhe quais sessões entram. */
export function indicadores(
  pacientes: readonly PacienteLista[],
  pacienteId: string | null,
  filtro: (data: string | null) => boolean,
  hoje: string = hojeLocal(),
): Indicadores {
  const ss: SessaoResumo[] = [];
  let adiantadoCentavos = 0;
  let sessoesAdiantadas = 0;
  const atendidos = new Set<string>();
  let novos = 0;
  let faltas = 0;
  const pac = { recebido: 0, aReceber: 0, nAReceber: 0 };
  for (const p of pacientes) {
    if (pacienteId && p.id !== pacienteId) continue;
    if (p.parcelas?.length) {
      const x = somaParcelas(p, filtro, hoje);
      pac.recebido += x.recebido;
      pac.aReceber += x.aReceber;
      pac.nAReceber += x.nAReceber;
      adiantadoCentavos += x.adiantado;
      sessoesAdiantadas += x.nAdiantadas;
    }
    let primeira: string | null = null;
    for (const s of p.sessoes) {
      if (!jaAconteceu(s.data, hoje)) {
        if (s.paga === true && filtro(s.data)) {
          adiantadoCentavos += s.valor_centavos ?? 0;
          sessoesAdiantadas++;
        }
        continue;
      }
      if (s.data && (!primeira || s.data < primeira)) primeira = s.data;
      if (!filtro(s.data)) continue;
      ss.push(s);
      atendidos.add(p.id);
      if (s.presenca === 'falta' || s.presenca === 'falta_justificada') faltas++;
    }
    if (primeira && filtro(primeira)) novos++;
  }
  const r = resumoFinanceiro(ss);
  const recebido = r.recebidoCentavos + pac.recebido;
  const aReceber = r.aReceberCentavos + pac.aReceber;
  const faturado = recebido + aReceber;
  return {
    atendidos: atendidos.size,
    sessoes: ss.length,
    presenca: r.presenca,
    recebidoCentavos: recebido,
    aReceberCentavos: aReceber,
    sessoesAReceber: r.sessoesAReceber,
    faturadoCentavos: faturado,
    ticketMedioCentavos: r.ticketMedioCentavos,
    faltas,
    novos,
    sessoesPorPaciente: atendidos.size ? ss.length / atendidos.size : null,
    inadimplencia: faturado ? aReceber / faturado : null,
    adiantadoCentavos,
    sessoesAdiantadas,
  };
}

/**
 * A variação para o card: em % para quantidades e dinheiro, em pontos percentuais para taxas.
 * `null` quando não dá para comparar (nada no período anterior).
 */
export function variacao(
  atual: number | null,
  anterior: number | null,
  tipo: 'quantidade' | 'taxa',
): number | null {
  if (atual === null || anterior === null) return null;
  if (tipo === 'taxa') return atual - anterior;
  if (anterior === 0) return null;
  return (atual - anterior) / anterior;
}

// ─── Série mensal e previsão ───────────────────────────────────────────────────────────────

export type Mes = {
  /** `2026-03` */
  chave: string;
  faturadoCentavos: number;
  recebidoCentavos: number;
  ticketMedioCentavos: number | null;
  presenca: number | null;
  sessoes: number;
};

/** Todos os meses, do primeiro com sessão até o mês de hoje, com os valores de cada um. */
export function historicoMensal(
  pacientes: readonly PacienteLista[],
  pacienteId: string | null,
  hoje: string,
): Mes[] {
  const porMes = new Map<string, SessaoResumo[]>();
  const parcelas = new Map<string, { recebido: number; aReceber: number }>();
  let primeiro = hoje.slice(0, 7);
  for (const p of pacientes) {
    if (pacienteId && p.id !== pacienteId) continue;
    for (const x of p.parcelas ?? []) {
      // A vencer (paga ou não) fica fora, como a sessão futura (somaParcelas).
      if (x.vencimento > hoje) continue;
      const k = x.vencimento.slice(0, 7);
      if (k < primeiro) primeiro = k;
      const m = parcelas.get(k) ?? { recebido: 0, aReceber: 0 };
      if (x.paga) m.recebido += x.valor_centavos;
      else m.aReceber += x.valor_centavos;
      parcelas.set(k, m);
    }
    for (const s of p.sessoes) {
      if (!s.data || !jaAconteceu(s.data, hoje)) continue;
      const k = s.data.slice(0, 7);
      if (k < primeiro) primeiro = k;
      const l = porMes.get(k);
      if (l) l.push(s);
      else porMes.set(k, [s]);
    }
  }
  const r: Mes[] = [];
  for (let k = primeiro; k <= hoje.slice(0, 7); k = somarMeses(`${k}-01`, 1).slice(0, 7)) {
    const ss = porMes.get(k) ?? [];
    const f = resumoFinanceiro(ss);
    const x = parcelas.get(k);
    r.push({
      chave: k,
      faturadoCentavos: f.recebidoCentavos + f.aReceberCentavos + (x ? x.recebido + x.aReceber : 0),
      recebidoCentavos: f.recebidoCentavos + (x?.recebido ?? 0),
      ticketMedioCentavos: f.ticketMedioCentavos,
      presenca: f.presenca,
      sessoes: ss.length,
    });
  }
  return r;
}

export type Cenarios = { melhor: number; medio: number; pior: number };

/** Percentil simples (interpolado) de uma lista já ordenada. */
export function percentil(ordenada: readonly number[], p: number): number {
  if (ordenada.length === 0) return Number.NaN;
  const pos = (ordenada.length - 1) * p;
  const i = Math.floor(pos);
  const a = ordenada[i] ?? 0;
  const b = ordenada[Math.min(i + 1, ordenada.length - 1)] ?? a;
  return a + (b - a) * (pos - i);
}

const media = (xs: readonly number[]) => xs.reduce((t, x) => t + x, 0) / xs.length;

export type Previsao = {
  /** Mês (`2026-11`) → cenários. Do mês de hoje (valor do mês inteiro) até 11 meses depois. */
  meses: Map<string, Cenarios>;
  /** Quantos meses de história a previsão usou. */
  base: number;
  /** O modelo levou em conta o peso de cada mês do ano. */
  sazonal: boolean;
  /** Qual versão do modelo ganhou na validação (ver app/previsao.ts). */
  modelo: TipoModelo;
  /** Erro médio da validação nos meses passados (0,08 = 8%); `null` sem validação. */
  erroValidacao: number | null;
};

/** Quantos meses a previsão cobre, contando o de hoje: sempre um ano inteiro à frente. */
export const HORIZONTE_MESES = 12;

/**
 * Previsão estatística de uma medida mensal para os próximos 12 meses (o de hoje incluído), pelo
 * modelo de Holt-Winters de app/previsao.ts: patamar, tendência amortecida e, com 2 anos de
 * história, o peso de cada mês do ano.
 * - Médio: o valor mais provável (mediana) do modelo.
 * - Pior e melhor: o intervalo de 80% (8 em cada 10 meses caem entre eles; 1 em 10 abaixo do
 *   pior, 1 em 10 acima do melhor), calibrado pelos erros que o modelo teria cometido no passado.
 * Meses sem valor (`null`) não puxam o modelo. `teto` limita taxas (presença ≤ 1).
 */
export function prever(
  serie: readonly { chave: string; valor: number | null }[],
  hoje: string,
  teto = Number.POSITIVE_INFINITY,
): Previsao | null {
  const mesHoje = hoje.slice(0, 7);
  const completos = serie.filter((m) => m.chave < mesHoje);
  // A série começa no primeiro mês com valor (antes disso o consultório não existia no app).
  const inicio = completos.findIndex((m) => m.valor !== null);
  if (inicio < 0) return null;
  const usados = completos.slice(inicio);
  const primeiro = usados[0]?.chave ?? mesHoje;
  // Meses que faltam na série (não deveria, mas a lista pode pular) entram como sem valor.
  const y: (number | null)[] = [];
  const porChave = new Map(usados.map((m) => [m.chave, m.valor]));
  for (let k = primeiro; k < mesHoje; k = somarMeses(`${k}-01`, 1).slice(0, 7))
    y.push(porChave.get(k) ?? null);
  const r = preverSerie(y, Number(primeiro.slice(5, 7)) - 1, HORIZONTE_MESES);
  if (!r) return null;

  const meses = new Map<string, Cenarios>();
  r.faixas.forEach((f, i) => {
    const k = somarMeses(`${mesHoje}-01`, i).slice(0, 7);
    meses.set(k, {
      pior: Math.min(teto, f.p10),
      medio: Math.min(teto, f.p50),
      melhor: Math.min(teto, f.p90),
    });
  });
  return {
    meses,
    base: r.ajuste.n,
    sazonal: r.ajuste.tipo === 'sazonal',
    modelo: r.ajuste.tipo,
    erroValidacao: r.ajuste.erroValidacao,
  };
}

/** A explicação da previsão, em português simples, para a legenda dos gráficos. */
export function explicarPrevisao(p: Pick<Previsao, 'base' | 'modelo' | 'erroValidacao'>): string {
  const aprende =
    p.modelo === 'sazonal'
      ? 'aprende o patamar de hoje, a tendência e o peso de cada mês do ano (férias, fim de ano)'
      : p.modelo === 'tendencia'
        ? 'aprende o patamar de hoje e a tendência (crescendo ou caindo)'
        : 'acompanha o patamar de hoje (os dados não mostram tendência firme)';
  const semSazonal =
    p.modelo === 'sazonal'
      ? ''
      : p.base < MINIMO_SAZONAL
        ? ` O peso de cada mês do ano entra com ${MINIMO_SAZONAL} meses de histórico.`
        : ' O peso de cada mês do ano ficou de fora porque não melhorou a previsão aqui.';
  const erro =
    p.erroValidacao === null
      ? ''
      : ` Testada nos meses passados, errou em média ${Math.round(p.erroValidacao * 100)}%.`;
  return (
    `Previsão estatística dos próximos 12 meses (modelo de Holt-Winters) com ${p.base} ${p.base === 1 ? 'mês' : 'meses'} de histórico: ${aprende}.${semSazonal}` +
    ` O cenário médio é o valor mais provável; 8 em cada 10 meses caem entre o pior e o melhor.${erro}`
  );
}

/**
 * O mês corrente na receita: o que já foi faturado mais a previsão para os dias que faltam.
 * Para taxas (ticket, presença), o mês corrente é só a previsão.
 */
export function mesCorrenteSomado(
  c: Cenarios,
  realizado: number,
  hoje: string,
  /** A parte do mês que ainda falta; sem ela, conta pelos dias do calendário. */
  faltaNoMes?: number,
): Cenarios {
  const total = ultimoDia(Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7)));
  const falta = faltaNoMes ?? (total - Number(hoje.slice(8, 10))) / total;
  return {
    pior: realizado + c.pior * falta,
    medio: realizado + c.medio * falta,
    melhor: realizado + c.melhor * falta,
  };
}

// ─── Risco de abandono (churn) ─────────────────────────────────────────────────────────────

export type NivelRisco = 'saiu' | 'alto' | 'medio' | 'baixo';

export type Risco = {
  id: string;
  nome: string;
  codigo: string;
  nivel: NivelRisco;
  pontos: number;
  /** Os motivos, em português, para a psicóloga entender o porquê. */
  sinais: string[];
  diasSemVir: number;
  /** Intervalo habitual entre as vindas, em dias. */
  ritmo: number;
  /** Média faturada por mês nos últimos 3 meses (o que pode deixar de entrar). */
  mensalCentavos: number;
};

/** Regra combinada com o Bruno em 2026-10-23: sai quem passa 60 dias sem vir, ou 3× o ritmo dele, o que vier antes. */
export const DIAS_SAIU = 60;
export const VEZES_RITMO_SAIU = 3;

/** O intervalo habitual: a mediana dos intervalos entre as últimas 8 vindas, entre 7 e 60 dias. */
export function ritmoDoPaciente(datasVindas: readonly string[]): number | null {
  const ds = [...datasVindas].sort().slice(-9);
  if (ds.length < 3) return null;
  const intervalos = ds
    .slice(1)
    .map((d, i) => diasEntre(ds[i] ?? d, d))
    .filter((x) => x > 0)
    .sort((a, b) => a - b);
  if (intervalos.length < 2) return null;
  return Math.min(60, Math.max(7, Math.round(percentil(intervalos, 0.5))));
}

const reais = (c: number) =>
  (c / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  });

/** O risco de cada paciente ativo com pelo menos 3 vindas. Quem não tem sinal nenhum fica de fora. */
export function riscoDeAbandono(pacientes: readonly PacienteLista[], hoje: string): Risco[] {
  const r: Risco[] = [];
  for (const p of pacientes) {
    if (p.status !== 'ativo') continue;
    const passadas = p.sessoes
      .filter((s): s is SessaoResumo & { data: string } => !!s.data && s.data <= hoje)
      .sort((a, b) => a.data.localeCompare(b.data));
    const vindas = passadas.filter(veio).map((s) => s.data);
    const ritmo = ritmoDoPaciente(vindas);
    const ultima = vindas.at(-1);
    if (ritmo === null || !ultima) continue;
    const diasSemVir = diasEntre(ultima, hoje);
    const sinais: string[] = [];
    let pontos = 0;
    const limite = Math.min(DIAS_SAIU, VEZES_RITMO_SAIU * ritmo);
    const costuma = ritmo <= 8 ? 'costuma vir toda semana' : `costuma vir a cada ${ritmo} dias`;

    if (diasSemVir > limite) {
      sinais.push(`${diasSemVir} dias sem vir (${costuma})`);
      pontos += 6;
    } else if (diasSemVir > 2 * ritmo) {
      sinais.push(`${diasSemVir} dias sem vir (${costuma})`);
      pontos += 3;
    } else if (diasSemVir > 1.5 * ritmo) {
      sinais.push(`${diasSemVir} dias sem vir (${costuma})`);
      pontos += 2;
    }

    const recentes = vindas.filter((d) => diasEntre(d, hoje) <= 60).length;
    const antes = vindas.filter((d) => {
      const x = diasEntre(d, hoje);
      return x > 60 && x <= 120;
    }).length;
    if (antes >= 3 && recentes <= antes * 0.5) {
      sinais.push(
        `frequência caiu ${Math.round((1 - recentes / antes) * 100)}% nos últimos 60 dias`,
      );
      pontos += 2;
    }

    const ultimas = passadas.slice(-6);
    const faltou = (s: SessaoResumo) =>
      s.presenca === 'falta' || s.presenca === 'falta_justificada';
    const nFaltas = ultimas.filter(faltou).length;
    if (ultimas.length >= 2 && ultimas.slice(-2).every(faltou)) {
      sinais.push('2 faltas seguidas');
      pontos += 2;
    } else if (nFaltas >= 3) {
      sinais.push(`${nFaltas} faltas nas últimas ${ultimas.length} sessões`);
      pontos += 2;
    }

    const abertas = passadas.filter((s) => situacaoFinanceira(s) === 'a_receber');
    const devendo = abertas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
    const maisAntiga = abertas[0]?.data;
    if (abertas.length >= 3 || (maisAntiga && diasEntre(maisAntiga, hoje) > 45)) {
      sinais.push(`${reais(devendo)} em aberto`);
      pontos += 1;
    }

    if (!pontos) continue;
    const tresMeses = resumoFinanceiro(passadas.filter((s) => s.data > somarMeses(hoje, -3)));
    const mensal = (tresMeses.recebidoCentavos + tresMeses.aReceberCentavos) / 3;
    r.push({
      id: p.id,
      nome: p.nome,
      codigo: p.codigo,
      nivel: diasSemVir > limite ? 'saiu' : pontos >= 5 ? 'alto' : pontos >= 3 ? 'medio' : 'baixo',
      pontos,
      sinais,
      diasSemVir,
      ritmo,
      mensalCentavos: Math.round(mensal),
    });
  }
  const ordem: Record<NivelRisco, number> = { saiu: 3, alto: 0, medio: 1, baixo: 2 };
  return r.sort(
    (a, b) =>
      ordem[a.nivel] - ordem[b.nivel] ||
      b.pontos - a.pontos ||
      a.nome.localeCompare(b.nome, 'pt-BR'),
  );
}

/**
 * A data em que o paciente "saiu", ou `null` se continua: inativo/alta, ou ativo que passou do
 * limite sem vir. A saída conta no mês da última vinda (quando ele parou de vir).
 */
export function dataDeSaida(p: PacienteLista, hoje: string): string | null {
  const vindas = p.sessoes
    .filter((s) => !!s.data && s.data <= hoje && veio(s))
    .map((s) => s.data as string)
    .sort();
  const ultima = vindas.at(-1);
  if (!ultima) return null;
  if (p.status !== 'ativo') return ultima;
  const ritmo = ritmoDoPaciente(vindas) ?? 30;
  return diasEntre(ultima, hoje) > Math.min(DIAS_SAIU, VEZES_RITMO_SAIU * ritmo) ? ultima : null;
}

export type FluxoMes = { chave: string; novos: number; saidas: number; ativosNoInicio: number };

/** Entradas (primeira vinda) e saídas por mês, e quantos estavam em terapia no começo de cada mês. */
export function fluxoMensal(
  pacientes: readonly PacienteLista[],
  meses: readonly string[],
  hoje: string,
): FluxoMes[] {
  const vidas = pacientes
    .map((p) => {
      const ds = p.sessoes
        .filter((s) => !!s.data && s.data <= hoje && veio(s))
        .map((s) => s.data as string)
        .sort();
      return { inicio: ds[0], saida: dataDeSaida(p, hoje) };
    })
    .filter((v): v is { inicio: string; saida: string | null } => !!v.inicio);
  return meses.map((chave) => {
    const de = `${chave}-01`;
    let novos = 0;
    let saidas = 0;
    let ativos = 0;
    for (const v of vidas) {
      if (v.inicio.slice(0, 7) === chave) novos++;
      if (v.saida?.slice(0, 7) === chave) saidas++;
      if (v.inicio < de && (!v.saida || v.saida >= de)) ativos++;
    }
    return { chave, novos, saidas, ativosNoInicio: ativos };
  });
}

/**
 * Quantos saem por mês (0 a 1): as saídas sobre quem esteve em terapia em cada mês, os do começo
 * do mês e os que entraram nele (quem entra e sai no mesmo mês também conta; sem os novos na base,
 * a taxa passava de 100%). `null` sem ninguém.
 */
export function taxaDeSaida(fluxo: readonly FluxoMes[]): number | null {
  const base = fluxo.reduce((t, f) => t + f.ativosNoInicio + f.novos, 0);
  return base ? fluxo.reduce((t, f) => t + f.saidas, 0) / base : null;
}

/** Tempo médio em terapia (meses) de quem já saiu: da primeira à última vinda. */
export function tempoMedioEmTerapia(
  pacientes: readonly PacienteLista[],
  hoje: string,
): number | null {
  const duracoes: number[] = [];
  for (const p of pacientes) {
    const saida = dataDeSaida(p, hoje);
    if (!saida) continue;
    const ds = p.sessoes
      .filter((s) => !!s.data && s.data <= hoje && veio(s))
      .map((s) => s.data as string)
      .sort();
    if (ds[0]) duracoes.push(diasEntre(ds[0], saida) / 30.44);
  }
  return duracoes.length ? media(duracoes) : null;
}

// ─── Aniversários ──────────────────────────────────────────────────────────────────────────

export type Aniversario = {
  id: string;
  nome: string;
  data: string;
  idade: number;
  emDias: number;
  /** Paciente inativo (04/11): aparece na lista, marcado, para ela lembrar de quem parou de vir. */
  inativo: boolean;
};

/**
 * Pacientes que fazem aniversário nos próximos `dias` dias (hoje incluído): ativos e, desde 04/11
 * (pedido do Bruno), inativos também, marcados. Os de alta ficam de fora.
 */
export function aniversariosProximos(
  pacientes: readonly PacienteLista[],
  hoje: string,
  dias = 15,
): Aniversario[] {
  const r: Aniversario[] = [];
  const ano = Number(hoje.slice(0, 4));
  for (const p of pacientes) {
    if ((p.status !== 'ativo' && p.status !== 'inativo') || !p.nascimento) continue;
    const mmdd = p.nascimento.slice(5, 10);
    // 29/02 em ano comum: comemora em 28/02.
    const noAno = (a: number) =>
      mmdd === '02-29' && ultimoDia(a, 2) === 28 ? `${a}-02-28` : `${a}-${mmdd}`;
    let data = noAno(ano);
    if (data < hoje) data = noAno(ano + 1);
    const emDias = diasEntre(hoje, data);
    if (emDias > dias) continue;
    r.push({
      id: p.id,
      nome: p.nome,
      data,
      idade: Number(data.slice(0, 4)) - Number(p.nascimento.slice(0, 4)),
      emDias,
      inativo: p.status === 'inativo',
    });
  }
  return r.sort((a, b) => a.emDias - b.emDias || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ─── Perfil e agenda ───────────────────────────────────────────────────────────────────────

export const FAIXAS = ['até 17', '18–25', '26–35', '36–45', '46–60', '60+'] as const;

/** Idade (hoje) dos pacientes atendidos no período, por faixa. Sem nascimento confirmado fica de fora. */
export function faixasEtarias(
  pacientes: readonly PacienteLista[],
  ids: ReadonlySet<string>,
  hoje: string,
): { faixa: (typeof FAIXAS)[number]; pacientes: number }[] {
  const conta = new Map<string, number>(FAIXAS.map((f) => [f, 0]));
  for (const p of pacientes) {
    if (!ids.has(p.id) || !p.nascimento) continue;
    let idade = Number(hoje.slice(0, 4)) - Number(p.nascimento.slice(0, 4));
    if (hoje.slice(5, 10) < p.nascimento.slice(5, 10)) idade--;
    const f =
      idade < 18
        ? 'até 17'
        : idade <= 25
          ? '18–25'
          : idade <= 35
            ? '26–35'
            : idade <= 45
              ? '36–45'
              : idade <= 60
                ? '46–60'
                : '60+';
    conta.set(f, (conta.get(f) ?? 0) + 1);
  }
  return FAIXAS.map((faixa) => ({ faixa, pacientes: conta.get(faixa) ?? 0 }));
}

export const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;

export type CelulaHorario = { dia: number; hora: number; sessoes: number; faltas: number };

/** Sessões por dia da semana e hora de início (só as que têm hora). */
export function mapaDeHorarios(sessoes: readonly SessaoResumo[]): CelulaHorario[] {
  const m = new Map<string, CelulaHorario>();
  for (const s of sessoes) {
    if (!s.data || !s.hora_inicio) continue;
    const hora = Number(s.hora_inicio.slice(0, 2));
    if (!Number.isFinite(hora)) continue;
    const d = new Date(dia(s.data)).getUTCDay();
    const k = `${d}-${hora}`;
    const c = m.get(k) ?? { dia: d, hora, sessoes: 0, faltas: 0 };
    c.sessoes++;
    if (s.presenca === 'falta' || s.presenca === 'falta_justificada') c.faltas++;
    m.set(k, c);
  }
  return [...m.values()];
}

/** Quanto do faturado vem dos `n` pacientes que mais faturaram no período (0 a 1). */
export function concentracao(
  pacientes: readonly PacienteLista[],
  filtro: (data: string | null) => boolean,
  n = 10,
  hoje: string = hojeLocal(),
): { parte: number | null; maiores: { id: string; nome: string; centavos: number }[] } {
  const porPaciente: { id: string; nome: string; centavos: number }[] = [];
  let total = 0;
  for (const p of pacientes) {
    const f = resumoFinanceiro(ateHoje(p.sessoes, hoje).filter((s) => filtro(s.data)));
    const x = p.parcelas?.length ? somaParcelas(p, filtro, hoje) : null;
    const c = f.recebidoCentavos + f.aReceberCentavos + (x ? x.recebido + x.aReceber : 0);
    if (!c) continue;
    total += c;
    porPaciente.push({ id: p.id, nome: p.nome, centavos: c });
  }
  porPaciente.sort((a, b) => b.centavos - a.centavos);
  const maiores = porPaciente.slice(0, n);
  return { parte: total ? maiores.reduce((t, x) => t + x.centavos, 0) / total : null, maiores };
}

/** Quantos pacientes saíram (pela regra de `dataDeSaida`) num período. */
export function saidasNoPeriodo(
  pacientes: readonly PacienteLista[],
  pacienteId: string | null,
  filtro: (data: string | null) => boolean,
  hoje: string,
): number {
  let n = 0;
  for (const p of pacientes) {
    if (pacienteId && p.id !== pacienteId) continue;
    if (filtro(dataDeSaida(p, hoje))) n++;
  }
  return n;
}

// ─── Financeiro: há quanto tempo cada valor está em aberto ─────────────────────────────────

export const IDADES_DIVIDA = [
  { ate: 30, nome: 'até 30 dias' },
  { ate: 60, nome: '31 a 60 dias' },
  { ate: 90, nome: '61 a 90 dias' },
  { ate: 180, nome: '91 a 180 dias' },
  { ate: Number.POSITIVE_INFINITY, nome: 'mais de 180 dias' },
] as const;

export type FaixaDivida = { nome: string; centavos: number; sessoes: number };
export type Devedor = {
  id: string;
  nome: string;
  codigo: string;
  centavos: number;
  sessoes: number;
  /** A sessão em aberto mais antiga com data (vazio se todas estão sem data). */
  desde: string;
};

/**
 * O que está a receber (de todos os anos), separado pela idade de cada sessão em aberto, e quem
 * deve, do maior valor para o menor. Dívida antiga é a que mais corre risco de não entrar.
 */
export function dividas(
  pacientes: readonly PacienteLista[],
  hoje: string,
): { faixas: FaixaDivida[]; devedores: Devedor[] } {
  const faixas: FaixaDivida[] = [
    ...IDADES_DIVIDA.map((f) => ({ nome: f.nome, centavos: 0, sessoes: 0 })),
    // Sessão sem data (do app antigo) também é dívida: o Painel e a ficha já a contam.
    { nome: 'sem data', centavos: 0, sessoes: 0 },
  ];
  const devedores: Devedor[] = [];
  for (const p of pacientes) {
    let centavos = 0;
    let sessoes = 0;
    let desde = '';
    for (const s of p.sessoes) {
      if (!jaAconteceu(s.data, hoje) || situacaoFinanceira(s) !== 'a_receber') continue;
      const v = s.valor_centavos ?? 0;
      const i = s.data
        ? IDADES_DIVIDA.findIndex((f) => Math.max(0, diasEntre(s.data as string, hoje)) <= f.ate)
        : IDADES_DIVIDA.length;
      const f = faixas[i];
      if (f) {
        f.centavos += v;
        f.sessoes++;
      }
      centavos += v;
      sessoes++;
      if (s.data && (!desde || s.data < desde)) desde = s.data;
    }
    // Parcelas de pacote vencidas e não pagas também são dívida (contam como uma "sessão" cada).
    for (const x of p.parcelas ?? []) {
      if (x.paga || x.vencimento > hoje) continue;
      const dias = Math.max(0, diasEntre(x.vencimento, hoje));
      const f = faixas[IDADES_DIVIDA.findIndex((i) => dias <= i.ate)];
      if (f) {
        f.centavos += x.valor_centavos;
        f.sessoes++;
      }
      centavos += x.valor_centavos;
      sessoes++;
      if (!desde || x.vencimento < desde) desde = x.vencimento;
    }
    if (sessoes)
      devedores.push({ id: p.id, nome: p.nome, codigo: p.codigo, centavos, sessoes, desde });
  }
  devedores.sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { faixas, devedores };
}

// ─── Financeiro: gráficos novos (pedido do Bruno, 30/10) ───────────────────────────────────

const faturada = (s: SessaoResumo) => {
  const sit = situacaoFinanceira(s);
  return sit === 'recebido' || sit === 'a_receber';
};

/** Faturado acumulado mês a mês (12 posições, de janeiro a dezembro) de um ano. */
export function acumuladoNoAno(meses: readonly Mes[], ano: string): number[] {
  const porMes = new Map(meses.map((m) => [m.chave, m.faturadoCentavos]));
  let total = 0;
  return Array.from({ length: 12 }, (_, i) => {
    total += porMes.get(`${ano}-${doisDigitos(i + 1)}`) ?? 0;
    return total;
  });
}

export type FaltasMes = {
  /** Faltas cobradas (pagas ou a receber): dinheiro que entrou ou vai entrar. */
  cobradasCentavos: number;
  /** Faltas não cobradas (justificadas): o valor da sessão que deixou de entrar. */
  naoCobradasCentavos: number;
  faltas: number;
};

/** As faltas de cada mês de um ano (12 posições), cobradas e não cobradas, em dinheiro. */
export function faltasPorMes(
  pacientes: readonly PacienteLista[],
  ano: string,
  hoje: string = hojeLocal(),
): FaltasMes[] {
  const r: FaltasMes[] = Array.from({ length: 12 }, () => ({
    cobradasCentavos: 0,
    naoCobradasCentavos: 0,
    faltas: 0,
  }));
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data?.startsWith(ano) || !jaAconteceu(s.data, hoje)) continue;
      if (s.presenca !== 'falta' && s.presenca !== 'falta_justificada') continue;
      if (s.pacote_id) continue;
      const m = r[Number(s.data.slice(5, 7)) - 1];
      if (!m) continue;
      m.faltas++;
      if (faturada(s)) m.cobradasCentavos += s.valor_centavos ?? 0;
      else m.naoCobradasCentavos += s.valor_centavos ?? 0;
    }
  return r;
}

/** Faturado e sessões faturadas por dia da semana (0 = domingo), para ver quais dias rendem mais. */
export function faturadoPorDiaDaSemana(
  pacientes: readonly PacienteLista[],
  filtro: (data: string | null) => boolean,
  hoje: string = hojeLocal(),
): { dia: number; centavos: number; sessoes: number }[] {
  const r = DIAS_SEMANA.map((_, d) => ({ dia: d, centavos: 0, sessoes: 0 }));
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data || !jaAconteceu(s.data, hoje) || !filtro(s.data) || !faturada(s)) continue;
      const c = r[new Date(dia(s.data)).getUTCDay()];
      if (!c) continue;
      c.centavos += s.valor_centavos ?? 0;
      c.sessoes++;
    }
  return r;
}

/**
 * Faturado por tipo de paciente (Particular, Convênio, Plataforma...): o tipo escolhido na sessão
 * ou, sem escolha, o do paciente; sem nenhum, Particular. Do maior para o menor.
 */
export function faturadoPorTipo(
  pacientes: readonly PacienteLista[],
  filtro: (data: string | null) => boolean,
  hoje: string = hojeLocal(),
): { tipo: string; centavos: number; sessoes: number }[] {
  const m = new Map<string, { tipo: string; centavos: number; sessoes: number }>();
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!jaAconteceu(s.data, hoje) || !filtro(s.data) || !faturada(s)) continue;
      const tipo = s.tipo || p.tipo || 'particular';
      const c = m.get(tipo) ?? { tipo, centavos: 0, sessoes: 0 };
      c.centavos += s.valor_centavos ?? 0;
      c.sessoes++;
      m.set(tipo, c);
    }
  return [...m.values()].sort((a, b) => b.centavos - a.centavos);
}

/** Quem ficou devendo sessões de um mês (`2026-10`), com as sessões em aberto dele. */
export type DevedorDoMes = {
  paciente: PacienteLista;
  /** As sessões do mês ainda a receber, por data. */
  sessoes: SessaoResumo[];
  centavos: number;
};

/**
 * Os devedores de um mês (pedido do Bruno, 02/11): só as sessões daquele mês que estão a receber,
 * do maior valor para o menor. Pacientes de alta entram (a dívida continua), ao contrário das
 * campanhas.
 */
export function devedoresDoMes(
  pacientes: readonly PacienteLista[],
  mes: string,
  hoje: string = hojeLocal(),
): DevedorDoMes[] {
  const r: DevedorDoMes[] = [];
  for (const p of pacientes) {
    const sessoes = p.sessoes
      .filter(
        (s) =>
          !!s.data?.startsWith(mes) &&
          jaAconteceu(s.data, hoje) &&
          situacaoFinanceira(s) === 'a_receber',
      )
      .sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''));
    if (sessoes.length)
      r.push({
        paciente: p,
        sessoes,
        centavos: sessoes.reduce((t, s) => t + (s.valor_centavos ?? 0), 0),
      });
  }
  return r.sort(
    (a, b) => b.centavos - a.centavos || a.paciente.nome.localeCompare(b.paciente.nome, 'pt-BR'),
  );
}
