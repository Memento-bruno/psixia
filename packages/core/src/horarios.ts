// Horário de atendimento com vários períodos por dia (agenda pública, ADR 0028, pedido do Bruno em
// 15/11). Troca o expediente antigo (um período só: dias, das, até) por:
// - quantos períodos ela quiser em cada dia da semana, inclusive passando da meia-noite (20h às 2h);
// - pausas dentro de um período (o intervalo entre dois períodos já é uma pausa);
// - exceções por data: folga, férias e feriado (não atende) ou um dia com horário diferente;
// - as regras dos horários oferecidos: duração, intervalo, antecedência mínima, até quantos dias à
//   frente, pedidos novos por semana e se atende nos feriados nacionais.
// Tudo em horário de parede do consultório (`HH:MM`, datas `AAAA-MM-DD`), sem fuso: quem converte
// para um instante é a máscara da agenda pública. Puro, para testar.

/** `HH:MM`, de 00:00 a 23:59. */
export type Faixa = { de: string; ate: string };
/** Um período de atendimento. `ate` igual ou antes de `de` = termina no dia seguinte. */
export type Periodo = Faixa & { pausas?: Faixa[] };

export type TipoExcecao = 'folga' | 'ferias' | 'feriado' | 'especial';
export type Excecao = {
  id: string;
  tipo: TipoExcecao;
  /** Primeira e última data (inclusive). */
  de: string;
  ate: string;
  nome?: string;
  /** Só em `especial`: os períodos daquelas datas (vazio = não atende). */
  periodos?: Periodo[];
};

export type RegrasReserva = {
  /** Duração do horário oferecido, em minutos. */
  duracaoMin: number;
  /** Intervalo entre um horário e o seguinte, em minutos. */
  intervaloMin: number;
  /** Antecedência mínima para pedir, em horas. */
  antecedenciaHoras: number;
  /** Até quantos dias à frente a agenda pública mostra. */
  diasAFrente: number;
  /** Quantos pedidos novos ela aceita por semana na agenda pública. */
  pedidosPorSemana: number;
  /** Feriado nacional conta como folga. */
  folgaFeriadosNacionais: boolean;
};

export type HorarioAtendimento = {
  /** 7 listas, de domingo (0) a sábado (6). */
  semana: Periodo[][];
  excecoes: Excecao[];
  regras: RegrasReserva;
};

/** O formato antigo (um período só). */
export type ExpedienteAntigo = { dias: number[]; de: string; ate: string };

export const REGRAS_RESERVA_PADRAO: RegrasReserva = {
  duracaoMin: 50,
  intervaloMin: 10,
  antecedenciaHoras: 12,
  diasAFrente: 30,
  pedidosPorSemana: 10,
  folgaFeriadosNacionais: true,
};

export const LIMITES_REGRAS: Record<
  Exclude<keyof RegrasReserva, 'folgaFeriadosNacionais'>,
  [number, number]
> = {
  duracaoMin: [10, 240],
  intervaloMin: [0, 120],
  antecedenciaHoras: [0, 720],
  diasAFrente: [1, 60],
  pedidosPorSemana: [1, 200],
};

/** Até quantos períodos por dia e exceções guardadas. */
export const MAX_PERIODOS_DIA = 8;
export const MAX_PAUSAS = 4;
export const MAX_EXCECOES = 200;

export const DIAS_SEMANA_NOMES = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
] as const;

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const DIA = 24 * 60;

export const horaValida = (h: unknown): h is string => typeof h === 'string' && HORA.test(h);
const dataValida = (d: unknown): d is string =>
  typeof d === 'string' && DATA.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`));

/** `08:30` → 510. */
export const paraMinutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
/** 510 → `08:30`; 1560 → `02:00` (passa da meia-noite). */
export function paraHora(min: number): string {
  const m = ((min % DIA) + DIA) % DIA;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Começo e fim do período em minutos a partir da 0h do dia em que começa (fim pode passar de 1440). */
export function limitesDoPeriodo(p: Faixa): { ini: number; fim: number } {
  const ini = paraMinutos(p.de);
  let fim = paraMinutos(p.ate);
  if (fim <= ini) fim += DIA;
  return { ini, fim };
}

export const passaDaMeiaNoite = (p: Faixa) => paraMinutos(p.ate) <= paraMinutos(p.de);

/** Pausa em minutos a partir da 0h do dia em que o período começa. */
function limitesDaPausa(periodo: { ini: number }, pausa: Faixa): { ini: number; fim: number } {
  let ini = paraMinutos(pausa.de);
  if (ini < periodo.ini) ini += DIA;
  let fim = paraMinutos(pausa.ate) + (ini >= DIA ? DIA : 0);
  if (fim <= ini) fim += DIA;
  return { ini, fim };
}

export type Intervalo = { ini: number; fim: number };

/** O período sem as pausas, em pedaços (minutos a partir da 0h do dia em que começa). */
export function trabalhoDoPeriodo(p: Periodo): Intervalo[] {
  const lim = limitesDoPeriodo(p);
  const pausas = (p.pausas ?? []).map((x) => limitesDaPausa(lim, x)).sort((a, b) => a.ini - b.ini);
  const r: Intervalo[] = [];
  let ini = lim.ini;
  for (const x of pausas) {
    if (x.ini > ini) r.push({ ini, fim: Math.min(x.ini, lim.fim) });
    ini = Math.max(ini, x.fim);
  }
  if (ini < lim.fim) r.push({ ini, fim: lim.fim });
  return r.filter((x) => x.fim > x.ini);
}

// ---------------------------------------------------------------------------------------------
// Conferência

function conferirPeriodos(ps: readonly Periodo[], onde: string, erros: Record<string, string>) {
  if (ps.length > MAX_PERIODOS_DIA) {
    erros[onde] = `No máximo ${MAX_PERIODOS_DIA} períodos por dia.`;
    return;
  }
  const lims: Intervalo[] = [];
  for (const p of ps) {
    if (!horaValida(p.de) || !horaValida(p.ate)) {
      erros[onde] = 'Horário inválido.';
      return;
    }
    if (p.de === p.ate) {
      erros[onde] = `O período das ${p.de} começa e termina na mesma hora.`;
      return;
    }
    const lim = limitesDoPeriodo(p);
    if ((p.pausas ?? []).length > MAX_PAUSAS) {
      erros[onde] = `No máximo ${MAX_PAUSAS} pausas por período.`;
      return;
    }
    for (const x of p.pausas ?? []) {
      if (!horaValida(x.de) || !horaValida(x.ate) || x.de === x.ate) {
        erros[onde] = 'Pausa com horário inválido.';
        return;
      }
      const lp = limitesDaPausa(lim, x);
      if (lp.ini <= lim.ini || lp.fim >= lim.fim || lp.fim <= lp.ini) {
        erros[onde] =
          `A pausa das ${x.de} às ${x.ate} precisa ficar dentro do período ${p.de}–${p.ate}.`;
        return;
      }
    }
    lims.push(lim);
  }
  lims.sort((a, b) => a.ini - b.ini);
  for (let i = 1; i < lims.length; i++) {
    const a = lims[i - 1] as Intervalo;
    const b = lims[i] as Intervalo;
    if (b.ini < a.fim) {
      erros[onde] =
        `Os períodos ${paraHora(a.ini)}–${paraHora(a.fim)} e ${paraHora(b.ini)}–${paraHora(b.fim)} se sobrepõem.`;
      return;
    }
  }
}

/** Erros por campo (`semana.1`, `excecoes`, `regras.duracaoMin`); vazio = tudo certo. */
export function conferirHorario(h: HorarioAtendimento): Record<string, string> {
  const erros: Record<string, string> = {};
  if (!Array.isArray(h.semana) || h.semana.length !== 7) {
    erros.semana = 'Horário inválido.';
    return erros;
  }
  h.semana.forEach((ps, d) => {
    conferirPeriodos(ps, `semana.${d}`, erros);
  });
  // O que passa da meia-noite não pode bater no primeiro período do dia seguinte.
  h.semana.forEach((ps, d) => {
    if (erros[`semana.${d}`]) return;
    const seguinte = h.semana[(d + 1) % 7] ?? [];
    for (const p of ps) {
      if (!passaDaMeiaNoite(p)) continue;
      const sobra = paraMinutos(p.ate);
      const bate = seguinte.find((q) => horaValida(q.de) && paraMinutos(q.de) < sobra);
      if (bate)
        erros[`semana.${d}`] =
          `O período ${p.de}–${p.ate} termina na ${DIAS_SEMANA_NOMES[(d + 1) % 7]} depois do começo do período ${bate.de}–${bate.ate}.`;
    }
  });
  if (h.excecoes.length > MAX_EXCECOES) erros.excecoes = `No máximo ${MAX_EXCECOES} datas.`;
  for (const e of h.excecoes) {
    if (!dataValida(e.de) || !dataValida(e.ate)) erros.excecoes = 'Data inválida.';
    else if (e.ate < e.de) erros.excecoes = 'A data final é antes da inicial.';
    else if (e.tipo === 'especial') conferirPeriodos(e.periodos ?? [], 'excecoes', erros);
    if (erros.excecoes) break;
  }
  for (const [k, [min, max]] of Object.entries(LIMITES_REGRAS)) {
    const v = h.regras[k as keyof typeof LIMITES_REGRAS];
    if (!Number.isInteger(v) || v < min || v > max)
      erros[`regras.${k}`] = `Use um número entre ${min} e ${max}.`;
  }
  return erros;
}

// ---------------------------------------------------------------------------------------------
// Leitura (o que veio do banco ou de outro aparelho) e migração do formato antigo

function lerFaixa(x: unknown): Faixa | null {
  const f = x as Partial<Faixa> | null;
  return f && horaValida(f.de) && horaValida(f.ate) && f.de !== f.ate
    ? { de: f.de, ate: f.ate }
    : null;
}

function lerPeriodo(x: unknown): Periodo | null {
  const f = lerFaixa(x);
  if (!f) return null;
  const pausas = Array.isArray((x as Periodo).pausas)
    ? ((x as Periodo).pausas as unknown[]).map(lerFaixa).filter((p): p is Faixa => !!p)
    : [];
  return pausas.length ? { ...f, pausas: pausas.slice(0, MAX_PAUSAS) } : f;
}

const lerPeriodos = (x: unknown): Periodo[] =>
  Array.isArray(x)
    ? x
        .map(lerPeriodo)
        .filter((p): p is Periodo => !!p)
        .sort((a, b) => a.de.localeCompare(b.de))
        .slice(0, MAX_PERIODOS_DIA)
    : [];

const TIPOS: readonly TipoExcecao[] = ['folga', 'ferias', 'feriado', 'especial'];

function lerExcecao(x: unknown): Excecao | null {
  const e = x as Partial<Excecao> | null;
  if (!e || typeof e.id !== 'string' || !TIPOS.includes(e.tipo as TipoExcecao)) return null;
  if (!dataValida(e.de) || !dataValida(e.ate) || e.ate < e.de) return null;
  const r: Excecao = { id: e.id, tipo: e.tipo as TipoExcecao, de: e.de, ate: e.ate };
  if (typeof e.nome === 'string' && e.nome.trim()) r.nome = e.nome.trim().slice(0, 80);
  if (r.tipo === 'especial') r.periodos = lerPeriodos(e.periodos);
  return r;
}

function lerRegras(x: unknown): RegrasReserva {
  const r = (x ?? {}) as Partial<RegrasReserva>;
  const out = { ...REGRAS_RESERVA_PADRAO };
  for (const [k, [min, max]] of Object.entries(LIMITES_REGRAS)) {
    const v = r[k as keyof typeof LIMITES_REGRAS];
    if (Number.isInteger(v) && (v as number) >= min && (v as number) <= max)
      out[k as keyof typeof LIMITES_REGRAS] = v as number;
  }
  if (typeof r.folgaFeriadosNacionais === 'boolean')
    out.folgaFeriadosNacionais = r.folgaFeriadosNacionais;
  return out;
}

/** O horário guardado, limpo; sem nenhum período na semana nem exceção, `null`. */
export function lerHorario(x: unknown): HorarioAtendimento | null {
  const h = x as Partial<HorarioAtendimento> | null;
  if (!h || !Array.isArray(h.semana)) return null;
  const semana = Array.from({ length: 7 }, (_, d) => lerPeriodos(h.semana?.[d]));
  const excecoes = Array.isArray(h.excecoes)
    ? h.excecoes
        .map(lerExcecao)
        .filter((e): e is Excecao => !!e)
        .slice(0, MAX_EXCECOES)
    : [];
  if (!semana.some((ps) => ps.length)) return null;
  return { semana, excecoes, regras: lerRegras(h.regras) };
}

/** O expediente antigo vira o horário novo, sem perder nada (e com as regras padrão). */
export function deExpedienteAntigo(x: unknown): HorarioAtendimento | null {
  const e = x as Partial<ExpedienteAntigo> | null;
  if (!e || !Array.isArray(e.dias) || !horaValida(e.de) || !horaValida(e.ate) || e.de === e.ate)
    return null;
  const dias = new Set(e.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (!dias.size) return null;
  const faixa = { de: e.de, ate: e.ate };
  return {
    semana: Array.from({ length: 7 }, (_, d) => (dias.has(d) ? [{ ...faixa }] : [])),
    excecoes: [],
    regras: { ...REGRAS_RESERVA_PADRAO },
  };
}

// ---------------------------------------------------------------------------------------------
// Datas

/** Dia da semana (0 = domingo) de `AAAA-MM-DD`, sem fuso. */
export const diaDaSemanaIso = (data: string) => new Date(`${data}T12:00:00Z`).getUTCDay();

/** `2026-11-30` + 1 → `2026-12-01`, sem fuso. */
export function somarDiasIso(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** A exceção que vale nesta data: folga, férias e feriado ganham do dia com horário diferente. */
export function excecaoDoDia(h: HorarioAtendimento, data: string): Excecao | null {
  const daData = h.excecoes.filter((e) => e.de <= data && data <= e.ate);
  return daData.find((e) => e.tipo !== 'especial') ?? daData[0] ?? null;
}

/**
 * Os períodos que **começam** nesta data, já com as exceções: folga, férias, feriado (e feriado
 * nacional, se ela não atende neles) não têm período; o dia com horário diferente usa os dele.
 */
export function periodosDaData(
  h: HorarioAtendimento,
  data: string,
  ehFeriadoNacional: (data: string) => boolean = () => false,
): Periodo[] {
  const e = excecaoDoDia(h, data);
  if (e && e.tipo !== 'especial') return [];
  if (e) return e.periodos ?? [];
  if (h.regras.folgaFeriadosNacionais && ehFeriadoNacional(data)) return [];
  return h.semana[diaDaSemanaIso(data)] ?? [];
}

/**
 * Os horários oferecidos que **começam** nesta data, em minutos desde a 0h dela: a grade começa no
 * início de cada período e anda de (duração + intervalo); o horário inteiro tem de caber no período
 * sem bater numa pausa. O período de ontem que passou da meia-noite continua a grade de ontem.
 */
export function horariosOferecidos(
  h: HorarioAtendimento,
  data: string,
  ehFeriadoNacional?: (data: string) => boolean,
): number[] {
  const { duracaoMin, intervaloMin } = h.regras;
  const passo = duracaoMin + intervaloMin;
  const r: number[] = [];
  const de = (ps: readonly Periodo[], desloca: number) => {
    for (const p of ps) {
      const lim = limitesDoPeriodo(p);
      const pedacos = trabalhoDoPeriodo(p);
      for (let ini = lim.ini; ini + duracaoMin <= lim.fim; ini += passo) {
        const fim = ini + duracaoMin;
        if (!pedacos.some((x) => x.ini <= ini && fim <= x.fim)) continue;
        const naData = ini - desloca;
        if (naData >= 0 && naData < DIA) r.push(naData);
      }
    }
  };
  de(periodosDaData(h, somarDiasIso(data, -1), ehFeriadoNacional), DIA);
  de(periodosDaData(h, data, ehFeriadoNacional), 0);
  return [...new Set(r)].sort((a, b) => a - b);
}

/** Os pedaços em que ela atende nesta data (0 a 1440), somando a sobra de ontem. */
export function atendimentoDaData(
  h: HorarioAtendimento,
  data: string,
  ehFeriadoNacional?: (data: string) => boolean,
): Intervalo[] {
  const r: Intervalo[] = [];
  for (const x of periodosDaData(h, somarDiasIso(data, -1), ehFeriadoNacional).flatMap(
    trabalhoDoPeriodo,
  ))
    if (x.fim > DIA) r.push({ ini: Math.max(0, x.ini - DIA), fim: x.fim - DIA });
  for (const x of periodosDaData(h, data, ehFeriadoNacional).flatMap(trabalhoDoPeriodo))
    r.push({ ini: x.ini, fim: Math.min(DIA, x.fim) });
  return r.sort((a, b) => a.ini - b.ini);
}

// ---------------------------------------------------------------------------------------------
// Textos (Kit WhatsApp, Perfil no Google)

/** `08:00 às 10:00` (com as pausas, o período vira pedaços). */
export function faixasDoDia(ps: readonly Periodo[]): string[] {
  return ps.flatMap((p) =>
    trabalhoDoPeriodo(p).map((x) => `${paraHora(x.ini)} às ${paraHora(x.fim)}`),
  );
}

function juntar(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? '';
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

function nomesDosDias(d: readonly number[]): string {
  const seguidos = d.every((x, i) => i === 0 || x === (d[i - 1] as number) + 1);
  if (d.length === 1) return DIAS_SEMANA_NOMES[d[0] as number] as string;
  if (seguidos && d.length > 2)
    return `${DIAS_SEMANA_NOMES[d[0] as number]} a ${DIAS_SEMANA_NOMES[d.at(-1) as number]}`;
  return juntar(d.map((x) => DIAS_SEMANA_NOMES[x] as string));
}

/**
 * `segunda a sexta, das 08:00 às 18:00` ou, com horários diferentes,
 * `segunda e quarta, das 08:00 às 10:00 e das 20:00 às 02:00; sábado, das 09:00 às 12:00`.
 */
export function resumoDoHorario(h: HorarioAtendimento | null): string | null {
  if (!h) return null;
  const grupos = new Map<string, number[]>();
  for (let d = 0; d < 7; d++) {
    const faixas = faixasDoDia(h.semana[d] ?? []);
    if (!faixas.length) continue;
    const chave = faixas.map((f) => `das ${f}`).join(' e ');
    grupos.set(chave, [...(grupos.get(chave) ?? []), d]);
  }
  if (!grupos.size) return null;
  return [...grupos].map(([faixas, dias]) => `${nomesDosDias(dias)}, ${faixas}`).join('; ');
}
