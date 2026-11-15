// Agenda "máscara" (agenda pública, ADR 0028): a grade de horários que sai do aparelho da psicóloga,
// com dois estados só, livre ou indisponível. Calculada aqui, no aparelho, a partir do horário de
// atendimento, das sessões do Psixia e dos compromissos das outras agendas. Regras do ADR:
// - nada de título, nome, paciente, tipo, cor, local, link, id ou origem: a entrada só tem começo e
//   fim, e a saída só tem data, minuto e estado;
// - a grade vem dos períodos **normais** da semana (sem pausas e sem exceções), mais os dias com
//   horário diferente: folga, pausa, sessão e compromisso pessoal ficam iguais ("indisponível");
// - só o futuro, a partir da antecedência mínima, até o limite de dias;
// - no modo "só livres", os indisponíveis nem saem.
// Tudo em horário de parede de Brasília (`AAAA-MM-DD`, minutos desde a 0h). Puro, para testar.
import {
  diaDaSemanaIso,
  excecaoDoDia,
  type HorarioAtendimento,
  horariosOferecidos,
  limitesDoPeriodo,
  type Periodo,
  paraMinutos,
  somarDiasIso,
} from './horarios';

export const FUSO_DA_AGENDA = 'America/Sao_Paulo';
export const VERSAO_MASCARA = 1;

export type ModoMascara = 'livres_e_bloqueios' | 'so_livres';

/** Um intervalo ocupado em horário de parede: `AAAA-MM-DDTHH:MM`. Sem mais nada, de propósito. */
export type Ocupado = { inicio: string; fim: string };

/** `L` livre, `I` indisponível. */
export type EstadoHorario = 'L' | 'I';

export type Mascara = {
  v: typeof VERSAO_MASCARA;
  /** Duração de cada horário, em minutos (a página mostra o fim). */
  duracao: number;
  /** Um item por dia que tem algum horário; os horários são `[minuto, estado]`, em ordem. */
  dias: { data: string; h: [number, EstadoHorario][] }[];
};

const DIA = 24 * 60;

/** Dias desde 1970-01-01 (sem fuso), para comparar horários de dias diferentes. */
const diaAbs = (data: string) => Math.round(Date.parse(`${data}T00:00:00Z`) / 86_400_000);
const minutoAbs = (data: string, min: number) => diaAbs(data) * DIA + min;

function lerMomento(x: string): number | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(x);
  if (!m || Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`))) return null;
  return minutoAbs(m[1] as string, paraMinutos(m[2] as string));
}

/** "Agora" em horário de parede de Brasília, como `AAAA-MM-DD` e minutos. */
export function agoraNaAgenda(agora: Date = new Date()): { data: string; min: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: FUSO_DA_AGENDA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(agora)
      .map((x) => [x.type, x.value]),
  );
  return { data: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

/** A grade (sem pausas, sem exceções) dos períodos que começam nesta data, em minutos dela. */
function gradeDosPeriodos(ps: readonly Periodo[], passo: number, duracao: number): number[] {
  const r: number[] = [];
  for (const p of ps) {
    const lim = limitesDoPeriodo(p);
    for (let ini = lim.ini; ini + duracao <= lim.fim; ini += passo) r.push(ini);
  }
  return r;
}

/** Os horários da grade que começam nesta data: a semana normal mais o dia com horário diferente. */
function gradeDaData(h: HorarioAtendimento, data: string): number[] {
  const { duracaoMin, intervaloMin } = h.regras;
  const passo = duracaoMin + intervaloMin;
  const r = new Set<number>();
  const juntar = (d: string, desloca: number) => {
    const ps = [...(h.semana[diaDaSemanaIso(d)] ?? [])];
    const e = excecaoDoDia(h, d);
    if (e?.tipo === 'especial') ps.push(...(e.periodos ?? []));
    for (const ini of gradeDosPeriodos(ps, passo, duracaoMin)) {
      const naData = ini - desloca;
      if (naData >= 0 && naData < DIA) r.add(naData);
    }
  };
  juntar(somarDiasIso(data, -1), DIA);
  juntar(data, 0);
  return [...r].sort((a, b) => a - b);
}

/**
 * Calcula a máscara. `ocupados` são as sessões que ocupam o horário (presença a marcar ou marcada;
 * falta justificada já fica de fora) e os compromissos ocupados das outras agendas, só com começo e
 * fim. `agora` é o instante de verdade; a conta é feita no horário de Brasília.
 */
export function calcularMascara(a: {
  horario: HorarioAtendimento;
  ocupados: readonly Ocupado[];
  modo: ModoMascara;
  agora?: Date;
  ehFeriadoNacional?: (data: string) => boolean;
}): Mascara {
  const { horario: h, modo } = a;
  const duracao = h.regras.duracaoMin;
  const agora = agoraNaAgenda(a.agora);
  const minimo = minutoAbs(agora.data, agora.min) + h.regras.antecedenciaHoras * 60;
  const busy = a.ocupados
    .map((o) => ({ ini: lerMomento(o.inicio), fim: lerMomento(o.fim) }))
    .filter((o): o is { ini: number; fim: number } => o.ini !== null && o.fim !== null)
    .filter((o) => o.fim > o.ini);
  const dias: Mascara['dias'] = [];
  for (let i = 0; i < h.regras.diasAFrente; i++) {
    const data = somarDiasIso(agora.data, i);
    const oferecidos = new Set(horariosOferecidos(h, data, a.ehFeriadoNacional));
    const lista: [number, 'L' | 'I'][] = [];
    for (const ini of gradeDaData(h, data)) {
      const abs = minutoAbs(data, ini);
      // Só o futuro.
      if (abs < minutoAbs(agora.data, agora.min)) continue;
      const fim = abs + duracao;
      const livre =
        abs >= minimo && oferecidos.has(ini) && !busy.some((o) => o.ini < fim && abs < o.fim);
      if (livre) lista.push([ini, 'L']);
      else if (modo === 'livres_e_bloqueios') lista.push([ini, 'I']);
    }
    if (lista.length) dias.push({ data, h: lista });
  }
  return { v: VERSAO_MASCARA, duracao, dias };
}

/** Texto estável da máscara, para o resumo (hash) que evita publicar o que não mudou. */
export const textoDaMascara = (m: Mascara) => JSON.stringify(m);
