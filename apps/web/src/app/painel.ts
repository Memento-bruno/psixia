// As contas do Painel (Fase 5), separadas da tela para testar. Um filtro só (ano, mês, paciente)
// vale para todos os widgets: o card e o gráfico de uma medida usam a mesma lista de sessões e a
// mesma conta de packages/core. No app antigo os cards ignoravam o ano escolhido e o gráfico pulava
// valores "150,00" (mapa do legado §6.2), então card e gráfico podiam discordar.
import { hojeLocal, resumoFinanceiro, situacaoFinanceira } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { type Comparar, indicadores, jaAconteceu, mesesDaParte } from './analises';

export type FiltroPainel = {
  /** `2026`; `null` = todos os anos. */
  ano: string | null;
  /** `01` a `12`, um trimestre (`T1`…`T4`) ou semestre (`S1`, `S2`); `null` = o ano todo. */
  mes: string | null;
  pacienteId: string | null;
  /** Com o que os cards e gráficos se comparam (redesign, 2026-10-23). */
  comparar?: Comparar;
};

export const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "março", "3º trimestre", "1º semestre". */
export function nomeParte(parte: string): string {
  if (parte[0] === 'T') return `${parte.slice(1)}º trimestre`;
  if (parte[0] === 'S') return `${parte.slice(1)}º semestre`;
  return MESES[Number(parte) - 1] ?? parte;
}

/** A sessão cai no filtro? Sessão sem data só entra quando não há filtro de ano nem de mês. */
export function noPeriodo(data: string | null, f: Pick<FiltroPainel, 'ano' | 'mes'>): boolean {
  if (!f.ano && !f.mes) return true;
  if (!data) return false;
  if (f.ano && data.slice(0, 4) !== f.ano) return false;
  if (f.mes) {
    const [m1, m2] = mesesDaParte(f.mes);
    const m = Number(data.slice(5, 7));
    if (m < m1 || m > m2) return false;
  }
  return true;
}

export type SessaoPainel = SessaoResumo & { pacienteId: string };

export function sessoesDoFiltro(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
  hoje: string = hojeLocal(),
): SessaoPainel[] {
  const r: SessaoPainel[] = [];
  for (const p of pacientes) {
    if (f.pacienteId && p.id !== f.pacienteId) continue;
    for (const s of p.sessoes)
      if (jaAconteceu(s.data, hoje) && noPeriodo(s.data, f)) r.push({ ...s, pacienteId: p.id });
  }
  return r;
}

export type NumerosPainel = {
  pacientes: number;
  ativos: number;
  /** Pacientes com pelo menos uma sessão no período. */
  atendidos: number;
  sessoes: number;
  presenca: number | null;
  recebidoCentavos: number;
  aReceberCentavos: number;
  sessoesAReceber: number;
  ticketMedioCentavos: number | null;
};

/** Os números do painel. As contas são as de `indicadores` (app/analises.ts), as mesmas da tela. */
export function numerosPainel(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
  hoje: string = hojeLocal(),
): NumerosPainel {
  const doPaciente = f.pacienteId ? pacientes.filter((p) => p.id === f.pacienteId) : pacientes;
  const i = indicadores(pacientes, f.pacienteId, (d) => noPeriodo(d, f), hoje);
  return {
    pacientes: doPaciente.length,
    ativos: doPaciente.filter((p) => p.status === 'ativo').length,
    atendidos: i.atendidos,
    sessoes: i.sessoes,
    presenca: i.presenca,
    recebidoCentavos: i.recebidoCentavos,
    aReceberCentavos: i.aReceberCentavos,
    sessoesAReceber: i.sessoesAReceber,
    ticketMedioCentavos: i.ticketMedioCentavos,
  };
}

export type PontoSerie = {
  /** Na base da coluna ("J", "2025"). */
  curto: string;
  /** Na dica e para o leitor de tela ("janeiro de 2026"). */
  longo: string;
  /** `2026-03` com ano no filtro; `2026` sem ano. */
  chave: string;
  sessoes: number;
  recebidoCentavos: number;
  faturadoCentavos: number;
  ticketMedioCentavos: number | null;
  presenca: number | null;
  /** O ponto que o filtro escolheu (o mês) ou o atual. */
  destaque: boolean;
};

/**
 * A série dos gráficos: com ano, os 12 meses desse ano (o mês do filtro em destaque); sem ano, um
 * ponto por ano. O filtro de paciente vale sempre; o de mês, sem ano, junta o mesmo mês de cada ano.
 */
export function seriePainel(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
  hoje: string,
): PontoSerie[] {
  const todas = sessoesDoFiltro(pacientes, { ...f, ano: null, mes: null }, hoje);
  const pontos: { chave: string; curto: string; longo: string; destaque: boolean }[] = [];
  if (f.ano) {
    for (let i = 0; i < 12; i++) {
      const mm = String(i + 1).padStart(2, '0');
      pontos.push({
        chave: `${f.ano}-${mm}`,
        curto: (MESES[i] ?? '').charAt(0).toUpperCase(),
        longo: `${MESES[i]} de ${f.ano}`,
        destaque: f.mes ? noPeriodo(`${f.ano}-${mm}-01`, f) : `${f.ano}-${mm}` === hoje.slice(0, 7),
      });
    }
  } else {
    const anos = new Set(todas.map((s) => s.data?.slice(0, 4)).filter((a): a is string => !!a));
    anos.add(hoje.slice(0, 4));
    for (const a of [...anos].sort()) {
      pontos.push({
        chave: a,
        curto: a,
        longo: f.mes ? `${nomeParte(f.mes)} de ${a}` : a,
        destaque: a === hoje.slice(0, 4),
      });
    }
  }
  const porChave = new Map<string, SessaoResumo[]>(pontos.map((p) => [p.chave, []]));
  for (const s of todas) {
    if (!s.data) continue;
    if (!f.ano && !noPeriodo(s.data, { ano: null, mes: f.mes })) continue;
    porChave.get(f.ano ? s.data.slice(0, 7) : s.data.slice(0, 4))?.push(s);
  }
  return pontos.map((p) => {
    const ss = porChave.get(p.chave) ?? [];
    const r = resumoFinanceiro(ss);
    return {
      chave: p.chave,
      curto: p.curto,
      longo: p.longo,
      destaque: p.destaque,
      sessoes: ss.length,
      recebidoCentavos: r.recebidoCentavos,
      faturadoCentavos: r.recebidoCentavos + r.aReceberCentavos,
      ticketMedioCentavos: r.ticketMedioCentavos,
      presenca: r.presenca,
    };
  });
}

/** Quem tem sessão a receber no período, do maior valor para o menor. */
export function devedoresPainel(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
  hoje: string = hojeLocal(),
): { id: string; nome: string; codigo: string; centavos: number; sessoes: number }[] {
  const r: { id: string; nome: string; codigo: string; centavos: number; sessoes: number }[] = [];
  for (const p of pacientes) {
    if (f.pacienteId && p.id !== f.pacienteId) continue;
    let centavos = 0;
    let n = 0;
    for (const s of p.sessoes) {
      if (
        !jaAconteceu(s.data, hoje) ||
        !noPeriodo(s.data, f) ||
        situacaoFinanceira(s) !== 'a_receber'
      )
        continue;
      centavos += s.valor_centavos ?? 0;
      n++;
    }
    // Parcela de pacote vencida e não paga também é dívida, como no Financeiro (`dividas`).
    for (const x of p.parcelas ?? []) {
      if (x.paga || x.vencimento > hoje || !noPeriodo(x.vencimento, f)) continue;
      centavos += x.valor_centavos;
      n++;
    }
    if (n) r.push({ id: p.id, nome: p.nome, codigo: p.codigo, centavos, sessoes: n });
  }
  return r.sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ─── Widgets e a arrumação deles ─────────────────────────────────────────────────────────────

type Tamanho = 'numero' | 'pequeno' | 'grafico' | 'grande';

/**
 * Tudo o que o painel sabe mostrar. A ordem aqui é a do painel padrão; `oculto` = começa fora do
 * painel (a psicóloga adiciona em "Adicionar"). Ids antigos que saíram (graficoRecebido,
 * graficoPresenca) somem da arrumação guardada sem erro.
 */
export const WIDGETS = {
  recebido: { nome: 'Recebido', tamanho: 'numero', descricao: 'O que já foi pago no período.' },
  aReceber: {
    nome: 'A receber',
    tamanho: 'numero',
    descricao: 'Sessões feitas (e faltas cobradas) ainda não pagas.',
  },
  sessoes: { nome: 'Sessões', tamanho: 'numero', descricao: 'Quantas sessões o período teve.' },
  ticket: {
    nome: 'Valor médio pago',
    tamanho: 'numero',
    descricao: 'Ticket médio: o recebido dividido pelas sessões pagas.',
  },
  presenca: {
    nome: 'Presença',
    tamanho: 'numero',
    descricao: 'Presenças sobre as sessões com presença marcada.',
  },
  ativos: {
    nome: 'Pacientes ativos',
    tamanho: 'numero',
    descricao: 'Pacientes com situação "ativo" hoje.',
  },
  custoAquisicao: {
    nome: 'Custo de aquisição',
    tamanho: 'numero',
    descricao:
      'Mensalidades dos convênios e plataformas + o desconto deles sobre as sessões do período.',
  },
  liquido: {
    nome: 'Faturado líquido',
    tamanho: 'numero',
    descricao: 'O faturado menos o custo de aquisição (convênios e plataformas).',
    oculto: true,
  },
  faturado: {
    nome: 'Faturado',
    tamanho: 'numero',
    descricao: 'Recebido + a receber: tudo o que as sessões do período valem.',
    oculto: true,
  },
  previsaoAno: {
    nome: 'Previsão do ano',
    tamanho: 'numero',
    descricao: 'Faturado no ano até hoje + a previsão (cenário médio) até dezembro.',
    oculto: true,
  },
  novos: {
    nome: 'Pacientes novos',
    tamanho: 'numero',
    descricao: 'Pacientes cuja primeira sessão foi no período.',
    oculto: true,
  },
  saidas: {
    nome: 'Saídas',
    tamanho: 'numero',
    descricao:
      'Pacientes que pararam de vir no período (alta, inativo, ou 60 dias / 3x o ritmo sem vir).',
    oculto: true,
  },
  emRisco: {
    nome: 'Em risco de abandono',
    tamanho: 'numero',
    descricao: 'Pacientes ativos com risco alto ou médio hoje.',
    oculto: true,
  },
  faltas: {
    nome: 'Faltas',
    tamanho: 'numero',
    descricao: 'Faltas, justificadas ou não, no período.',
    oculto: true,
  },
  sessoesPorPaciente: {
    nome: 'Sessões por paciente',
    tamanho: 'numero',
    descricao: 'Média de sessões de cada paciente atendido no período.',
    oculto: true,
  },
  inadimplencia: {
    nome: 'Inadimplência',
    tamanho: 'numero',
    descricao: 'Quanto do faturado ainda não foi pago (%).',
    oculto: true,
  },
  tempoTerapia: {
    nome: 'Tempo médio em terapia',
    tamanho: 'numero',
    descricao: 'Da primeira à última sessão de quem já saiu.',
    oculto: true,
  },
  aniversariantes: {
    nome: 'Aniversários do mês',
    tamanho: 'numero',
    descricao: 'Pacientes ativos que fazem aniversário este mês.',
    oculto: true,
  },
  pacientes: {
    nome: 'Pacientes',
    tamanho: 'numero',
    descricao: 'Todos os cadastrados, de todos os anos.',
    oculto: true,
  },
  atendidos: {
    nome: 'Pacientes atendidos',
    tamanho: 'numero',
    descricao: 'Pacientes com pelo menos uma sessão no período.',
    oculto: true,
  },
  receita: {
    nome: 'Receita mensal e previsão',
    tamanho: 'grande',
    descricao: 'Faturado e pago mês a mês, com a previsão até dezembro em 3 cenários.',
  },
  // "Atenção" virou dois cartões (pedido do Bruno, 31/10): juntos, ficavam bem mais altos que o
  // gráfico da receita ao lado. Separados, um em cima do outro, ocupam a altura do gráfico.
  aniversarios: {
    nome: 'Aniversários',
    tamanho: 'pequeno',
    descricao: 'Pacientes, ativos e inativos, que fazem aniversário nos próximos 15 dias.',
  },
  devendo: {
    nome: 'Devendo',
    tamanho: 'pequeno',
    descricao: 'Quem tem sessão a receber hoje, de qualquer período.',
  },
  ticketMensal: {
    nome: 'Ticket médio mensal',
    tamanho: 'grafico',
    descricao: 'Valor médio pago por sessão, mês a mês, com projeção em 3 cenários.',
  },
  presencaMensal: {
    nome: 'Presença mensal',
    tamanho: 'grafico',
    descricao: 'Presença mês a mês, com projeção em 3 cenários.',
  },
  risco: {
    nome: 'Risco de abandono',
    tamanho: 'grafico',
    descricao: 'Quem pode parar a terapia e por quê, taxa de saída e receita em risco.',
  },
  nuvem: {
    nome: 'Palavras mais frequentes',
    tamanho: 'grafico',
    descricao: 'As palavras que mais aparecem nas evoluções, em nuvem ou ranking.',
  },
  entradasSaidas: {
    nome: 'Entradas e saídas',
    tamanho: 'pequeno',
    descricao: 'Pacientes novos e que saíram, mês a mês.',
  },
  horarios: {
    nome: 'Dias e horários',
    tamanho: 'pequeno',
    descricao: 'Os dias e horas mais cheios e onde as faltas se concentram.',
  },
  idades: {
    nome: 'Faixa etária',
    tamanho: 'pequeno',
    descricao: 'Idade dos pacientes atendidos no período.',
  },
  graficoSessoes: {
    nome: 'Gráfico das sessões',
    tamanho: 'grafico',
    descricao: 'Quantidade de sessões por mês (ou por ano).',
    oculto: true,
  },
  concentracao: {
    nome: 'Maiores pacientes',
    tamanho: 'pequeno',
    descricao: 'Quanto da receita vem dos 10 pacientes que mais faturaram.',
    oculto: true,
  },
  devedores: {
    nome: 'Quem está devendo',
    tamanho: 'pequeno',
    descricao: 'Lista de quem tem sessão a receber no período.',
    oculto: true,
  },
} as const satisfies Record<
  string,
  { nome: string; tamanho: Tamanho; descricao: string; oculto?: boolean }
>;

export type IdWidget = keyof typeof WIDGETS;
/**
 * Largura de um gráfico ou lista, em colunas do painel largo (6 colunas): 1/3, metade, 2/3 ou
 * a linha toda. Em telas menores a grade tem menos colunas e a largura se ajusta sozinha.
 */
export const LARGURAS = [2, 3, 4, 6] as const;
export type Largura = (typeof LARGURAS)[number];
const LARGURA_PADRAO = { numero: 2, pequeno: 2, grafico: 3, grande: 4 } as const satisfies Record<
  (typeof WIDGETS)[IdWidget]['tamanho'],
  Largura
>;

export type ArrumacaoPainel = { id: IdWidget; visivel: boolean; largura?: Largura }[];

/** A largura escolhida pela psicóloga, ou a do tamanho padrão do widget. */
export const larguraDe = (w: { id: IdWidget; largura?: Largura }): Largura =>
  w.largura ?? LARGURA_PADRAO[WIDGETS[w.id].tamanho];

export function mudarLargura(a: ArrumacaoPainel, id: IdWidget, largura: Largura): ArrumacaoPainel {
  return a.map((w) => (w.id === id ? { ...w, largura } : w));
}

export const ARRUMACAO_PADRAO: ArrumacaoPainel = (Object.keys(WIDGETS) as IdWidget[]).map((id) => ({
  id,
  visivel: !(WIDGETS[id] as { oculto?: boolean }).oculto,
}));

/**
 * Lê a arrumação guardada sem confiar nela: some o que não existe mais, e widget novo (de uma
 * versão mais nova do app) entra no lugar dele no painel padrão, visível ou não como lá.
 */
export function normalizarArrumacao(guardada: unknown): ArrumacaoPainel {
  const r: ArrumacaoPainel = [];
  if (Array.isArray(guardada)) {
    for (const w of guardada) {
      const id = (w as { id?: unknown })?.id;
      // O antigo "Atenção" vira os dois cartões no mesmo lugar, visíveis ou não como ele estava.
      if (id === 'atencao') {
        const visivel = (w as { visivel?: unknown }).visivel !== false;
        for (const novo of ['aniversarios', 'devendo'] as const)
          if (!r.some((x) => x.id === novo)) r.push({ id: novo, visivel });
        continue;
      }
      if (typeof id === 'string' && id in WIDGETS && !r.some((x) => x.id === id)) {
        const largura = (w as { largura?: unknown }).largura;
        r.push({
          id: id as IdWidget,
          visivel: (w as { visivel?: unknown }).visivel !== false,
          ...(LARGURAS.includes(largura as Largura) ? { largura: largura as Largura } : {}),
        });
      }
    }
  }
  ARRUMACAO_PADRAO.forEach((w, i) => {
    if (r.some((x) => x.id === w.id)) return;
    const seguinte = ARRUMACAO_PADRAO.slice(i + 1).find((x) => r.some((y) => y.id === x.id));
    const pos = seguinte ? r.findIndex((y) => y.id === seguinte.id) : r.length;
    r.splice(pos, 0, { ...w });
  });
  return r;
}

/** Põe `id` antes de `antesDe` (ou no fim, com `null`). */
export function moverWidget(
  a: ArrumacaoPainel,
  id: IdWidget,
  antesDe: IdWidget | null,
): ArrumacaoPainel {
  const item = a.find((w) => w.id === id);
  if (!item || id === antesDe) return a;
  const resto = a.filter((w) => w.id !== id);
  const i = antesDe ? resto.findIndex((w) => w.id === antesDe) : -1;
  if (i < 0) return [...resto, item];
  return [...resto.slice(0, i), item, ...resto.slice(i)];
}
