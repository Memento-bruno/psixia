// Painel do consultório. Fase 5: widgets que a psicóloga arruma e um filtro só (ano, mês e
// paciente) valendo para todos. Redesign (2026-10-23, pedido do Bruno): mais números, comparação
// com o período anterior ou o mesmo período do ano anterior (até o mesmo dia), receita, ticket e
// presença com previsão em três cenários, risco de abandono, aniversários e devedores, nuvem nova,
// entradas e saídas, horários, faixa etária, e adicionar/remover widgets. As contas ficam em
// app/painel.ts e app/analises.ts; a arrumação sincroniza (tabela paineis).
import { formatarReais, hojeLocal } from '@psieasy/core';
import { Botao, Cabecalho } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  GripVertical,
  Plus,
  RotateCcw,
  Shrink,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  aniversariosProximos,
  type Comparar,
  comparacao,
  concentracao,
  DIAS_SEMANA,
  faixasEtarias,
  fluxoMensal,
  historicoMensal,
  type Indicadores,
  indicadores,
  mapaDeHorarios,
  mesCorrenteSomado,
  noIntervalo,
  PARTES,
  prever,
  riscoDeAbandono,
  saidasNoPeriodo,
  somarMeses,
  tempoMedioEmTerapia,
  variacao,
} from '../app/analises';
import { agendaDoConsultorio, nomeDosDias, preverReceita } from '../app/capacidade';
import {
  ARRUMACAO_PADRAO,
  type ArrumacaoPainel,
  devedoresPainel,
  type FiltroPainel,
  type IdWidget,
  LARGURAS,
  type Largura,
  larguraDe,
  MESES,
  moverWidget,
  mudarLargura,
  nomeParte,
  noPeriodo,
  normalizarArrumacao,
  seriePainel,
  sessoesDoFiltro,
  WIDGETS,
} from '../app/painel';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import { type FiltroPlanilha, montarCsv } from '../banco/exportar';
import { entregar } from '../documentos/emitir';
import { Colunas } from './Graficos';
import {
  BarrasDeitadas,
  CENARIOS,
  ColunasPares,
  GraficoMensal,
  Legenda,
  MapaDeCalor,
  marcaBarra,
  marcaLinha,
  NuvemBonita,
  type PontoMensal,
} from './GraficosPainel';
import { usePlanilha } from './Planilhas';

const reaisCurtos = (c: number) =>
  Math.abs(c) >= 100_000
    ? `${(c / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
    : String(Math.round(c / 100));
const reais = (c: number) => formatarReais(Math.round(c));
const porcento = (v: number | null) =>
  v === null ? '–' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;
const decimal = (v: number | null, casas = 1) =>
  v === null ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: casas });

const CHAVE_FILTRO = 'psieasy.painel.filtro';

/** Números para planilha: reais e taxas como o Excel brasileiro lê (vírgula decimal). */
const celulaReais = (c: number | null | undefined) =>
  c === null || c === undefined
    ? ''
    : (Math.round(c) / 100).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
const celulaTaxa = (v: number | null | undefined) =>
  v === null || v === undefined ? '' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;

/** Baixa (computador) ou compartilha (celular) a tabela do que um gráfico mostra. */
function baixarTabela(nome: string, cabecalho: string[], linhas: unknown[][]) {
  void entregar(
    new File([montarCsv(cabecalho, linhas)], `psixia-${nome}.csv`, { type: 'text/csv' }),
  );
}

/** A tabela de um gráfico mês a mês: realizado, pago, comparado e os três cenários. */
function baixarMensal(
  nome: string,
  titulo: string,
  pontos: readonly PontoMensal[],
  celula: (v: number | null | undefined) => string,
) {
  const temPago = pontos.some((p) => p.pago !== undefined);
  const temComparado = pontos.some((p) => p.comparado !== undefined && p.comparado !== null);
  const temPrevisao = pontos.some((p) => p.previsao);
  baixarTabela(
    nome,
    [
      'Mês',
      titulo,
      ...(temPago ? ['Pago'] : []),
      ...(temComparado ? ['Período comparado'] : []),
      ...(temPrevisao ? ['Previsão: pior', 'Previsão: média', 'Previsão: melhor'] : []),
    ],
    pontos.map((p) => [
      p.longo,
      celula(p.valor),
      ...(temPago ? [celula(p.pago)] : []),
      ...(temComparado ? [celula(p.comparado)] : []),
      ...(temPrevisao
        ? [celula(p.previsao?.pior), celula(p.previsao?.medio), celula(p.previsao?.melhor)]
        : []),
    ]),
  );
}

/** O filtro fica lembrado neste aparelho (só a escolha, nenhum dado). */
function filtroInicial(hoje: string): FiltroPainel {
  const padrao: FiltroPainel = {
    ano: hoje.slice(0, 4),
    mes: null,
    pacienteId: null,
    comparar: 'anterior',
  };
  try {
    const v = JSON.parse(sessionStorage.getItem(CHAVE_FILTRO) ?? 'null') as FiltroPainel | null;
    return v && 'ano' in v ? { comparar: 'anterior', ...v } : padrao;
  } catch {
    return padrao;
  }
}

type Delta = { texto: string; bom: boolean | null; contra: string };

function Numero({
  rotulo,
  valor,
  detalhe,
  delta,
  tom,
  baixar,
}: {
  rotulo: string;
  valor: string | number;
  detalhe?: string | undefined;
  delta?: Delta | null | undefined;
  tom?: 'perigo' | undefined;
  /** Baixa a planilha com as linhas que o card conta (como os cards do app antigo). */
  baixar?: (() => void) | undefined;
}) {
  return (
    <div className="relative flex h-full min-w-0 flex-col gap-1 rounded-2xl border border-borda bg-superficie-elevada px-3 py-3">
      {baixar && (
        <button
          type="button"
          onClick={baixar}
          aria-label={`Exportar: ${rotulo}`}
          title="Baixar a planilha destas linhas"
          className="absolute top-1.5 right-1.5 flex size-8 items-center justify-center rounded-ui text-texto-fraco hover:bg-superficie hover:text-primaria"
        >
          <Download size={14} aria-hidden />
        </button>
      )}
      <span className={`truncate text-xs font-medium text-texto-suave ${baixar ? 'pr-7' : ''}`}>
        {rotulo}
      </span>
      <span
        className={`truncate text-lg leading-tight font-bold tracking-tight tabular-nums ${tom === 'perigo' ? 'text-perigo' : ''}`}
      >
        {valor}
      </span>
      {delta && (
        <span className="flex min-w-0 items-center gap-1.5 text-xs" title={`vs. ${delta.contra}`}>
          <span
            className={`shrink-0 rounded-full px-1.5 py-px font-semibold tabular-nums ${
              delta.bom === null
                ? 'bg-superficie text-texto-suave'
                : delta.bom
                  ? 'bg-sucesso-fundo text-sucesso'
                  : 'bg-perigo-fundo text-perigo'
            }`}
          >
            {delta.texto}
          </span>
          <span className="min-w-0 truncate text-texto-fraco">vs. {delta.contra}</span>
        </span>
      )}
      {detalhe && !delta && <span className="truncate text-xs text-texto-fraco">{detalhe}</span>}
    </div>
  );
}

/** Caixa dos gráficos e listas. */
function Cartao({
  titulo,
  sub,
  destaque,
  baixar,
  children,
}: {
  titulo: string;
  sub?: string | undefined;
  destaque?: ReactNode;
  /** Baixa a tabela com o que o cartão mostra. */
  baixar?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[15px] font-semibold">{titulo}</h2>
          {sub && <p className="m-0 text-xs text-texto-suave">{sub}</p>}
        </div>
        {destaque && <div className="shrink-0 text-right">{destaque}</div>}
        {baixar && (
          <button
            type="button"
            onClick={baixar}
            aria-label={`Exportar: ${titulo}`}
            title="Baixar a tabela deste gráfico"
            className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-ui text-texto-fraco hover:bg-superficie hover:text-primaria"
          >
            <Download size={14} aria-hidden />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

const Destaque = ({ valor, rotulo }: { valor: string; rotulo: string }) => (
  <>
    <div className="text-lg font-bold tabular-nums">{valor}</div>
    <div className="text-xs text-texto-suave">{rotulo}</div>
  </>
);

/** Colunas de cada largura: 6 no painel largo, 4 no médio e 2 no estreito (aí tudo ocupa a linha). */
const COLUNAS: Record<Largura, string> = {
  2: 'col-span-2',
  3: 'col-span-2 @6xl:col-span-3',
  4: 'col-span-full @6xl:col-span-4',
  6: 'col-span-full',
};

/**
 * Redimensionar puxando a borda direita do gráfico: a largura pula para 1/3, metade, 2/3 ou a
 * linha toda, a que ficar mais perto de onde o ponteiro soltou.
 */
function useRedimensionar(soltar: (id: IdWidget, largura: Largura) => void) {
  const [previa, setPrevia] = useState<{ id: IdWidget; largura: Largura }>();
  const iniciar = (e: React.PointerEvent, id: IdWidget) => {
    e.preventDefault();
    const el = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-widget]');
    const grade = el?.parentElement;
    if (!el || !grade) return;
    const estilo = getComputedStyle(grade);
    const colunas = estilo.gridTemplateColumns.split(' ').length;
    const vao = Number.parseFloat(estilo.columnGap) || 0;
    const coluna = (grade.clientWidth - vao * (colunas - 1)) / colunas;
    const esquerda = el.getBoundingClientRect().left;
    let escolhida: Largura | undefined;
    const mover = (ev: PointerEvent) => {
      const nestaGrade = (ev.clientX - esquerda + vao) / (coluna + vao);
      const emSeis = (nestaGrade * 6) / colunas;
      escolhida = LARGURAS.reduce((a, b) => (Math.abs(b - emSeis) < Math.abs(a - emSeis) ? b : a));
      setPrevia({ id, largura: escolhida });
    };
    const fim = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fim);
      window.removeEventListener('pointercancel', fim);
      setPrevia(undefined);
      if (escolhida) soltar(id, escolhida);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fim);
    window.addEventListener('pointercancel', fim);
  };
  return { previa, iniciar };
}

/** Arrastar pela alça, com o mouse ou o dedo: o alvo é o widget sob o ponteiro. */
function useArrasteWidgets(soltar: (id: IdWidget, antesDe: IdWidget | null) => void) {
  const [arraste, setArraste] = useState<{ id: IdWidget; antesDe: IdWidget | null | undefined }>();
  const atual = useRef<typeof arraste>(undefined);
  const iniciar = (e: React.PointerEvent, id: IdWidget) => {
    e.preventDefault();
    atual.current = { id, antesDe: undefined };
    setArraste(atual.current);
    const mover = (ev: PointerEvent) => {
      const el = document
        .elementsFromPoint(ev.clientX, ev.clientY)
        .map((x) => x.closest<HTMLElement>('[data-widget]'))
        .find((x) => x && x.dataset.widget !== id);
      if (el?.dataset.widget) {
        const r = el.getBoundingClientRect();
        const depois = ev.clientX > r.left + r.width / 2;
        const proximo = depois
          ? (el.nextElementSibling as HTMLElement | null)?.dataset.widget
          : el.dataset.widget;
        atual.current = { id, antesDe: (proximo as IdWidget | undefined) ?? null };
        setArraste(atual.current);
      }
      if (ev.clientY < 70) window.scrollBy(0, -12);
      else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
    };
    const fim = (cancelou: boolean) => () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltou);
      window.removeEventListener('pointercancel', cancelar);
      const a = atual.current;
      atual.current = undefined;
      setArraste(undefined);
      if (!cancelou && a && a.antesDe !== undefined) soltar(a.id, a.antesDe);
    };
    const soltou = fim(false);
    const cancelar = fim(true);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltou);
    window.addEventListener('pointercancel', cancelar);
  };
  return { arraste, iniciar };
}

/** Os números que se comparam: de onde vem o valor, como formatar e se subir é bom. */
const COMPARAVEIS: Partial<
  Record<
    IdWidget,
    {
      valor: (i: Indicadores & { saidas: number }) => number | null;
      tipo: 'quantidade' | 'taxa';
      subirEBom: boolean;
    }
  >
> = {
  recebido: { valor: (i) => i.recebidoCentavos, tipo: 'quantidade', subirEBom: true },
  faturado: { valor: (i) => i.faturadoCentavos, tipo: 'quantidade', subirEBom: true },
  aReceber: { valor: (i) => i.aReceberCentavos, tipo: 'quantidade', subirEBom: false },
  sessoes: { valor: (i) => i.sessoes, tipo: 'quantidade', subirEBom: true },
  ticket: { valor: (i) => i.ticketMedioCentavos, tipo: 'quantidade', subirEBom: true },
  presenca: { valor: (i) => i.presenca, tipo: 'taxa', subirEBom: true },
  atendidos: { valor: (i) => i.atendidos, tipo: 'quantidade', subirEBom: true },
  novos: { valor: (i) => i.novos, tipo: 'quantidade', subirEBom: true },
  saidas: { valor: (i) => i.saidas, tipo: 'quantidade', subirEBom: false },
  faltas: { valor: (i) => i.faltas, tipo: 'quantidade', subirEBom: false },
  sessoesPorPaciente: { valor: (i) => i.sessoesPorPaciente, tipo: 'quantidade', subirEBom: true },
  inadimplencia: { valor: (i) => i.inadimplencia, tipo: 'taxa', subirEBom: false },
};

function textoDelta(v: number, tipo: 'quantidade' | 'taxa'): string {
  const seta = v > 0 ? '▲' : v < 0 ? '▼' : '=';
  if (tipo === 'taxa') {
    const pp = Math.round(Math.abs(v) * 1000) / 10;
    return `${seta} ${pp.toLocaleString('pt-BR')} p.p.`;
  }
  const pc = Math.abs(v) * 100;
  return `${seta} ${pc.toLocaleString('pt-BR', { maximumFractionDigits: pc < 10 ? 1 : 0 })}%`;
}

const NOME_NIVEL = { saiu: 'Parou de vir', alto: 'Alto', medio: 'Médio', baixo: 'Baixo' } as const;
const COR_NIVEL = {
  saiu: 'text-texto-suave',
  alto: 'text-perigo',
  medio: 'text-aviso',
  baixo: 'text-texto-suave',
} as const;

export function Painel({ titulo = 'Início' }: { titulo?: string }) {
  const { pacientes, carregado } = useSessao();
  const hoje = hojeLocal();
  const [filtro, setFiltroCru] = useState<FiltroPainel>(() => filtroInicial(hoje));
  const setFiltro = (f: FiltroPainel) => {
    setFiltroCru(f);
    try {
      sessionStorage.setItem(CHAVE_FILTRO, JSON.stringify(f));
    } catch {
      // sem armazenamento: o filtro vale até sair da tela
    }
  };
  const [arrumacao, setArrumacao] = useState<ArrumacaoPainel>(ARRUMACAO_PADRAO);
  const [arrumando, setArrumando] = useState(false);
  const [adicionando, setAdicionando] = useState(false);
  const planilha = usePlanilha();
  const [palavras, setPalavras] = useState<{ palavra: string; sessoes: number }[]>();

  // Se a psicóloga já mexeu antes da arrumação guardada chegar, vale o que ela fez.
  const mexeu = useRef(false);
  useEffect(() => {
    pedir('obterArrumacao', {}).then((a) => {
      if (!mexeu.current) setArrumacao(normalizarArrumacao(a));
    });
  }, []);

  const guardar = useCallback((a: ArrumacaoPainel) => {
    mexeu.current = true;
    setArrumacao(a);
    void pedir('salvarArrumacao', { arrumacao: a });
  }, []);
  const { arraste, iniciar } = useArrasteWidgets((id, antesDe) =>
    guardar(moverWidget(arrumacao, id, antesDe)),
  );
  const { previa: redimensionando, iniciar: redimensionar } = useRedimensionar((id, l) =>
    guardar(mudarLargura(arrumacao, id, l)),
  );

  const visivel = (id: IdWidget) => arrumacao.some((w) => w.id === id && w.visivel);
  const nuvemVisivel = visivel('nuvem');
  useEffect(() => {
    if (!nuvemVisivel) return;
    setPalavras(undefined);
    pedir('palavrasFrequentes', {
      ...(filtro.ano ? { ano: filtro.ano } : {}),
      ...(filtro.mes ? mesesPedido(filtro.mes) : {}),
      ...(filtro.pacienteId ? { pacienteId: filtro.pacienteId } : {}),
    }).then(setPalavras);
  }, [filtro.ano, filtro.mes, filtro.pacienteId, nuvemVisivel]);

  const anos = useMemo(() => {
    const a = new Set(
      pacientes.flatMap((p) => p.sessoes.map((s) => s.data?.slice(0, 4))).filter(Boolean),
    );
    a.add(hoje.slice(0, 4));
    if (filtro.ano) a.add(filtro.ano);
    return [...a].sort().reverse() as string[];
  }, [pacientes, hoje, filtro.ano]);
  const ordenados = useMemo(
    () => [...pacientes].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [pacientes],
  );
  const pid = filtro.pacienteId;
  const doPacienteFiltro = useMemo(
    () => (pid ? pacientes.filter((p) => p.id === pid) : pacientes),
    [pacientes, pid],
  );

  // ─── As contas (tudo com useMemo: 750 pacientes e ~2.000 sessões, refeito só quando muda) ───
  const noFiltro = useCallback((d: string | null) => noPeriodo(d, filtro), [filtro]);
  const n = useMemo(
    () => ({
      ...indicadores(pacientes, pid, noFiltro),
      saidas: saidasNoPeriodo(pacientes, pid, noFiltro, hoje),
    }),
    [pacientes, pid, noFiltro, hoje],
  );
  const comp = useMemo(
    () => comparacao(filtro.ano, filtro.mes, filtro.comparar ?? null, hoje),
    [filtro.ano, filtro.mes, filtro.comparar, hoje],
  );
  const lados = useMemo(() => {
    if (!comp) return null;
    const atual = (d: string | null) => noIntervalo(d, comp.atual);
    const ant = (d: string | null) => noIntervalo(d, comp.anterior);
    return {
      atual: {
        ...indicadores(pacientes, pid, atual),
        saidas: saidasNoPeriodo(pacientes, pid, atual, hoje),
      },
      anterior: {
        ...indicadores(pacientes, pid, ant),
        saidas: saidasNoPeriodo(pacientes, pid, ant, hoje),
      },
    };
  }, [comp, pacientes, pid, hoje]);
  const delta = (id: IdWidget): Delta | null => {
    const c = COMPARAVEIS[id];
    if (!c || !lados || !comp) return null;
    const v = variacao(c.valor(lados.atual), c.valor(lados.anterior), c.tipo);
    if (v === null) return { texto: 'sem base', bom: null, contra: comp.rotulo };
    const bom = Math.abs(v) < 0.0005 ? null : v > 0 === c.subirEBom;
    return { texto: textoDelta(v, c.tipo), bom, contra: comp.rotulo };
  };

  const historico = useMemo(() => historicoMensal(pacientes, pid, hoje), [pacientes, pid, hoje]);
  // A agenda é do consultório inteiro: com um paciente só no filtro, não há teto de agenda.
  const agenda = useMemo(
    () => (pid ? null : agendaDoConsultorio(pacientes, hoje)),
    [pacientes, pid, hoje],
  );
  const anoAtual = hoje.slice(0, 4);
  const mesHoje = hoje.slice(0, 7);
  const previsoes = useMemo(() => {
    const serie = (f: (m: (typeof historico)[number]) => number | null) =>
      historico.map((m) => ({ chave: m.chave, valor: f(m) }));
    return {
      receita: preverReceita(historico, agenda, hoje),
      ticket: prever(
        serie((m) => m.ticketMedioCentavos),
        hoje,
      ),
      presenca: prever(
        serie((m) => m.presenca),
        hoje,
        1,
      ),
    };
  }, [historico, agenda, hoje]);
  const porMes = useMemo(() => new Map(historico.map((m) => [m.chave, m])), [historico]);

  /** Os 12 meses do ano escolhido (ou os anos, sem ano), com comparação e previsão. */
  const mensal = (
    valor: (m: (typeof historico)[number] | undefined) => number | null,
    prev: ReturnType<typeof prever>,
    opcoes: {
      pago?: (m: (typeof historico)[number] | undefined) => number | null;
      /** A parte do mês de hoje que falta (só na receita, que soma o já faturado). */
      somarMesCorrente?: number;
    } = {},
  ): PontoMensal[] | null => {
    if (!filtro.ano) return null;
    const comPrevisao = filtro.ano === anoAtual && prev;
    return MESES.map((nome, i) => {
      const chave = `${filtro.ano}-${String(i + 1).padStart(2, '0')}`;
      const m = porMes.get(chave);
      const futuro = chave > mesHoje;
      const corrente = chave === mesHoje;
      const ant = filtro.comparar
        ? porMes.get(`${Number(filtro.ano) - 1}${chave.slice(4)}`)
        : undefined;
      let previsao = comPrevisao && (futuro || corrente) ? (prev.meses.get(chave) ?? null) : null;
      if (previsao && corrente && opcoes.somarMesCorrente !== undefined)
        previsao = mesCorrenteSomado(previsao, valor(m) ?? 0, hoje, opcoes.somarMesCorrente);
      return {
        curto: nome.slice(0, 3),
        longo: `${nome} de ${filtro.ano}`,
        valor: futuro ? null : valor(m),
        ...(opcoes.pago ? { pago: futuro ? null : opcoes.pago(m) } : {}),
        comparado: ant ? valor(ant) : null,
        previsao,
        parcial: corrente,
      };
    });
  };

  const riscos = useMemo(() => riscoDeAbandono(doPacienteFiltro, hoje), [doPacienteFiltro, hoje]);
  const aniversarios = useMemo(
    () => aniversariosProximos(doPacienteFiltro, hoje, 15),
    [doPacienteFiltro, hoje],
  );
  const devedoresHoje = useMemo(
    () => devedoresPainel(pacientes, { ano: null, mes: null, pacienteId: pid }),
    [pacientes, pid],
  );
  const devedores = useMemo(() => devedoresPainel(pacientes, filtro), [pacientes, filtro]);
  const mesesDoPeriodo = useMemo(() => {
    if (filtro.ano) {
      const r: string[] = [];
      for (let i = 1; i <= 12; i++) {
        const k = `${filtro.ano}-${String(i).padStart(2, '0')}`;
        if (k <= mesHoje && noPeriodo(`${k}-01`, filtro)) r.push(k);
      }
      return r;
    }
    return Array.from({ length: 12 }, (_, i) => somarMeses(`${mesHoje}-01`, i - 11).slice(0, 7));
  }, [filtro, mesHoje]);
  const fluxo = useMemo(
    () => fluxoMensal(doPacienteFiltro, mesesDoPeriodo, hoje),
    [doPacienteFiltro, mesesDoPeriodo, hoje],
  );
  const sessoesPeriodo = useMemo(() => sessoesDoFiltro(pacientes, filtro), [pacientes, filtro]);
  const serieSessoes = useMemo(
    () => seriePainel(pacientes, filtro, hoje),
    [pacientes, filtro, hoje],
  );

  const paciente = pid ? pacientes.find((p) => p.id === pid) : null;
  const periodo = filtro.mes
    ? `${nomeParte(filtro.mes)}${filtro.ano ? ` de ${filtro.ano}` : ' (todos os anos)'}`
    : (filtro.ano ?? 'todos os anos');
  const sobre = `${periodo}${paciente ? ` · ${paciente.nome}` : ''}`;
  const emQue = filtro.ano ? 'por mês' : 'por ano';

  const doPaciente: FiltroPlanilha = pid ? { pacienteId: pid } : {};
  const doPeriodo: FiltroPlanilha = {
    ...doPaciente,
    ...(filtro.ano ? { ano: filtro.ano } : {}),
    ...(filtro.mes ? mesesPedido(filtro.mes) : {}),
  };

  const legendaPrevisao = (realizado: ReactNode, nome: string, comparar: boolean) => (
    <Legenda
      itens={[
        { nome, marca: realizado },
        ...(comparar && filtro.comparar
          ? [{ nome: `${Number(filtro.ano) - 1}`, marca: marcaLinha('var(--texto-fraco)', '1 4') }]
          : []),
        ...(filtro.ano === anoAtual
          ? CENARIOS.map((c) => ({ nome: c.nome, marca: marcaLinha(c.cor, c.traco) }))
          : []),
      ]}
    />
  );
  const semAno = (
    <p className="m-0 text-sm text-texto-suave">
      Escolha um ano no filtro para ver mês a mês e a previsão.
    </p>
  );
  const previsaoDoAno = useMemo(() => {
    const p = previsoes.receita;
    if (!p) return null;
    let realizado = 0;
    for (const m of historico)
      if (m.chave.startsWith(anoAtual) && m.chave < mesHoje) realizado += m.faturadoCentavos;
    const total = { pior: realizado, medio: realizado, melhor: realizado };
    for (const [k, c0] of p.meses) {
      const c =
        k === mesHoje
          ? mesCorrenteSomado(c0, porMes.get(k)?.faturadoCentavos ?? 0, hoje, p.faltaNoMes)
          : c0;
      total.pior += c.pior;
      total.medio += c.medio;
      total.melhor += c.melhor;
    }
    return total;
  }, [previsoes.receita, historico, anoAtual, mesHoje, porMes, hoje]);

  const emRisco = riscos.filter((r) => r.nivel === 'alto' || r.nivel === 'medio');
  const pararam = riscos.filter((r) => r.nivel === 'saiu');
  const taxaSaida = (() => {
    const base = fluxo.reduce((t, f) => t + f.ativosNoInicio, 0);
    return base ? fluxo.reduce((t, f) => t + f.saidas, 0) / base : null;
  })();

  const num = (
    id: IdWidget,
    valor: string | number,
    extra: Partial<Parameters<typeof Numero>[0]> = {},
  ) => (
    <Numero
      rotulo={WIDGETS[id].nome}
      valor={valor}
      delta={delta(id)}
      detalhe={periodo}
      baixar={() => planilha.baixar('sessoes', doPeriodo)}
      {...extra}
    />
  );

  const conteudo: Record<IdWidget, () => ReactNode> = {
    recebido: () =>
      num('recebido', formatarReais(n.recebidoCentavos), {
        baixar: () => planilha.baixar('sessoes', { ...doPeriodo, situacao: 'recebido' }),
      }),
    aReceber: () =>
      num('aReceber', formatarReais(n.aReceberCentavos), {
        rotulo: `A receber · ${n.sessoesAReceber} ${n.sessoesAReceber === 1 ? 'sessão' : 'sessões'}`,
        baixar: () => planilha.baixar('sessoes', { ...doPeriodo, situacao: 'a_receber' }),
        ...(n.aReceberCentavos ? { tom: 'perigo' as const } : {}),
      }),
    faturado: () => num('faturado', formatarReais(n.faturadoCentavos)),
    sessoes: () =>
      num('sessoes', n.sessoes, { baixar: () => planilha.baixar('sessoes', doPeriodo) }),
    ticket: () =>
      num('ticket', n.ticketMedioCentavos === null ? '–' : formatarReais(n.ticketMedioCentavos)),
    presenca: () => num('presenca', porcento(n.presenca)),
    ativos: () => (
      <Numero
        rotulo="Pacientes ativos"
        valor={doPacienteFiltro.filter((p) => p.status === 'ativo').length}
        detalhe="hoje"
        baixar={() => planilha.baixar('pacientes', { ...doPaciente, status: 'ativo' })}
      />
    ),
    pacientes: () => (
      <Numero
        rotulo="Pacientes"
        valor={doPacienteFiltro.length}
        detalhe="cadastrados (todos os anos)"
        baixar={() => planilha.baixar('pacientes', doPaciente)}
      />
    ),
    atendidos: () => num('atendidos', n.atendidos),
    novos: () => num('novos', n.novos),
    saidas: () => num('saidas', n.saidas),
    faltas: () => num('faltas', n.faltas),
    sessoesPorPaciente: () => num('sessoesPorPaciente', decimal(n.sessoesPorPaciente)),
    inadimplencia: () => num('inadimplencia', porcento(n.inadimplencia)),
    previsaoAno: () => (
      <Numero
        rotulo={`Previsão de ${anoAtual}`}
        valor={previsaoDoAno ? reais(previsaoDoAno.medio) : '–'}
        detalhe={
          previsaoDoAno
            ? `de ${reaisCurtos(previsaoDoAno.pior)} a ${reaisCurtos(previsaoDoAno.melhor)} (faturado)`
            : 'precisa de 3 meses de histórico'
        }
      />
    ),
    emRisco: () => (
      <Numero
        rotulo="Em risco de abandono"
        valor={emRisco.length}
        detalhe={`hoje · ${pararam.length} pararam de vir`}
        {...(emRisco.length ? { tom: 'perigo' as const } : {})}
      />
    ),
    tempoTerapia: () => {
      const t = tempoMedioEmTerapia(doPacienteFiltro, hoje);
      return (
        <Numero
          rotulo="Tempo médio em terapia"
          valor={t === null ? '–' : `${decimal(t)} ${t >= 1.95 ? 'meses' : 'mês'}`}
          detalhe="de quem já saiu"
        />
      );
    },
    aniversariantes: () => {
      const mm = hoje.slice(5, 7);
      const doMes = doPacienteFiltro.filter(
        (p) => p.status === 'ativo' && p.nascimento?.slice(5, 7) === mm,
      );
      return (
        <Numero rotulo="Aniversários do mês" valor={doMes.length} detalhe={MESES[Number(mm) - 1]} />
      );
    },

    receita: () => {
      const pontos = mensal((m) => m?.faturadoCentavos ?? 0, previsoes.receita, {
        pago: (m) => m?.recebidoCentavos ?? 0,
        somarMesCorrente: previsoes.receita?.faltaNoMes ?? 0,
      });
      return (
        <Cartao
          titulo="Receita mensal e previsão"
          baixar={
            pontos
              ? () => baixarMensal('receita-mensal', 'Faturado', pontos, celulaReais)
              : undefined
          }
          sub={`Faturado (barra clara) e pago (barra forte) ${filtro.ano ? `em ${filtro.ano}` : ''}${paciente ? ` · ${paciente.nome}` : ''}`}
          {...(filtro.ano === anoAtual && previsaoDoAno
            ? {
                destaque: (
                  <Destaque
                    valor={reais(previsaoDoAno.medio)}
                    rotulo="previsto no ano (cenário médio)"
                  />
                ),
              }
            : {})}
        >
          {pontos ? (
            <>
              <GraficoMensal
                titulo="Receita mensal"
                tipo="barras"
                pontos={pontos}
                formatar={reais}
                formatarEixo={reaisCurtos}
                rotuloComparado={String(Number(filtro.ano) - 1)}
              />
              <Legenda
                itens={[
                  { nome: 'Pago', marca: marcaBarra('var(--primaria)') },
                  { nome: 'Faturado', marca: marcaBarra('var(--primaria)', 0.35) },
                  ...(filtro.comparar
                    ? [
                        {
                          nome: `Faturado em ${Number(filtro.ano) - 1}`,
                          marca: marcaLinha('var(--texto-fraco)', '1 4'),
                        },
                      ]
                    : []),
                  ...(filtro.ano === anoAtual
                    ? CENARIOS.map((c) => ({ nome: c.nome, marca: marcaLinha(c.cor, c.traco) }))
                    : []),
                ]}
              />
              {filtro.ano === anoAtual && !previsoes.receita && (
                <p className="m-0 text-xs text-texto-suave">
                  A previsão aparece com 3 meses completos de histórico.
                </p>
              )}
              {filtro.ano === anoAtual && previsoes.receita && (
                <p className="m-0 text-xs text-texto-suave">
                  Previsão por dia de atendimento
                  {agenda ? ` (${nomeDosDias(agenda.dias)})` : ''}, sem os feriados nacionais
                  {previsoes.receita.feriadosNoResto
                    ? ` (${previsoes.receita.feriadosNoResto} até dezembro)`
                    : ''}
                  .
                  {agenda
                    ? ` Nenhum cenário passa da agenda cheia: até ${agenda.sessoesPorDia} sessões e R$ ${reaisCurtos(agenda.faturadoPorDia)} por dia, o dia mais cheio comum do último ano.`
                    : ''}
                </p>
              )}
            </>
          ) : (
            semAno
          )}
        </Cartao>
      );
    },
    ticketMensal: () => {
      const pontos = mensal((m) => m?.ticketMedioCentavos ?? null, previsoes.ticket);
      return (
        <Cartao
          titulo="Ticket médio mensal"
          sub="Valor médio pago por sessão"
          baixar={
            pontos
              ? () => baixarMensal('ticket-medio', 'Ticket médio', pontos, celulaReais)
              : undefined
          }
          destaque={
            <Destaque
              valor={n.ticketMedioCentavos === null ? '–' : reais(n.ticketMedioCentavos)}
              rotulo={periodo}
            />
          }
        >
          {pontos ? (
            <>
              <GraficoMensal
                titulo="Ticket médio mensal"
                tipo="linha"
                pontos={pontos}
                formatar={reais}
                formatarEixo={(c) => `R$ ${Math.round(c / 100)}`}
                rotuloComparado={String(Number(filtro.ano) - 1)}
              />
              {legendaPrevisao(marcaLinha('var(--primaria)'), 'Realizado', true)}
            </>
          ) : (
            semAno
          )}
        </Cartao>
      );
    },
    presencaMensal: () => {
      const pontos = mensal((m) => m?.presenca ?? null, previsoes.presenca);
      return (
        <Cartao
          titulo="Presença dos pacientes"
          sub="Presenças sobre as sessões com presença marcada"
          baixar={
            pontos ? () => baixarMensal('presenca', 'Presença', pontos, celulaTaxa) : undefined
          }
          destaque={<Destaque valor={porcento(n.presenca)} rotulo={periodo} />}
        >
          {pontos ? (
            <>
              <GraficoMensal
                titulo="Presença mensal"
                tipo="linha"
                pontos={pontos}
                formatar={(v) => porcento(v)}
                formatarEixo={(v) => `${Math.round(v * 100)}%`}
                rotuloComparado={String(Number(filtro.ano) - 1)}
              />
              {legendaPrevisao(marcaLinha('var(--primaria)'), 'Realizada', true)}
            </>
          ) : (
            semAno
          )}
        </Cartao>
      );
    },
    atencao: () => (
      <Cartao titulo="Atenção" sub="Aniversários nos próximos 15 dias e quem está devendo">
        <h3 className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
          Aniversários
        </h3>
        {aniversarios.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">Nenhum nos próximos 15 dias.</p>
        ) : (
          <ul aria-label="Aniversários" className="m-0 flex list-none flex-col p-0">
            {aniversarios.slice(0, 5).map((a) => (
              <li key={a.id} className="border-b border-borda-suave last:border-0">
                <Link
                  to="/pacientes/$id"
                  params={{ id: a.id }}
                  className="flex min-h-10 items-center gap-2 py-1.5 text-sm text-texto no-underline hover:text-primaria"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {a.nome}
                    <span className="block text-xs text-texto-suave">faz {a.idade} anos</span>
                  </span>
                  <span className="rounded-full bg-info-fundo px-2 py-0.5 text-xs font-semibold text-info">
                    {a.emDias === 0
                      ? 'hoje'
                      : a.emDias === 1
                        ? 'amanhã'
                        : `${a.data.slice(8, 10)}/${a.data.slice(5, 7)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <h3 className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
          Devendo
        </h3>
        {devedoresHoje.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">Ninguém com sessão a receber.</p>
        ) : (
          <ul aria-label="Devendo" className="m-0 flex list-none flex-col p-0">
            {devedoresHoje.slice(0, 5).map((d) => (
              <li key={d.id} className="border-b border-borda-suave last:border-0">
                <Link
                  to="/pacientes/$id"
                  params={{ id: d.id }}
                  className="flex min-h-10 items-center gap-2 py-1.5 text-sm text-texto no-underline hover:text-primaria"
                >
                  <span className="min-w-0 flex-1 truncate">
                    {d.nome}
                    <span className="block text-xs text-texto-suave">
                      {d.sessoes} {d.sessoes === 1 ? 'sessão' : 'sessões'}
                    </span>
                  </span>
                  <span className="font-semibold text-perigo tabular-nums">
                    {formatarReais(d.centavos)}
                  </span>
                </Link>
              </li>
            ))}
            {devedoresHoje.length > 5 && (
              <li className="pt-1.5 text-xs text-texto-suave">
                e mais {devedoresHoje.length - 5}: total{' '}
                {formatarReais(devedoresHoje.reduce((t, d) => t + d.centavos, 0))} (lista completa
                no Financeiro)
              </li>
            )}
          </ul>
        )}
      </Cartao>
    ),
    risco: () => (
      <Cartao
        titulo="Risco de abandono"
        sub="Pacientes ativos com sinais de que podem parar"
        baixar={() =>
          baixarTabela(
            'risco-de-abandono',
            ['Paciente', 'Código', 'Nível', 'Dias sem vir', 'Ritmo (dias)', 'Sinais'],
            riscos.map((r) => [
              r.nome,
              r.codigo,
              NOME_NIVEL[r.nivel],
              r.diasSemVir,
              r.ritmo,
              r.sinais.join('; '),
            ]),
          )
        }
        destaque={<Destaque valor={String(emRisco.length)} rotulo="em risco alto ou médio" />}
      >
        {riscos.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">
            Nenhum paciente ativo com sinal de abandono.
          </p>
        ) : (
          <ul aria-label="Pacientes em risco" className="m-0 flex list-none flex-col p-0">
            {riscos
              .filter((r) => r.nivel !== 'saiu')
              .slice(0, 6)
              .map((r) => (
                <li key={r.id} className="border-b border-borda-suave last:border-0">
                  <Link
                    to="/pacientes/$id"
                    params={{ id: r.id }}
                    className="flex min-h-12 items-start gap-2 py-2 text-sm text-texto no-underline hover:text-primaria"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.nome}</span>
                      <span className="flex flex-wrap gap-1 pt-1">
                        {r.sinais.map((s) => (
                          <span
                            key={s}
                            className="rounded-full bg-superficie px-2 py-0.5 text-xs text-texto-suave"
                          >
                            {s}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className={`shrink-0 text-xs font-semibold ${COR_NIVEL[r.nivel]}`}>
                      {NOME_NIVEL[r.nivel]}
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        )}
        {pararam.length > 0 && (
          <p className="m-0 text-xs text-texto-suave">
            {pararam.length}{' '}
            {pararam.length === 1 ? 'paciente ativo parou' : 'pacientes ativos pararam'} de vir
            (mais de 60 dias, ou 3 vezes o ritmo, sem sessão):{' '}
            {pararam
              .slice(0, 3)
              .map((r) => r.nome)
              .join(', ')}
            {pararam.length > 3 ? '…' : ''}. Vale marcar como inativo ou alta.
          </p>
        )}
        <dl className="m-0 mt-auto grid grid-cols-3 gap-2 border-t border-borda-suave pt-3">
          <div>
            <dt className="text-xs text-texto-suave">saem por mês</dt>
            <dd className="m-0 font-bold tabular-nums">{porcento(taxaSaida)}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">tempo médio em terapia</dt>
            <dd className="m-0 font-bold tabular-nums">
              {(() => {
                const t = tempoMedioEmTerapia(doPacienteFiltro, hoje);
                return t === null ? '–' : `${decimal(t)} meses`;
              })()}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">receita mensal em risco</dt>
            <dd className="m-0 font-bold tabular-nums">
              {reais(emRisco.reduce((t, r) => t + r.mensalCentavos, 0))}
            </dd>
          </div>
        </dl>
      </Cartao>
    ),
    nuvem: () => (
      <Cartao
        titulo="Palavras mais frequentes"
        sub={`Nas evoluções (${sobre})`}
        baixar={
          palavras
            ? () =>
                baixarTabela(
                  'palavras',
                  ['Palavra', 'Sessões'],
                  palavras.map((p) => [p.palavra, p.sessoes]),
                )
            : undefined
        }
      >
        {palavras === undefined ? (
          <p className="m-0 text-sm text-texto-suave">Contando…</p>
        ) : (
          <NuvemBonita palavras={palavras} />
        )}
        <p className="m-0 text-xs text-texto-fraco">
          Cada palavra conta uma vez por sessão. Palavras comuns ("que", "para") ficam de fora;
          outras podem ser ignoradas em Configurações.
        </p>
      </Cartao>
    ),
    entradasSaidas: () => (
      <Cartao
        titulo="Entradas e saídas"
        sub={filtro.ano ? `${periodo}, mês a mês` : 'últimos 12 meses'}
        baixar={() =>
          baixarTabela(
            'entradas-e-saidas',
            ['Mês', 'Novos', 'Saíram', 'Ativos no início do mês'],
            fluxo.map((f) => [
              `${MESES[Number(f.chave.slice(5, 7)) - 1]} de ${f.chave.slice(0, 4)}`,
              f.novos,
              f.saidas,
              f.ativosNoInicio,
            ]),
          )
        }
      >
        <ColunasPares
          rotulo="Entradas e saídas"
          nomes={['Novos', 'Saíram']}
          pontos={fluxo.map((f) => ({
            curto: MESES[Number(f.chave.slice(5, 7)) - 1]?.slice(0, 3) ?? f.chave,
            longo: `${MESES[Number(f.chave.slice(5, 7)) - 1]} de ${f.chave.slice(0, 4)}`,
            a: f.novos,
            b: f.saidas,
          }))}
        />
      </Cartao>
    ),
    horarios: () => (
      <Cartao
        titulo="Dias e horários"
        sub={`Sessões por hora de início (${sobre})`}
        baixar={() =>
          baixarTabela(
            'dias-e-horarios',
            ['Dia', 'Hora', 'Sessões', 'Faltas'],
            mapaDeHorarios(sessoesPeriodo).map((c) => [
              DIAS_SEMANA[c.dia],
              `${String(c.hora).padStart(2, '0')}:00`,
              c.sessoes,
              c.faltas,
            ]),
          )
        }
      >
        <MapaDeCalor celulas={mapaDeHorarios(sessoesPeriodo)} />
      </Cartao>
    ),
    idades: () => {
      const ids = new Set(sessoesPeriodo.map((s) => s.pacienteId));
      const f = faixasEtarias(pacientes, ids, hoje);
      const total = f.reduce((t, x) => t + x.pacientes, 0);
      return (
        <Cartao
          titulo="Faixa etária"
          sub={`Pacientes atendidos (${sobre}) com nascimento confirmado`}
          baixar={() =>
            baixarTabela(
              'faixa-etaria',
              ['Faixa', 'Pacientes'],
              f.map((x) => [x.faixa, x.pacientes]),
            )
          }
        >
          {total === 0 ? (
            <p className="m-0 text-sm text-texto-suave">
              Nenhum paciente atendido com data de nascimento.
            </p>
          ) : (
            <BarrasDeitadas
              rotulo="Faixa etária"
              itens={f.map((x) => ({
                nome: x.faixa,
                valor: x.pacientes,
                dica: `${x.pacientes} pacientes`,
              }))}
              formatar={(v) => `${Math.round((v / total) * 100)}%`}
            />
          )}
        </Cartao>
      );
    },
    concentracao: () => {
      const c = concentracao(doPacienteFiltro, noFiltro, 10);
      return (
        <Cartao
          titulo="Maiores pacientes"
          sub={`Parte do faturado (${periodo}) que vem dos 10 maiores`}
          baixar={() =>
            baixarTabela(
              'maiores-pacientes',
              ['Paciente', 'Faturado'],
              c.maiores.map((m) => [m.nome, celulaReais(m.centavos)]),
            )
          }
          destaque={<Destaque valor={porcento(c.parte)} rotulo="do faturado" />}
        >
          <BarrasDeitadas
            rotulo="Maiores pacientes"
            itens={c.maiores.slice(0, 5).map((m) => ({ nome: m.nome, valor: m.centavos }))}
            formatar={reaisCurtos}
          />
        </Cartao>
      );
    },
    graficoSessoes: () => (
      <Cartao
        titulo={`Sessões ${emQue}`}
        baixar={() =>
          baixarTabela(
            'sessoes',
            ['Período', 'Sessões'],
            serieSessoes.map((p) => [p.longo, p.sessoes]),
          )
        }
      >
        <Colunas
          titulo={`Sessões ${emQue}`}
          pontos={serieSessoes.map((p) => ({ ...p, valor: p.sessoes }))}
          formatar={(v) => `${v} ${v === 1 ? 'sessão' : 'sessões'}`}
          formatarEixo={(v) => String(v)}
        />
      </Cartao>
    ),
    devedores: () => (
      <Cartao
        titulo={`Quem está devendo (${periodo})`}
        baixar={() =>
          baixarTabela(
            'quem-esta-devendo',
            ['Paciente', 'Sessões em aberto', 'Valor'],
            devedores.map((d) => [d.nome, d.sessoes, celulaReais(d.centavos)]),
          )
        }
      >
        {devedores.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">Ninguém com sessão a receber.</p>
        ) : (
          <ul aria-label="Quem está devendo" className="m-0 flex list-none flex-col p-0">
            {devedores.slice(0, 6).map((d) => (
              <li key={d.id} className="border-b border-borda-suave last:border-0">
                <Link
                  to="/pacientes/$id"
                  params={{ id: d.id }}
                  className="flex min-h-10 items-center gap-2 py-1.5 text-sm text-texto no-underline hover:text-primaria"
                >
                  <span className="min-w-0 flex-1 truncate">{d.nome}</span>
                  <span className="text-xs text-texto-suave">
                    {d.sessoes} {d.sessoes === 1 ? 'sessão' : 'sessões'}
                  </span>
                  <span className="font-semibold text-perigo tabular-nums">
                    {formatarReais(d.centavos)}
                  </span>
                </Link>
              </li>
            ))}
            {devedores.length > 6 && (
              <li className="pt-1.5 text-xs text-texto-suave">
                e mais {devedores.length - 6} (lista completa no Financeiro)
              </li>
            )}
          </ul>
        )}
      </Cartao>
    ),
  };

  const visiveis = arrumacao.filter((w) => w.visivel);
  const escondidos = arrumacao.filter((w) => !w.visivel);
  const remover = (id: IdWidget) =>
    guardar(arrumacao.map((w) => (w.id === id ? { ...w, visivel: false } : w)));
  /** Adicionar põe o widget visível no fim do painel, onde a psicóloga vai procurar. */
  const adicionar = (id: IdWidget) =>
    guardar([...arrumacao.filter((w) => w.id !== id), { id, visivel: true }]);
  const numeros = visiveis.filter((w) => WIDGETS[w.id].tamanho === 'numero');
  const blocos = visiveis.filter((w) => WIDGETS[w.id].tamanho !== 'numero');
  /** Para pôr um widget logo depois de outro: antes do que vem em seguida no painel. */
  const depoisDe = (w: (typeof visiveis)[number] | undefined) =>
    w ? (visiveis[visiveis.indexOf(w) + 1]?.id ?? null) : null;
  const widget = (w: (typeof visiveis)[number], grupo: typeof visiveis) => {
    const i = grupo.indexOf(w);
    const alvo = arraste && arraste.antesDe === w.id && arraste.id !== w.id;
    const numero = WIDGETS[w.id].tamanho === 'numero';
    const largura = redimensionando?.id === w.id ? redimensionando.largura : larguraDe(w);
    const passo = LARGURAS.indexOf(largura);
    return (
      // biome-ignore lint/a11y/useSemanticElements: um widget do painel, não um formulário
      <div
        key={w.id}
        data-widget={w.id}
        aria-label={WIDGETS[w.id].nome}
        role="group"
        className={`relative flex flex-col ${numero ? '' : COLUNAS[largura]} ${
          arraste?.id === w.id ? 'opacity-50' : ''
        } ${alvo ? 'outline-2 outline-offset-4 outline-primaria' : ''}`}
      >
        {arrumando && (
          <div className="mb-1.5 flex items-center gap-0.5">
            <button
              type="button"
              aria-label={`Arrastar ${WIDGETS[w.id].nome}`}
              onPointerDown={(e) => iniciar(e, w.id)}
              className="flex size-8 cursor-grab touch-none items-center justify-center rounded-ui text-texto-suave hover:bg-superficie"
            >
              <GripVertical size={16} aria-hidden />
            </button>
            <span className="min-w-0 flex-1 truncate text-xs font-medium">
              {WIDGETS[w.id].tamanho === 'numero' ? '' : WIDGETS[w.id].nome}
            </span>
            <button
              type="button"
              aria-label={`Mover ${WIDGETS[w.id].nome} para antes`}
              disabled={i === 0}
              onClick={() => guardar(moverWidget(arrumacao, w.id, grupo[i - 1]?.id ?? null))}
              className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Mover ${WIDGETS[w.id].nome} para depois`}
              disabled={i === grupo.length - 1}
              onClick={() => guardar(moverWidget(arrumacao, w.id, depoisDe(grupo[i + 1])))}
              className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
            >
              <ChevronRight size={16} aria-hidden />
            </button>
            {!numero && (
              <>
                <button
                  type="button"
                  aria-label={`Diminuir ${WIDGETS[w.id].nome}`}
                  title="Mais estreito"
                  disabled={passo === 0}
                  onClick={() =>
                    guardar(mudarLargura(arrumacao, w.id, LARGURAS[passo - 1] ?? largura))
                  }
                  className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
                >
                  <Shrink size={15} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label={`Aumentar ${WIDGETS[w.id].nome}`}
                  title="Mais largo"
                  disabled={passo === LARGURAS.length - 1}
                  onClick={() =>
                    guardar(mudarLargura(arrumacao, w.id, LARGURAS[passo + 1] ?? largura))
                  }
                  className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
                >
                  <Expand size={15} aria-hidden />
                </button>
              </>
            )}
            <button
              type="button"
              aria-label={`Remover ${WIDGETS[w.id].nome}`}
              onClick={() => remover(w.id)}
              className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-perigo-fundo hover:text-perigo"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}
        <div className="min-h-0 flex-1">{conteudo[w.id]()}</div>
        {arrumando && !numero && (
          // Puxar para os lados muda a largura (os botões acima fazem o mesmo, um passo por vez).
          <button
            type="button"
            aria-label={`Redimensionar ${WIDGETS[w.id].nome}`}
            title="Puxe para os lados para mudar a largura"
            onPointerDown={(e) => redimensionar(e, w.id)}
            className="absolute top-1/2 -right-2.5 flex h-14 w-3.5 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-full border border-borda bg-superficie-elevada text-texto-fraco shadow-ui hover:border-primaria hover:text-primaria"
          >
            <GripVertical size={12} aria-hidden />
          </button>
        )}
      </div>
    );
  };
  const select = 'h-10 min-w-0 rounded-ui border border-borda bg-superficie px-2 text-sm';
  const nomeAnterior = filtro.mes
    ? filtro.mes[0] === 'T'
      ? 'Trimestre anterior'
      : filtro.mes[0] === 'S'
        ? 'Semestre anterior'
        : 'Mês anterior'
    : 'Ano anterior (até o mesmo dia)';

  return (
    <>
      <Cabecalho
        titulo={titulo}
        acao={
          <div className="flex gap-2">
            <Botao onClick={() => setAdicionando(!adicionando)} aria-expanded={adicionando}>
              <Plus size={16} aria-hidden />
              Adicionar
            </Botao>
            <Botao
              variante={arrumando ? 'primaria' : 'secundaria'}
              aria-pressed={arrumando}
              onClick={() => setArrumando(!arrumando)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              {arrumando ? 'Pronto' : 'Arrumar'}
            </Botao>
          </div>
        }
      >
        <fieldset
          aria-label="Filtro do painel"
          className="m-0 grid grid-cols-2 gap-2 border-0 p-0 sm:grid-cols-[auto_auto_minmax(0,1fr)_auto]"
        >
          <select
            aria-label="Ano"
            value={filtro.ano ?? ''}
            onChange={(e) => setFiltro({ ...filtro, ano: e.target.value || null })}
            className={select}
          >
            <option value="">Todos os anos</option>
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
          <select
            aria-label="Mês"
            value={filtro.mes ?? ''}
            onChange={(e) => setFiltro({ ...filtro, mes: e.target.value || null })}
            className={select}
          >
            <option value="">{filtro.ano ? 'O ano todo' : 'Todos os meses'}</option>
            <optgroup label="Meses">
              {MESES.map((m, i) => (
                <option key={m} value={String(i + 1).padStart(2, '0')}>
                  {m.charAt(0).toUpperCase() + m.slice(1)}
                </option>
              ))}
            </optgroup>
            <optgroup label="Trimestres e semestres">
              {PARTES.map((p) => (
                <option key={p.valor} value={p.valor}>
                  {p.nome.charAt(0).toUpperCase() + p.nome.slice(1)}
                </option>
              ))}
            </optgroup>
          </select>
          <select
            aria-label="Paciente"
            value={filtro.pacienteId ?? ''}
            onChange={(e) => setFiltro({ ...filtro, pacienteId: e.target.value || null })}
            className={`${select} col-span-2 sm:col-span-1`}
          >
            <option value="">Todos os pacientes</option>
            {ordenados.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} ({p.codigo})
              </option>
            ))}
          </select>
          <select
            aria-label="Comparar com"
            value={filtro.comparar ?? ''}
            disabled={!filtro.ano}
            title={filtro.ano ? undefined : 'Escolha um ano para comparar'}
            onChange={(e) =>
              setFiltro({ ...filtro, comparar: (e.target.value || null) as Comparar })
            }
            className={`${select} col-span-2 sm:col-span-1 disabled:opacity-50`}
          >
            <option value="">Sem comparação</option>
            <option value="anterior">Comparar: {nomeAnterior.toLowerCase()}</option>
            {filtro.mes && (
              <option value="ano_anterior">Comparar: mesmo período do ano anterior</option>
            )}
          </select>
        </fieldset>
        {comp && (
          <p className="m-0 text-xs text-texto-suave">
            {comp.cortado
              ? `Comparando até hoje com o mesmo trecho do período comparado (${comp.rotulo}), para a conta ser justa.`
              : `Comparando com ${comp.rotulo}.`}
          </p>
        )}
      </Cabecalho>

      {planilha.aviso}

      {adicionando && (
        <section
          aria-label="Adicionar ao painel"
          className="flex flex-col gap-3 border-b border-borda px-4 py-4"
        >
          <div className="flex items-center gap-2">
            <h2 className="m-0 flex-1 text-[15px] font-semibold">Adicionar ao painel</h2>
            <button
              type="button"
              aria-label="Fechar"
              onClick={() => setAdicionando(false)}
              className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
          {escondidos.length === 0 ? (
            <p className="m-0 text-sm text-texto-suave">Tudo o que existe já está no painel.</p>
          ) : (
            (['Números', 'Gráficos e listas'] as const).map((grupo) => {
              const itens = escondidos.filter(
                (w) => (WIDGETS[w.id].tamanho === 'numero') === (grupo === 'Números'),
              );
              if (!itens.length) return null;
              return (
                <div key={grupo} className="flex flex-col gap-2">
                  <h3 className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
                    {grupo}
                  </h3>
                  <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
                    {itens.map((w) => (
                      <li key={w.id}>
                        <button
                          type="button"
                          onClick={() => adicionar(w.id)}
                          aria-label={`Adicionar ${WIDGETS[w.id].nome}`}
                          className="flex h-full w-full items-start gap-3 rounded-2xl border border-borda bg-superficie-elevada p-3 text-left hover:border-primaria"
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-ui bg-info-fundo text-info">
                            <Plus size={16} aria-hidden />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">
                              {WIDGETS[w.id].nome}
                            </span>
                            <span className="block text-xs text-texto-suave">
                              {WIDGETS[w.id].descricao}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
          <Botao variante="fantasma" className="w-fit" onClick={() => guardar(ARRUMACAO_PADRAO)}>
            <RotateCcw size={16} aria-hidden />
            Voltar ao painel padrão
          </Botao>
        </section>
      )}

      {arrumando && (
        <p className="m-0 px-4 pt-3 text-xs text-texto-suave" role="status">
          Arraste pela alça para mudar a ordem, ou use as setas. O X tira do painel (volta em
          Adicionar). A arrumação vale também nos outros aparelhos.
        </p>
      )}

      {/* A largura que conta é a do painel, não a da tela: no computador ele também aparece
          ao lado da lista de pacientes, mais estreito. */}
      <section
        aria-label="Painel do consultório"
        aria-busy={!carregado}
        className="@container flex flex-col gap-3 px-4 pt-4 pb-6"
      >
        {/* Antes da lista chegar do banco, os números seriam zero: melhor dizer que está contando. */}
        {!carregado && (
          <p className="m-0 text-sm text-texto-suave" role="status">
            Contando os números do consultório…
          </p>
        )}
        {/* Os números ficam sempre numa linha só (pedido do Bruno): o que não cabe desliza para o lado. */}
        {carregado && numeros.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário
          <div
            role="group"
            aria-label="Números principais"
            className="-mx-4 grid snap-x auto-cols-[minmax(9.75rem,1fr)] grid-flow-col items-stretch gap-3 overflow-x-auto scroll-px-4 px-4 pb-1 [&>*]:min-w-0 [&>*]:snap-start"
          >
            {numeros.map((w) => widget(w, numeros))}
          </div>
        )}
        {carregado && blocos.length > 0 && (
          <div className="grid grid-flow-row-dense grid-cols-2 items-stretch gap-3 @2xl:grid-cols-4 @6xl:grid-cols-6 [&>*]:min-w-0">
            {blocos.map((w) => widget(w, blocos))}
          </div>
        )}
        {carregado && visiveis.length === 0 && (
          <p className="m-0 text-sm text-texto-suave">
            O painel está vazio. Toque em Adicionar para escolher o que mostrar.
          </p>
        )}
      </section>
    </>
  );
}

/** Mês, trimestre ou semestre para as consultas do banco (planilhas e nuvem): mês de…até. */
function mesesPedido(parte: string): { mes: string; mesAte?: string } {
  if (parte[0] !== 'T' && parte[0] !== 'S') return { mes: parte };
  const n = Number(parte.slice(1));
  const [m1, m2] = parte[0] === 'T' ? [n * 3 - 2, n * 3] : [n * 6 - 5, n * 6];
  return { mes: String(m1).padStart(2, '0'), mesAte: String(m2).padStart(2, '0') };
}
