// A agenda (redesign, 2026-10-23: "Hoje" virou "Agenda", com dia, semana e mês). As sessões são
// os compromissos: a sessão marcada para uma data futura já aparece na agenda. Tudo puro (sem
// banco, sem tela) para testar.
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import type { CompromissoExterno } from '../nuvem/calendario';
import { somarDias, somarMeses } from './analises';

export type Visao = 'dia' | 'semana' | 'mes';

/**
 * A data e a visão da Agenda sobrevivem à troca de tela (abrir uma sessão e voltar mantém a
 * semana). "Ver na agenda", depois de agendar, põe aqui o dia da sessão.
 */
export const agendaLembrada: { data: string | null; visao: Visao | null } = {
  data: null,
  visao: null,
};

/** Duração de uma sessão sem duração gravada (a mais comum na clínica). */
export const DURACAO_PADRAO = 50;

export type Compromisso = SessaoResumo & { paciente: PacienteLista };

/** Dia da semana de uma data, 0 = domingo. */
export const diaDaSemana = (d: string) =>
  new Date(
    Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))),
  ).getUTCDay();

/** A segunda-feira da semana da data (a semana do consultório começa na segunda). */
export const inicioDaSemana = (d: string) => somarDias(d, -((diaDaSemana(d) + 6) % 7));

/** Os 7 dias da semana da data, de segunda a domingo. */
export const diasDaSemana = (d: string) =>
  Array.from({ length: 7 }, (_, i) => somarDias(inicioDaSemana(d), i));

/** As semanas (segunda a domingo) que cobrem o mês da data, com os dias dos meses vizinhos. */
export function semanasDoMes(d: string): string[][] {
  const primeiro = `${d.slice(0, 7)}-01`;
  const ultimo = somarDias(somarMeses(primeiro, 1), -1);
  const semanas: string[][] = [];
  for (let s = inicioDaSemana(primeiro); s <= ultimo; s = somarDias(s, 7))
    semanas.push(Array.from({ length: 7 }, (_, i) => somarDias(s, i)));
  return semanas;
}

/** Anda um passo na visão (um dia, uma semana ou um mês). */
export function andar(d: string, visao: Visao, passos: number): string {
  if (visao === 'dia') return somarDias(d, passos);
  if (visao === 'semana') return somarDias(d, passos * 7);
  return somarMeses(`${d.slice(0, 7)}-01`, passos);
}

export const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/** Todas as sessões entre duas datas (inclusive), em ordem de data e hora. */
export function compromissos(
  pacientes: readonly PacienteLista[],
  de: string,
  ate: string,
): Compromisso[] {
  const r: Compromisso[] = [];
  for (const p of pacientes)
    for (const s of p.sessoes)
      if (s.data && s.data >= de && s.data <= ate) r.push({ ...s, paciente: p });
  return r.sort(
    (a, b) =>
      (a.data ?? '').localeCompare(b.data ?? '') ||
      (a.hora_inicio ?? '').localeCompare(b.hora_inicio ?? '') ||
      a.paciente.nome.localeCompare(b.paciente.nome, 'pt-BR'),
  );
}

/**
 * As horas que a grade mostra: das 8 às 19 no mínimo, alargando para caber a sessão mais cedo e
 * a que termina mais tarde.
 */
export function faixaDeHoras(
  cs: readonly Compromisso[],
  externos: readonly { inicio: number; fim: number }[] = [],
): { de: number; ate: number } {
  let de = 8;
  let ate = 19;
  for (const c of cs) {
    if (!c.hora_inicio) continue;
    const ini = minutos(c.hora_inicio);
    de = Math.min(de, Math.floor(ini / 60));
    ate = Math.max(ate, Math.ceil((ini + (c.duracao_min ?? DURACAO_PADRAO)) / 60));
  }
  for (const e of externos) {
    de = Math.min(de, Math.floor(e.inicio / 60));
    ate = Math.max(ate, Math.ceil(e.fim / 60));
  }
  return { de, ate: Math.min(24, ate) };
}

export type ExternoNoDia = { e: CompromissoExterno; inicio: number; fim: number };

/**
 * Os compromissos de fora que tocam o dia: os de dia inteiro à parte; os com hora, em minutos
 * do dia (cortados na meia-noite quando passam de um dia para o outro). Os marcados como "livre"
 * também entram (Bruno, 27/10: no Google, o evento de dia inteiro já nasce "disponível" e sumia);
 * a tela mostra a diferença.
 */
export function externosDoDia(
  lista: readonly CompromissoExterno[],
  d: string,
): { diaInteiro: CompromissoExterno[]; comHora: ExternoNoDia[] } {
  const diaInteiro: CompromissoExterno[] = [];
  const comHora: ExternoNoDia[] = [];
  const meiaNoite = `${d}T00:00`;
  const fimDoDia = `${somarDias(d, 1)}T00:00`;
  for (const e of lista) {
    if (e.inicio >= fimDoDia || e.fim <= meiaNoite) continue;
    if (e.diaInteiro) diaInteiro.push(e);
    else
      comHora.push({
        e,
        inicio: e.inicio < meiaNoite ? 0 : minutos(e.inicio.slice(11, 16)),
        fim: e.fim >= fimDoDia ? 24 * 60 : minutos(e.fim.slice(11, 16)),
      });
  }
  comHora.sort((a, b) => a.inicio - b.inicio);
  return { diaInteiro, comHora };
}

export type NaGrade<T = Compromisso> = {
  c: T;
  inicio: number;
  fim: number;
  coluna: number;
  colunas: number;
};

/**
 * Posição de cada sessão com horário num dia: sessões que se sobrepõem ficam lado a lado
 * (cada grupo que se encosta divide a largura igualmente).
 */
export function arrumarNoDia(cs: readonly Compromisso[]): NaGrade[] {
  return arrumar(
    cs
      .filter((c) => c.hora_inicio)
      .map((c) => {
        const inicio = minutos(c.hora_inicio as string);
        return { c, inicio, fim: inicio + (c.duracao_min ?? DURACAO_PADRAO) };
      }),
  );
}

/** O mesmo arranjo para qualquer coisa com início e fim (sessões e compromissos de fora juntos). */
export function arrumar<T>(cs: readonly { c: T; inicio: number; fim: number }[]): NaGrade<T>[] {
  const itens = cs
    .map((x) => ({ ...x, coluna: 0, colunas: 1 }))
    .sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const r: NaGrade<T>[] = [];
  let grupo: NaGrade<T>[] = [];
  let fimDoGrupo = -1;
  const fechar = () => {
    const n = Math.max(1, ...grupo.map((g) => g.coluna + 1));
    for (const g of grupo) g.colunas = n;
    r.push(...grupo);
    grupo = [];
  };
  for (const it of itens) {
    if (it.inicio >= fimDoGrupo && grupo.length) fechar();
    const ocupadas = new Set(grupo.filter((g) => g.fim > it.inicio).map((g) => g.coluna));
    let col = 0;
    while (ocupadas.has(col)) col++;
    it.coluna = col;
    grupo.push(it);
    fimDoGrupo = Math.max(fimDoGrupo, it.fim);
  }
  if (grupo.length) fechar();
  return r;
}

/**
 * "Agendar nova sessão" (pedido do Bruno, 30/10): o horário reservado fica travado. Devolve as
 * sessões que se sobrepõem a `hora` por `duracao` minutos naquele dia (a falta justificada libera
 * o horário). `ignorar`: a própria sessão, quando ela muda de horário. Passar da meia-noite conta:
 * a sessão das 23:30 da véspera segura as 00:00, e a de agora segura o começo do dia seguinte.
 */
export function sessoesNoHorario(
  pacientes: readonly PacienteLista[],
  d: string,
  hora: string,
  duracao: number,
  ignorar?: string,
): Compromisso[] {
  const ini = minutos(hora);
  const fim = ini + duracao;
  const vespera = somarDias(d, -1);
  return compromissos(pacientes, vespera, somarDias(d, 1)).filter((c) => {
    if (!c.hora_inicio || c.id === ignorar || c.presenca === 'falta_justificada') return false;
    const desloca = c.data === d ? 0 : c.data === vespera ? -24 * 60 : 24 * 60;
    const i = desloca + minutos(c.hora_inicio);
    return i < fim && ini < i + (c.duracao_min ?? DURACAO_PADRAO);
  });
}

/** Os compromissos do Google ou do Outlook marcados como ocupado que caem no mesmo horário. */
export function externosNoHorario(
  lista: readonly CompromissoExterno[],
  d: string,
  hora: string,
  duracao: number,
): CompromissoExterno[] {
  const ini = minutos(hora);
  const fim = ini + duracao;
  const { diaInteiro, comHora } = externosDoDia(lista, d);
  return [
    ...diaInteiro.filter((e) => !e.livre),
    ...comHora.filter((x) => !x.e.livre && x.inicio < fim && ini < x.fim).map((x) => x.e),
  ];
}

// ─── Grupo F (06/11): "Transformar em sessão" num compromisso de fora ──────────────────────

const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * O paciente de um compromisso do Google ou do Outlook (marcado pela página de agendamento, por
 * exemplo): primeiro pelo e-mail de um convidado; senão, pelo nome completo no título ou no nome do
 * convidado. Só devolve quando há um paciente só (na dúvida, a psicóloga escolhe).
 */
export function pacienteDoCompromisso(
  e: Pick<CompromissoExterno, 'titulo' | 'convidados'>,
  pacientes: readonly PacienteLista[],
): { paciente: PacienteLista; por: 'email' | 'nome' } | null {
  const emails = new Set((e.convidados ?? []).map((c) => c.email.toLowerCase()));
  const porEmail = pacientes.filter((p) => p.email && emails.has(p.email.trim().toLowerCase()));
  if (porEmail.length === 1 && porEmail[0]) return { paciente: porEmail[0], por: 'email' };
  const textos = [e.titulo, ...(e.convidados ?? []).map((c) => c.nome ?? '')]
    .map(normalizar)
    .filter(Boolean);
  const porNome = pacientes.filter((p) => {
    const nome = normalizar(p.nome);
    return nome.includes(' ') && textos.some((t) => t.includes(nome));
  });
  if (porNome.length === 1 && porNome[0]) return { paciente: porNome[0], por: 'nome' };
  return null;
}

/** Nome e e-mail para cadastrar a pessoa nova que marcou pela página de agendamento. */
export function pessoaDoCompromisso(e: Pick<CompromissoExterno, 'convidados'>): {
  nome: string;
  email: string;
} {
  const c = e.convidados?.[0];
  return { nome: c?.nome ?? '', email: c?.email ?? '' };
}
