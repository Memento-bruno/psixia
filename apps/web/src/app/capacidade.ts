// Previsão da receita que respeita a agenda (pedido do Bruno, 2026-10-23): a psicóloga tem um
// limite de horas por dia e de pacientes, e os feriados tiram dias de atendimento. Por isso a
// receita é prevista por dia de atendimento (o mês com mais dias úteis rende mais) e nenhum
// cenário passa da agenda cheia. A agenda é lida do próprio histórico do consultório.
import { resumoFinanceiro } from '@psieasy/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { type Cenarios, type Mes, type Previsao, prever, somarDias } from './analises';

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(Date.UTC(ano, mes - 1, dia)));
}

/**
 * Feriados nacionais e os dias em que o país para (Carnaval e Corpus Christi são ponto
 * facultativo, mas quase ninguém atende). Feriados estaduais e municipais ficam de fora.
 */
export function feriados(ano: number): Map<string, string> {
  const p = pascoa(ano);
  const fixos: [string, string][] = [
    ['01-01', 'Ano Novo'],
    ['04-21', 'Tiradentes'],
    ['05-01', 'Dia do Trabalho'],
    ['09-07', 'Independência'],
    ['10-12', 'Nossa Senhora Aparecida'],
    ['11-02', 'Finados'],
    ['11-15', 'Proclamação da República'],
    ['12-25', 'Natal'],
  ];
  // Consciência Negra é feriado nacional desde 2024 (Lei 14.759/2023).
  if (ano >= 2024) fixos.push(['11-20', 'Consciência Negra']);
  return new Map<string, string>([
    ...fixos.map(([md, nome]): [string, string] => [`${ano}-${md}`, nome]),
    [somarDias(p, -48), 'Carnaval'],
    [somarDias(p, -47), 'Carnaval'],
    [somarDias(p, -2), 'Sexta-feira Santa'],
    [somarDias(p, 60), 'Corpus Christi'],
  ]);
}

const diaDaSemana = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();

/** Dias de atendimento de um mês (`2026-11`): os dias da semana em que ela atende, sem feriados. */
export function diasDeAtendimento(
  mes: string,
  dias: ReadonlySet<number>,
  depoisDe?: string,
): string[] {
  const f = feriados(Number(mes.slice(0, 4)));
  const r: string[] = [];
  for (let d = `${mes}-01`; d.startsWith(mes); d = somarDias(d, 1))
    if (dias.has(diaDaSemana(d)) && !f.has(d) && (!depoisDe || d > depoisDe)) r.push(d);
  return r;
}

export type Agenda = {
  /** Dias da semana em que ela atende (0 = domingo). */
  dias: Set<number>;
  /** Sessões num dia cheio: o dia mais cheio comum do último ano (9 em cada 10 dias têm até isso). */
  sessoesPorDia: number;
  /** Faturado num dia cheio, em centavos (mesma regra). */
  faturadoPorDia: number;
};

function p90(xs: number[]): number {
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.ceil(o.length * 0.9) - 1)] ?? 0;
}

/**
 * A agenda do consultório lida do último ano: em que dias da semana ela atende (dias com pelo
 * menos 1/4 dos atendimentos do dia mais usado) e quanto cabe num dia cheio. Todas as sessões
 * marcadas contam, faltas também: o horário estava ocupado. Precisa de 20 dias com sessão.
 */
export function agendaDoConsultorio(
  pacientes: readonly PacienteLista[],
  hoje: string,
): Agenda | null {
  const desde = somarDias(hoje, -365);
  const porDia = new Map<string, SessaoResumo[]>();
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data || s.data < desde || s.data >= hoje) continue;
      const l = porDia.get(s.data);
      if (l) l.push(s);
      else porDia.set(s.data, [s]);
    }
  if (porDia.size < 20) return null;
  const usoDoDia = [0, 0, 0, 0, 0, 0, 0];
  for (const d of porDia.keys()) usoDoDia[diaDaSemana(d)] = (usoDoDia[diaDaSemana(d)] ?? 0) + 1;
  const maior = Math.max(...usoDoDia);
  const dias = new Set(usoDoDia.flatMap((n, i) => (n >= maior / 4 ? [i] : [])));
  const ss = [...porDia.values()];
  return {
    dias,
    sessoesPorDia: p90(ss.map((s) => s.length)),
    faturadoPorDia: p90(
      ss.map((s) => {
        const f = resumoFinanceiro(s);
        return f.recebidoCentavos + f.aReceberCentavos;
      }),
    ),
  };
}

export type PrevisaoReceita = Previsao & {
  /** Do mês de hoje, a parte dos dias de atendimento que ainda falta (depois de hoje). */
  faltaNoMes: number;
  /** Agenda cheia no mês (centavos): nenhum cenário passa disso. `null` sem agenda. */
  teto: Map<string, number> | null;
  /** Feriados em dia de atendimento, de hoje até dezembro. */
  feriadosNoResto: number;
};

/**
 * Receita prevista por dia de atendimento: o faturado de cada mês dividido pelos dias em que ela
 * atendeu (sem feriados) vira a série que `prever` projeta; depois multiplica pelos dias de
 * atendimento de cada mês que vem. Com a agenda, nenhum cenário passa do faturado de um dia cheio
 * vezes os dias de atendimento do mês.
 */
export function preverReceita(
  historico: readonly Mes[],
  agenda: Agenda | null,
  hoje: string,
): PrevisaoReceita | null {
  const dias = agenda?.dias ?? new Set([1, 2, 3, 4, 5]);
  const nDias = (m: string) => diasDeAtendimento(m, dias).length;
  const porDia = historico.map((m) => {
    const n = nDias(m.chave);
    return { chave: m.chave, valor: n ? m.faturadoCentavos / n : null };
  });
  const p = prever(porDia, hoje);
  if (!p) return null;
  const mesHoje = hoje.slice(0, 7);
  const teto = agenda ? new Map<string, number>() : null;
  const meses = new Map<string, Cenarios>();
  let feriadosNoResto = 0;
  for (const [k, c] of p.meses) {
    const n = nDias(k);
    const limite = agenda ? agenda.faturadoPorDia * n : Number.POSITIVE_INFINITY;
    teto?.set(k, limite);
    meses.set(k, {
      pior: Math.min(limite, c.pior * n),
      medio: Math.min(limite, c.medio * n),
      melhor: Math.min(limite, c.melhor * n),
    });
    const f = feriados(Number(k.slice(0, 4)));
    for (const [d] of f)
      if (d.startsWith(k) && d > hoje && dias.has(diaDaSemana(d))) feriadosNoResto++;
  }
  const doMes = nDias(mesHoje);
  const faltaNoMes = doMes ? diasDeAtendimento(mesHoje, dias, hoje).length / doMes : 0;
  return { ...p, meses, teto, faltaNoMes, feriadosNoResto };
}

/** Para a legenda: "seg a sex", "seg, qua e sex". */
export function nomeDosDias(dias: ReadonlySet<number>): string {
  const nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const l = [...dias].sort((a, b) => a - b);
  const seguidos = l.length > 2 && l.every((d, i) => i === 0 || d === (l[i - 1] ?? 0) + 1);
  if (seguidos) return `${nomes[l[0] ?? 0]} a ${nomes[l.at(-1) ?? 0]}`;
  const n = l.map((d) => nomes[d]);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} e ${n.at(-1)}` : (n[0] ?? '');
}
