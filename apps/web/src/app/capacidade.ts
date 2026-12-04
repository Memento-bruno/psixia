// Previsão da receita que respeita a agenda (pedido do Bruno, 2026-10-23): a psicóloga tem um
// limite de horas por dia e de pacientes, e os feriados tiram dias de atendimento. Por isso a
// receita é prevista por dia de atendimento (o mês com mais dias úteis rende mais) e nenhum
// cenário passa da agenda cheia. A agenda é lida do próprio histórico do consultório.
import { resumoFinanceiro } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  type Cenarios,
  DIAS_SAIU,
  dataDeSaida,
  diasEntre,
  fluxoMensal,
  type Mes,
  type Previsao,
  percentil,
  prever,
  somarDias,
  somarMeses,
  veio,
} from './analises';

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

/**
 * A carteira de hoje, base do pior cenário (pedido do Bruno, 2026-10-23: "o pior cenário não
 * pode ser zero, preciso de um racional"). O pior cenário é: só os pacientes que já estão em
 * atendimento continuam vindo, no ritmo e no valor dos últimos 3 meses, nenhum paciente novo
 * chega, e a cada mês sai a mesma parte que saiu num mês ruim do último ano.
 */
export type Carteira = {
  /** Pacientes em atendimento hoje: ativos, com vinda nos últimos 60 dias e sem ter parado. */
  pacientes: number;
  /** O que só esses pacientes faturaram por dia de atendimento nos últimos 3 meses e neste mês até hoje. */
  porDia: number;
  /** A parte dos pacientes que sai num mês ruim: pior que 8 em cada 10 meses do último ano. */
  saidaMensal: number;
};

/** Sem histórico de saídas para medir, conta que 1 em cada 10 sai por mês. */
const SAIDA_PADRAO = 0.1;

export function carteiraAtual(
  pacientes: readonly PacienteLista[],
  agenda: Agenda | null,
  hoje: string,
): Carteira | null {
  const dias = agenda?.dias ?? new Set([1, 2, 3, 4, 5]);
  const mesHoje = hoje.slice(0, 7);
  const de = somarMeses(`${mesHoje}-01`, -3);
  // Os 3 meses completos e o mês de hoje até hoje: quem começou há pouco também entra.
  const ate = hoje;
  let n = 0;
  const ss: SessaoResumo[] = [];
  for (const p of pacientes) {
    if (p.status !== 'ativo' || dataDeSaida(p, hoje) !== null) continue;
    const ultima = p.sessoes
      .filter((s) => !!s.data && s.data <= hoje && veio(s))
      .reduce<string | null>((u, s) => (!u || (s.data as string) > u ? s.data : u), null);
    if (!ultima || diasEntre(ultima, hoje) > DIAS_SAIU) continue;
    n++;
    for (const s of p.sessoes) if (s.data && s.data >= de && s.data <= ate) ss.push(s);
  }
  if (!n) return null;
  let diasBase = 0;
  for (let k = de.slice(0, 7); k < mesHoje; k = somarMeses(`${k}-01`, 1).slice(0, 7))
    diasBase += diasDeAtendimento(k, dias).length;
  diasBase +=
    diasDeAtendimento(mesHoje, dias).length - diasDeAtendimento(mesHoje, dias, hoje).length;
  const f = resumoFinanceiro(ss);
  const meses = Array.from({ length: 12 }, (_, i) =>
    somarMeses(`${mesHoje}-01`, i - 12).slice(0, 7),
  );
  const taxas = fluxoMensal(pacientes, meses, hoje)
    .filter((m) => m.ativosNoInicio > 0)
    .map((m) => Math.min(1, m.saidas / m.ativosNoInicio))
    .sort((a, b) => a - b);
  return {
    pacientes: n,
    porDia: diasBase ? (f.recebidoCentavos + f.aReceberCentavos) / diasBase : 0,
    saidaMensal: taxas.length >= 3 ? percentil(taxas, 0.8) : SAIDA_PADRAO,
  };
}

export type PrevisaoReceita = Previsao & {
  /** Do mês de hoje, a parte dos dias de atendimento que ainda falta (depois de hoje). */
  faltaNoMes: number;
  /** Agenda cheia no mês (centavos): nenhum cenário passa disso. `null` sem agenda. */
  teto: Map<string, number> | null;
  /** Feriados em dia de atendimento, de hoje até o fim da previsão (12 meses). */
  feriadosNoResto: number;
  /** A carteira que segurou o pior cenário em algum mês; `null` = pior só pelo modelo. */
  carteira: Carteira | null;
};

/**
 * Receita prevista por dia de atendimento: o faturado de cada mês dividido pelos dias em que ela
 * atendeu (sem feriados) vira a série que `prever` projeta (modelo de Holt-Winters, com o peso de
 * cada mês do ano); depois multiplica pelos dias de atendimento de cada mês que vem. Com a agenda,
 * nenhum cenário passa do faturado de um dia cheio vezes os dias de atendimento do mês.
 */
export function preverReceita(
  historico: readonly Mes[],
  agenda: Agenda | null,
  hoje: string,
  /**
   * Com a carteira, o pior cenário nunca fica abaixo do que os pacientes de hoje trazem sozinhos
   * (ver `Carteira`): nos primeiros meses isso evita um pior irreal; depois ela encolhe com as
   * saídas e o pior volta a ser o do modelo. Nunca acima do médio.
   */
  carteira: Carteira | null = null,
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
  const usaCarteira = !!carteira && carteira.porDia > 0;
  let mesesAFrente = 0;
  let carteiraSegurou = false;
  for (const [k, c] of p.meses) {
    const n = nDias(k);
    const limite = agenda ? agenda.faturadoPorDia * n : Number.POSITIVE_INFINITY;
    teto?.set(k, limite);
    const medio = Math.min(limite, c.medio * n);
    // Carteira: o mês de hoje inteiro com os pacientes de hoje; a cada mês seguinte, menos os que saem.
    const daCarteira =
      usaCarteira && carteira
        ? carteira.porDia * n * (1 - carteira.saidaMensal) ** mesesAFrente
        : 0;
    if (daCarteira > c.pior * n) carteiraSegurou = true;
    mesesAFrente++;
    meses.set(k, {
      pior: Math.min(limite, medio, Math.max(c.pior * n, daCarteira)),
      medio,
      melhor: Math.max(medio, Math.min(limite, c.melhor * n)),
    });
    const f = feriados(Number(k.slice(0, 4)));
    for (const [d] of f)
      if (d.startsWith(k) && d > hoje && dias.has(diaDaSemana(d))) feriadosNoResto++;
  }
  const doMes = nDias(mesHoje);
  const faltaNoMes = doMes ? diasDeAtendimento(mesHoje, dias, hoje).length / doMes : 0;
  return {
    ...p,
    meses,
    teto,
    faltaNoMes,
    feriadosNoResto,
    carteira: carteiraSegurou ? carteira : null,
  };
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
