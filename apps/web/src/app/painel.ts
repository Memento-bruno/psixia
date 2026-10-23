// As contas do Painel (Fase 5), separadas da tela para testar. Um filtro só (ano, mês, paciente)
// vale para todos os widgets: o card e o gráfico de uma medida usam a mesma lista de sessões e a
// mesma conta de packages/core. No app antigo os cards ignoravam o ano escolhido e o gráfico pulava
// valores "150,00" (mapa do legado §6.2), então card e gráfico podiam discordar.
import { resumoFinanceiro, situacaoFinanceira } from '@psieasy/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';

export type FiltroPainel = {
  /** `2026`; `null` = todos os anos. */
  ano: string | null;
  /** `01` a `12`; `null` = o ano todo. */
  mes: string | null;
  pacienteId: string | null;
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

/** A sessão cai no filtro? Sessão sem data só entra quando não há filtro de ano nem de mês. */
export function noPeriodo(data: string | null, f: Pick<FiltroPainel, 'ano' | 'mes'>): boolean {
  if (!f.ano && !f.mes) return true;
  if (!data) return false;
  if (f.ano && data.slice(0, 4) !== f.ano) return false;
  if (f.mes && data.slice(5, 7) !== f.mes) return false;
  return true;
}

export type SessaoPainel = SessaoResumo & { pacienteId: string };

export function sessoesDoFiltro(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
): SessaoPainel[] {
  const r: SessaoPainel[] = [];
  for (const p of pacientes) {
    if (f.pacienteId && p.id !== f.pacienteId) continue;
    for (const s of p.sessoes) if (noPeriodo(s.data, f)) r.push({ ...s, pacienteId: p.id });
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

export function numerosPainel(pacientes: readonly PacienteLista[], f: FiltroPainel): NumerosPainel {
  const doPaciente = f.pacienteId ? pacientes.filter((p) => p.id === f.pacienteId) : pacientes;
  const sessoes = sessoesDoFiltro(pacientes, f);
  const r = resumoFinanceiro(sessoes);
  return {
    pacientes: doPaciente.length,
    ativos: doPaciente.filter((p) => p.status === 'ativo').length,
    atendidos: new Set(sessoes.map((s) => s.pacienteId)).size,
    sessoes: sessoes.length,
    presenca: r.presenca,
    recebidoCentavos: r.recebidoCentavos,
    aReceberCentavos: r.aReceberCentavos,
    sessoesAReceber: r.sessoesAReceber,
    ticketMedioCentavos: r.ticketMedioCentavos,
  };
}

export type PontoSerie = {
  /** Na base da coluna ("J", "2025"). */
  curto: string;
  /** Na dica e para o leitor de tela ("janeiro de 2026"). */
  longo: string;
  sessoes: number;
  recebidoCentavos: number;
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
  const todas = sessoesDoFiltro(pacientes, { ...f, ano: null, mes: null });
  const pontos: { chave: string; curto: string; longo: string; destaque: boolean }[] = [];
  if (f.ano) {
    for (let i = 0; i < 12; i++) {
      const mm = String(i + 1).padStart(2, '0');
      pontos.push({
        chave: `${f.ano}-${mm}`,
        curto: (MESES[i] ?? '').charAt(0).toUpperCase(),
        longo: `${MESES[i]} de ${f.ano}`,
        destaque: f.mes ? f.mes === mm : `${f.ano}-${mm}` === hoje.slice(0, 7),
      });
    }
  } else {
    const anos = new Set(todas.map((s) => s.data?.slice(0, 4)).filter((a): a is string => !!a));
    anos.add(hoje.slice(0, 4));
    for (const a of [...anos].sort()) {
      pontos.push({
        chave: a,
        curto: a,
        longo: f.mes ? `${MESES[Number(f.mes) - 1]} de ${a}` : a,
        destaque: a === hoje.slice(0, 4),
      });
    }
  }
  const porChave = new Map<string, SessaoResumo[]>(pontos.map((p) => [p.chave, []]));
  for (const s of todas) {
    if (!s.data) continue;
    if (!f.ano && f.mes && s.data.slice(5, 7) !== f.mes) continue;
    porChave.get(f.ano ? s.data.slice(0, 7) : s.data.slice(0, 4))?.push(s);
  }
  return pontos.map((p) => {
    const ss = porChave.get(p.chave) ?? [];
    const r = resumoFinanceiro(ss);
    return {
      curto: p.curto,
      longo: p.longo,
      destaque: p.destaque,
      sessoes: ss.length,
      recebidoCentavos: r.recebidoCentavos,
      presenca: r.presenca,
    };
  });
}

/** Quem tem sessão a receber no período, do maior valor para o menor. */
export function devedoresPainel(
  pacientes: readonly PacienteLista[],
  f: FiltroPainel,
): { id: string; nome: string; codigo: string; centavos: number; sessoes: number }[] {
  const r: { id: string; nome: string; codigo: string; centavos: number; sessoes: number }[] = [];
  for (const p of pacientes) {
    if (f.pacienteId && p.id !== f.pacienteId) continue;
    let centavos = 0;
    let n = 0;
    for (const s of p.sessoes) {
      if (!noPeriodo(s.data, f) || situacaoFinanceira(s) !== 'a_receber') continue;
      centavos += s.valor_centavos ?? 0;
      n++;
    }
    if (n) r.push({ id: p.id, nome: p.nome, codigo: p.codigo, centavos, sessoes: n });
  }
  return r.sort((a, b) => b.centavos - a.centavos || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// ─── Widgets e a arrumação deles ─────────────────────────────────────────────────────────────

export const WIDGETS = {
  pacientes: { nome: 'Pacientes', tamanho: 'numero' },
  ativos: { nome: 'Pacientes ativos', tamanho: 'numero' },
  atendidos: { nome: 'Pacientes atendidos', tamanho: 'numero' },
  sessoes: { nome: 'Sessões', tamanho: 'numero' },
  presenca: { nome: 'Presença', tamanho: 'numero' },
  recebido: { nome: 'Recebido', tamanho: 'numero' },
  aReceber: { nome: 'A receber', tamanho: 'numero' },
  ticket: { nome: 'Valor médio pago', tamanho: 'numero' },
  graficoRecebido: { nome: 'Gráfico do recebido', tamanho: 'grafico' },
  graficoSessoes: { nome: 'Gráfico das sessões', tamanho: 'grafico' },
  graficoPresenca: { nome: 'Gráfico da presença', tamanho: 'grafico' },
  devedores: { nome: 'Quem está devendo', tamanho: 'grafico' },
  nuvem: { nome: 'Palavras mais frequentes', tamanho: 'largo' },
} as const satisfies Record<string, { nome: string; tamanho: 'numero' | 'grafico' | 'largo' }>;

export type IdWidget = keyof typeof WIDGETS;
export type ArrumacaoPainel = { id: IdWidget; visivel: boolean }[];

const OCULTOS_PADRAO: readonly IdWidget[] = ['atendidos'];

export const ARRUMACAO_PADRAO: ArrumacaoPainel = (Object.keys(WIDGETS) as IdWidget[]).map((id) => ({
  id,
  visivel: !OCULTOS_PADRAO.includes(id),
}));

/**
 * Lê a arrumação guardada sem confiar nela: some o que não existe mais, e widget novo (de uma
 * versão mais nova do app) entra no fim, visível.
 */
export function normalizarArrumacao(guardada: unknown): ArrumacaoPainel {
  const r: ArrumacaoPainel = [];
  if (Array.isArray(guardada)) {
    for (const w of guardada) {
      const id = (w as { id?: unknown })?.id;
      if (typeof id === 'string' && id in WIDGETS && !r.some((x) => x.id === id))
        r.push({ id: id as IdWidget, visivel: (w as { visivel?: unknown }).visivel !== false });
    }
  }
  for (const w of ARRUMACAO_PADRAO) if (!r.some((x) => x.id === w.id)) r.push({ ...w });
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
