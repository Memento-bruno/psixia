// Painel do consultório. Fase 5: widgets que a psicóloga arruma e um filtro só (ano, mês e
// paciente) valendo para todos. Redesign (2026-10-23, pedido do Bruno): mais números, comparação
// com o período anterior ou o mesmo período do ano anterior (até o mesmo dia), receita, ticket e
// presença com previsão em três cenários, risco de abandono, aniversários e devedores, nuvem nova,
// entradas e saídas, horários, faixa etária, e adicionar/remover widgets. As contas ficam em
// app/painel.ts e app/analises.ts; a arrumação sincroniza (tabela paineis).
import { formatarReais, hojeLocal } from '@psixia/core';
import { Botao, estiloBotao, Info } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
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
  comparacao,
  concentracao,
  DIAS_SEMANA,
  explicarPrevisao,
  faixasEtarias,
  fluxoMensal,
  historicoMensal,
  type Indicadores,
  indicadores,
  mapaDeHorarios,
  mesCorrenteSomado,
  mesesDaParte,
  noIntervalo,
  PARTES,
  prever,
  riscoDeAbandono,
  saidasNoPeriodo,
  somarMeses,
  taxaDeSaida,
  tempoMedioEmTerapia,
  variacao,
} from '../app/analises';
import { agendaDoConsultorio, carteiraAtual, nomeDosDias, preverReceita } from '../app/capacidade';
import { custoAquisicao, custoDoPeriodo } from '../app/custoAquisicao';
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
import type { FiltroPlanilha } from '../banco/exportar';
import {
  baixarMensal,
  baixarTabela,
  Cartao,
  celulaReais,
  celulaTaxa,
  type Delta,
  Destaque,
  decimal,
  Numero,
  porcento,
  reais,
  reaisCurtos,
  textoDelta,
} from './Blocos';
import { LinhaDoDia, PedemAtencao, ProximaSessao, ReguaDoDia } from './DiaDeHoje';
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
import { LembretesConformidade } from './LembretesConformidade';
import { usePlanilha } from './Planilhas';

const CHAVE_FILTRO = 'psixia.painel.filtro';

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
    // O painel não filtra mais por paciente (pedido do Bruno, 2026-10-23): a ficha mostra isso.
    return v && 'ano' in v ? { comparar: 'anterior', ...v, pacienteId: null } : padrao;
  } catch {
    return padrao;
  }
}

/** Colunas de cada largura: 6 no painel largo, 4 no médio e 2 no estreito (aí tudo ocupa a linha). */
const COLUNAS: Record<Largura, string> = {
  2: 'col-span-2',
  3: 'col-span-2 @6xl:col-span-3',
  4: 'col-span-full @6xl:col-span-4',
  6: 'col-span-full',
};

/**
 * Lista longa dentro de um cartão pequeno: rola por dentro em vez de esticar o cartão. Quando o
 * cartão está empilhado ao lado de um gráfico grande (classe `pilha`, no painel largo), a lista
 * ocupa a altura que sobrar e não conta na altura da linha: quem manda é o gráfico.
 */
function ListaQueRola({ children }: { children: ReactNode }) {
  return (
    <div className="relative max-h-64 min-h-0 flex-1 overflow-y-auto @6xl:in-[.pilha]:max-h-none @6xl:in-[.pilha]:min-h-28 @6xl:in-[.pilha]:flex-1 @6xl:in-[.pilha]:overflow-visible">
      <div className="@6xl:in-[.pilha]:absolute @6xl:in-[.pilha]:inset-0 @6xl:in-[.pilha]:overflow-y-auto">
        {children}
      </div>
    </div>
  );
}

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
      valor: (i: Indicadores & { saidas: number; custo: number }) => number | null;
      tipo: 'quantidade' | 'taxa';
      subirEBom: boolean;
    }
  >
> = {
  recebido: { valor: (i) => i.recebidoCentavos, tipo: 'quantidade', subirEBom: true },
  faturado: { valor: (i) => i.faturadoCentavos, tipo: 'quantidade', subirEBom: true },
  custoAquisicao: { valor: (i) => i.custo, tipo: 'quantidade', subirEBom: false },
  liquido: { valor: (i) => i.faturadoCentavos - i.custo, tipo: 'quantidade', subirEBom: true },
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

const NOME_NIVEL = { saiu: 'Parou de vir', alto: 'Alto', medio: 'Médio', baixo: 'Baixo' } as const;
const COR_NIVEL = {
  saiu: 'text-texto-suave',
  alto: 'text-perigo',
  medio: 'text-aviso',
  baixo: 'text-texto-suave',
} as const;

export function Painel({ titulo = 'Início' }: { titulo?: string }) {
  const { pacientes, carregado, atendimento } = useSessao();
  const convenios = atendimento.convenios;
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
    // O ano que vem também, para ver a previsão dos 12 meses à frente.
    a.add(String(Number(hoje.slice(0, 4)) + 1));
    if (filtro.ano) a.add(filtro.ano);
    return [...a].sort().reverse() as string[];
  }, [pacientes, hoje, filtro.ano]);
  const pid = filtro.pacienteId;
  const doPacienteFiltro = useMemo(
    () => (pid ? pacientes.filter((p) => p.id === pid) : pacientes),
    [pacientes, pid],
  );

  // ─── As contas (tudo com useMemo: 750 pacientes e ~2.000 sessões, refeito só quando muda) ───
  const noFiltro = useCallback((d: string | null) => noPeriodo(d, filtro), [filtro]);
  const n = useMemo(
    () => ({
      ...indicadores(pacientes, pid, noFiltro, hoje),
      saidas: saidasNoPeriodo(pacientes, pid, noFiltro, hoje),
      ...custoDoPeriodo(custoAquisicao(pacientes, convenios, noFiltro, hoje, pid)),
    }),
    [pacientes, pid, noFiltro, hoje, convenios],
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
        ...indicadores(pacientes, pid, atual, hoje),
        saidas: saidasNoPeriodo(pacientes, pid, atual, hoje),
        ...custoDoPeriodo(custoAquisicao(pacientes, convenios, atual, hoje, pid)),
      },
      anterior: {
        ...indicadores(pacientes, pid, ant, hoje),
        saidas: saidasNoPeriodo(pacientes, pid, ant, hoje),
        ...custoDoPeriodo(custoAquisicao(pacientes, convenios, ant, hoje, pid)),
      },
    };
  }, [comp, pacientes, pid, hoje, convenios]);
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
  const carteira = useMemo(
    () => (pid ? null : carteiraAtual(pacientes, agenda, hoje)),
    [pacientes, pid, agenda, hoje],
  );
  const anoAtual = hoje.slice(0, 4);
  const mesHoje = hoje.slice(0, 7);
  /** A previsão cobre 12 meses: o ano de hoje e o seguinte podem mostrá-la. */
  const anoComPrevisao = filtro.ano === anoAtual || filtro.ano === String(Number(anoAtual) + 1);
  const previsoes = useMemo(() => {
    const serie = (f: (m: (typeof historico)[number]) => number | null) =>
      historico.map((m) => ({ chave: m.chave, valor: f(m) }));
    return {
      receita: preverReceita(historico, agenda, hoje, carteira),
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
  }, [historico, agenda, carteira, hoje]);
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
    const comPrevisao = anoComPrevisao && prev;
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
        ...(filtro.mes ? { marcado: noPeriodo(`${chave}-01`, filtro) } : {}),
      };
    });
  };

  const riscos = useMemo(() => riscoDeAbandono(doPacienteFiltro, hoje), [doPacienteFiltro, hoje]);
  const aniversarios = useMemo(
    () => aniversariosProximos(doPacienteFiltro, hoje, 15),
    [doPacienteFiltro, hoje],
  );
  const devedoresHoje = useMemo(
    () => devedoresPainel(pacientes, { ano: null, mes: null, pacienteId: pid }, hoje),
    [pacientes, pid, hoje],
  );
  const devedores = useMemo(
    () => devedoresPainel(pacientes, filtro, hoje),
    [pacientes, filtro, hoje],
  );
  // Os gráficos mostram sempre o ano inteiro, com o período escolhido em destaque (pedido do
  // Bruno: comparando um mês, o gráfico não pode ficar com um mês só).
  const mesesDoPeriodo = useMemo(() => {
    if (filtro.ano) {
      const r: string[] = [];
      for (let i = 1; i <= 12; i++) {
        const k = `${filtro.ano}-${String(i).padStart(2, '0')}`;
        if (k <= mesHoje) r.push(k);
      }
      return r;
    }
    return Array.from({ length: 12 }, (_, i) => somarMeses(`${mesHoje}-01`, i - 11).slice(0, 7));
  }, [filtro, mesHoje]);
  const fluxo = useMemo(
    () => fluxoMensal(doPacienteFiltro, mesesDoPeriodo, hoje),
    [doPacienteFiltro, mesesDoPeriodo, hoje],
  );
  const sessoesPeriodo = useMemo(
    () => sessoesDoFiltro(pacientes, filtro, hoje),
    [pacientes, filtro, hoje],
  );
  const serieSessoes = useMemo(
    () => seriePainel(pacientes, filtro, hoje),
    [pacientes, filtro, hoje],
  );

  const periodo = filtro.mes
    ? `${nomeParte(filtro.mes)}${filtro.ano ? ` de ${filtro.ano}` : ' (todos os anos)'}`
    : (filtro.ano ?? 'todos os anos');
  const sobre = periodo;
  const emQue = filtro.ano ? 'por mês' : 'por ano';

  const doPaciente: FiltroPlanilha = pid ? { pacienteId: pid } : {};
  const doPeriodo: FiltroPlanilha = {
    ...doPaciente,
    ...(filtro.ano ? { ano: filtro.ano } : {}),
    ...(filtro.mes ? mesesPedido(filtro.mes) : {}),
  };

  const granularidade = granularidadeDe(filtro.mes);
  /** Com um mês, trimestre ou semestre no filtro, tocar num mês do gráfico passa para ele. */
  const escolherNoGrafico =
    filtro.ano && granularidade !== 'ano'
      ? {
          aoEscolher: (i: number) =>
            setFiltro({ ...filtro, mes: parteDoMes(granularidade, i + 1) }),
        }
      : {};

  const legendaPrevisao = (realizado: ReactNode, nome: string, comparar: boolean) => (
    <Legenda
      itens={[
        { nome, marca: realizado },
        ...(comparar && filtro.comparar
          ? [{ nome: `${Number(filtro.ano) - 1}`, marca: marcaLinha('var(--texto-fraco)', '1 4') }]
          : []),
        ...(anoComPrevisao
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
      if (!k.startsWith(anoAtual)) continue;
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
  const taxaSaida = taxaDeSaida(fluxo);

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
    custoAquisicao: () =>
      convenios.length === 0 ? (
        <Numero
          rotulo={WIDGETS.custoAquisicao.nome}
          valor="–"
          detalhe="cadastre convênios e plataformas em Configurações"
        />
      ) : (
        num('custoAquisicao', formatarReais(n.custo), {
          detalhe: `${periodo} · mensalidades R$ ${reaisCurtos(n.mensalidades)} + descontos R$ ${reaisCurtos(n.descontos)}`,
        })
      ),
    liquido: () =>
      num('liquido', formatarReais(n.faturadoCentavos - n.custo), {
        detalhe: `${periodo} · faturado menos o custo de aquisição`,
      }),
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
          sub={
            <>
              {`Faturado (barra clara) e pago (barra forte) ${filtro.ano ? `em ${filtro.ano}` : ''}.`}
              {anoComPrevisao && !previsoes.receita && (
                <span className="block pt-1.5">
                  A previsão aparece com 3 meses completos de histórico.
                </span>
              )}
              {anoComPrevisao && previsoes.receita && (
                <span className="block pt-1.5">
                  {explicarPrevisao(previsoes.receita)} Conta por dia de atendimento
                  {agenda ? ` (${nomeDosDias(agenda.dias)})` : ''}, sem os feriados nacionais
                  {previsoes.receita.feriadosNoResto
                    ? ` (${previsoes.receita.feriadosNoResto} nos próximos 12 meses)`
                    : ''}
                  .
                  {agenda
                    ? ` Nenhum cenário passa da agenda cheia: até ${agenda.sessoesPorDia} sessões e R$ ${reaisCurtos(agenda.faturadoPorDia)} por dia, o dia mais cheio comum do último ano.`
                    : ''}
                  {previsoes.receita.carteira
                    ? ` Nos primeiros meses, o pior cenário não fica abaixo do que os ${previsoes.receita.carteira.pacientes} pacientes em atendimento hoje trazem sozinhos (no ritmo e no valor dos últimos 3 meses, sem paciente novo e com ${porcento(previsoes.receita.carteira.saidaMensal)} deles saindo a cada mês).`
                    : ''}
                </span>
              )}
            </>
          }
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
                {...escolherNoGrafico}
              />
              <Legenda
                itens={[
                  { nome: 'Pago', marca: marcaBarra('var(--grafico)') },
                  { nome: 'Faturado', marca: marcaBarra('var(--grafico-suave)') },
                  ...(filtro.comparar
                    ? [
                        {
                          nome: `Faturado em ${Number(filtro.ano) - 1}`,
                          marca: marcaLinha('var(--texto-fraco)', '1 4'),
                        },
                      ]
                    : []),
                  ...(anoComPrevisao
                    ? CENARIOS.map((c) => ({ nome: c.nome, marca: marcaLinha(c.cor, c.traco) }))
                    : []),
                ]}
              />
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
                {...escolherNoGrafico}
              />
              {legendaPrevisao(marcaLinha('var(--grafico)'), 'Realizado', true)}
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
                teto={1}
                rotuloComparado={String(Number(filtro.ano) - 1)}
                {...escolherNoGrafico}
              />
              {legendaPrevisao(marcaLinha('var(--grafico)'), 'Realizada', true)}
            </>
          ) : (
            semAno
          )}
        </Cartao>
      );
    },
    aniversarios: () => (
      <Cartao
        titulo="Aniversários"
        sub="Pacientes (ativos e inativos) que fazem aniversário nos próximos 15 dias."
      >
        {aniversarios.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">Nenhum nos próximos 15 dias.</p>
        ) : (
          <ListaQueRola>
            <ul aria-label="Aniversários" className="m-0 flex list-none flex-col p-0">
              {aniversarios.map((a) => (
                <li key={a.id} className="border-b border-borda-suave last:border-0">
                  <Link
                    to="/pacientes/$id"
                    params={{ id: a.id }}
                    className="flex min-h-10 items-center gap-2 py-1.5 text-sm text-texto no-underline hover:text-primaria"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {a.nome}
                      <span className="block text-xs text-texto-suave">
                        faz {a.idade} anos{a.inativo ? ' · inativo' : ''}
                      </span>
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
          </ListaQueRola>
        )}
      </Cartao>
    ),
    devendo: () => (
      <Cartao
        titulo="Devendo"
        sub="Quem tem sessão a receber hoje, de qualquer período. A lista completa também está no Financeiro."
        baixar={
          devedoresHoje.length
            ? () =>
                baixarTabela(
                  'devendo',
                  ['Paciente', 'Sessões em aberto', 'Valor'],
                  devedoresHoje.map((d) => [d.nome, d.sessoes, celulaReais(d.centavos)]),
                )
            : undefined
        }
        {...(devedoresHoje.length
          ? {
              destaque: (
                <Destaque
                  valor={formatarReais(devedoresHoje.reduce((t, d) => t + d.centavos, 0))}
                  rotulo={`${devedoresHoje.length} ${devedoresHoje.length === 1 ? 'paciente' : 'pacientes'}`}
                />
              ),
            }
          : {})}
      >
        {devedoresHoje.length === 0 ? (
          <p className="m-0 text-sm text-texto-suave">Ninguém com sessão a receber.</p>
        ) : (
          <ListaQueRola>
            <ul aria-label="Devendo" className="m-0 flex list-none flex-col p-0">
              {devedoresHoje.map((d) => (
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
            </ul>
          </ListaQueRola>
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
          <ListaQueRola>
            <ul aria-label="Pacientes em risco" className="m-0 flex list-none flex-col p-0">
              {riscos
                .filter((r) => r.nivel !== 'saiu')
                .slice(0, 12)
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
          </ListaQueRola>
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
        sub={`Nas evoluções (${sobre}). Cada palavra conta uma vez por sessão. Palavras comuns ("que", "para") ficam de fora; outras podem ser ignoradas em Configurações.`}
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
          {...escolherNoGrafico}
          rotulo="Entradas e saídas"
          nomes={['Novos', 'Saíram']}
          pontos={fluxo.map((f) => ({
            curto: MESES[Number(f.chave.slice(5, 7)) - 1]?.slice(0, 3) ?? f.chave,
            longo: `${MESES[Number(f.chave.slice(5, 7)) - 1]} de ${f.chave.slice(0, 4)}`,
            a: f.novos,
            b: f.saidas,
            ...(filtro.ano && filtro.mes ? { marcado: noPeriodo(`${f.chave}-01`, filtro) } : {}),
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
      const c = concentracao(doPacienteFiltro, noFiltro, 10, hoje);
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
            itens={c.maiores.slice(0, 10).map((m) => ({ nome: m.nome, valor: m.centavos }))}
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
            {devedores.slice(0, 8).map((d) => (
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
            {devedores.length > 8 && (
              <li className="pt-1.5 text-xs text-texto-suave">
                e mais {devedores.length - 8} (lista completa no Financeiro)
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
  /** A próxima sessão e o "pedem atenção" cabem ao lado do primeiro gráfico (2/3 da largura). */
  const diaAoLado = !pid && !!blocos[0] && larguraDe(blocos[0]) === 4;
  /** Para pôr um widget logo depois de outro: antes do que vem em seguida no painel. */
  const depoisDe = (w: (typeof visiveis)[number] | undefined) =>
    w ? (visiveis[visiveis.indexOf(w) + 1]?.id ?? null) : null;
  const widget = (w: (typeof visiveis)[number], grupo: typeof visiveis) => {
    const i = grupo.indexOf(w);
    const alvo = arraste && arraste.antesDe === w.id && arraste.id !== w.id;
    const numero = WIDGETS[w.id].tamanho === 'numero';
    const largura = redimensionando?.id === w.id ? redimensionando.largura : larguraDe(w);
    const passo = LARGURAS.indexOf(largura);
    // Gráfico de 2/3 seguido de dois cartões de 1/3 (Receita, Aniversários e Devendo no painel
    // padrão): no painel largo ele ocupa duas linhas e os dois cartões ficam empilhados ao lado,
    // do mesmo tamanho que ele. Em telas menores cada um tem a sua linha.
    const larguraNoPainel = (x: (typeof visiveis)[number] | undefined) =>
      x && (redimensionando?.id === x.id ? redimensionando.largura : larguraDe(x));
    const empilhaAoLado = (k: number) =>
      larguraNoPainel(grupo[k]) === 4 &&
      larguraNoPainel(grupo[k + 1]) === 2 &&
      larguraNoPainel(grupo[k + 2]) === 2;
    // Layout novo (21/12): no painel largo, a próxima sessão e o que pede atenção ficam ao lado
    // do primeiro gráfico quando ele tem 2/3 da largura; os dois cartões de 1/3 que vinham
    // empilhados ali descem e dividem a linha de baixo.
    const comDia = diaAoLado && grupo === blocos;
    const alto = !numero && (comDia ? i === 0 : empilhaAoLado(i));
    const meia = comDia && (i === 1 || i === 2) && empilhaAoLado(0);
    const pilha = !numero && !comDia && (empilhaAoLado(i - 1) || empilhaAoLado(i - 2));
    return (
      // biome-ignore lint/a11y/useSemanticElements: um widget do painel, não um formulário
      <div
        key={w.id}
        data-widget={w.id}
        aria-label={WIDGETS[w.id].nome}
        role="group"
        className={`relative flex flex-col ${numero ? '' : meia ? COLUNAS[3] : COLUNAS[largura]} ${
          alto ? '@6xl:row-span-2' : ''
        } ${pilha ? 'pilha' : ''} ${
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
              className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
            >
              <ChevronLeft size={16} aria-hidden />
            </button>
            <button
              type="button"
              aria-label={`Mover ${WIDGETS[w.id].nome} para depois`}
              disabled={i === grupo.length - 1}
              onClick={() => guardar(moverWidget(arrumacao, w.id, depoisDe(grupo[i + 1])))}
              className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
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
                  className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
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
                  className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
                >
                  <Expand size={15} aria-hidden />
                </button>
              </>
            )}
            <button
              type="button"
              aria-label={`Remover ${WIDGETS[w.id].nome}`}
              onClick={() => remover(w.id)}
              className={estiloBotao({ variante: 'apagar', tamanho: 'pequeno', icone: true })}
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
  const select =
    'h-[42px] min-w-0 rounded-full border border-borda bg-superficie-elevada px-3 text-sm';
  /** O período do filtro em palavras, para o título do painel: "2026 até hoje", "Março de 2026". */
  const periodoTexto = (() => {
    if (!filtro.ano) return 'Todos os anos';
    const parte = filtro.mes ? PARTES.find((p) => p.valor === filtro.mes) : null;
    const nome = parte ? parte.nome : filtro.mes ? MESES[Number(filtro.mes) - 1] : null;
    if (nome) return `${nome.charAt(0).toUpperCase()}${nome.slice(1)} de ${filtro.ano}`;
    return filtro.ano === anoAtual ? `${filtro.ano} até hoje` : filtro.ano;
  })();
  const nomeAnterior =
    granularidade === 'tri'
      ? 'Trimestre anterior'
      : granularidade === 'sem'
        ? 'Semestre anterior'
        : 'Mês anterior';
  const comparando: Granularidade | null = filtro.comparar ? granularidade : null;
  /** Os botões de comparar (como na proposta): escolhem o tamanho do período e ligam a comparação. */
  const comparar = (g: Granularidade | null) => {
    if (!g) return setFiltro({ ...filtro, comparar: null });
    const ano = filtro.ano ?? anoAtual;
    setFiltro({
      ...filtro,
      ano,
      mes: g === 'ano' ? null : parteDoMes(g, mesDeReferencia(filtro.mes, ano, hoje)),
      comparar: g === 'ano' ? 'anterior' : (filtro.comparar ?? 'anterior'),
    });
  };

  return (
    <>
      <LinhaDoDia titulo={titulo} />
      {!pid && <ReguaDoDia />}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-5 pb-1 lg:px-6">
        <div className="min-w-0">
          <span className="rotulo-miudo text-texto-fraco">Faturamento e painel</span>
          <h2 className="titulo-tela titulo-secao m-0">
            {periodoTexto}
            {comp && <span className="text-texto-fraco"> · comparando com {comp.rotulo}</span>}
          </h2>
        </div>
        <fieldset
          aria-label="Filtro do painel"
          className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0"
        >
          <select
            aria-label="Ano"
            value={filtro.ano ?? ''}
            onChange={(e) => setFiltro({ ...filtro, ano: e.target.value || null })}
            className={`${select} max-w-[40%] sm:max-w-none`}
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
            className={`${select} flex-1 sm:flex-none`}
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
          <div className="flex gap-2 sm:order-last sm:ml-auto">
            <button
              type="button"
              aria-label="Adicionar ao painel"
              title="Adicionar gráfico ou número"
              aria-expanded={adicionando}
              onClick={() => setAdicionando(!adicionando)}
              className={estiloBotao({
                variante: adicionando ? 'suave' : 'secundaria',
                icone: true,
              })}
            >
              <Plus size={18} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Arrumar o painel"
              title={arrumando ? 'Terminar de arrumar' : 'Arrumar o painel'}
              aria-pressed={arrumando}
              onClick={() => setArrumando(!arrumando)}
              className={estiloBotao({
                variante: arrumando ? 'primaria' : 'secundaria',
                icone: true,
              })}
            >
              {arrumando ? (
                <Check size={18} aria-hidden />
              ) : (
                <SlidersHorizontal size={18} aria-hidden />
              )}
            </button>
          </div>
          <div
            role="radiogroup"
            aria-label="Comparar"
            title="Comparar com outro período"
            className="flex max-w-full flex-wrap items-center gap-0.5 rounded-[22px] border border-borda bg-superficie-elevada p-[3px]"
          >
            <span className="hidden shrink-0 px-2 text-xs text-texto-suave sm:inline">
              Comparar
            </span>
            {OPCOES_COMPARAR.map((o) => {
              const ativo = comparando === o.valor;
              return (
                // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
                <button
                  key={o.valor ?? 'nao'}
                  type="button"
                  role="radio"
                  aria-checked={ativo}
                  onClick={() => comparar(o.valor)}
                  className={`h-9 shrink-0 rounded-full transition-colors duration-200 ease-curva px-2.5 text-[13px] whitespace-nowrap sm:px-3 ${
                    ativo
                      ? 'bg-primaria font-semibold text-sobre-primaria'
                      : 'text-texto-suave hover:text-texto'
                  }`}
                >
                  {o.rotulo}
                  {o.valor === 'ano' && (filtro.ano ?? anoAtual) === anoAtual && (
                    <span className="hidden sm:inline">
                      {` (até ${hoje.slice(8, 10)}/${hoje.slice(5, 7)})`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {comparando && comparando !== 'ano' && filtro.ano && (
            <div
              role="radiogroup"
              aria-label="Comparar com"
              className="flex max-w-full flex-wrap items-center gap-0.5 rounded-[22px] border border-borda bg-superficie-elevada p-[3px]"
            >
              {(
                [
                  ['anterior', nomeAnterior],
                  ['ano_anterior', `Mesmo período de ${Number(filtro.ano) - 1}`],
                ] as const
              ).map(([v, rotulo]) => (
                // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={filtro.comparar === v}
                  onClick={() => setFiltro({ ...filtro, comparar: v })}
                  className={`h-9 shrink-0 rounded-full transition-colors duration-200 ease-curva px-3 text-[13px] whitespace-nowrap ${
                    filtro.comparar === v
                      ? 'bg-primaria font-semibold text-sobre-primaria'
                      : 'text-texto-suave hover:text-texto'
                  }`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          )}
          {comp && (
            <Info rotulo="Sobre a comparação">
              {comp.cortado
                ? `Comparando até hoje com o mesmo trecho do período comparado (${comp.rotulo}), para a conta ser justa.`
                : `Comparando com ${comp.rotulo}.`}
              {granularidade !== 'ano' && filtro.ano
                ? ' Toque num mês dos gráficos para comparar outro.'
                : ''}
            </Info>
          )}
        </fieldset>
      </div>

      {planilha.aviso}
      <LembretesConformidade />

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
              className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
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
        <p
          className="m-0 flex items-center gap-1.5 px-4 pt-3 text-xs text-texto-suave"
          role="status"
        >
          Arrumando o painel
          <Info rotulo="Ajuda para organizar">
            Arraste pela alça para mudar a ordem, ou use as setas. O X tira do painel (volta no +).
            A arrumação vale também nos outros aparelhos.
          </Info>
        </p>
      )}

      {/* A largura que conta é a do painel, não a da tela: no computador ele também aparece
          ao lado da lista de pacientes, mais estreito. */}
      <section
        aria-label="Painel do consultório"
        aria-busy={!carregado}
        className="@container flex flex-col gap-3 px-4 pt-4 pb-6 lg:px-6"
      >
        {/* Antes da lista chegar do banco, os números seriam zero: melhor dizer que está contando. */}
        {!carregado && (
          <p className="m-0 text-sm text-texto-suave" role="status">
            Contando os números do consultório…
          </p>
        )}
        {/* No computador os números ficam numa linha só (pedido do Bruno); no celular, em duas colunas
            que descem com a tela, sem deslizar para o lado (pedido de 31/10). */}
        {carregado && numeros.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: grupo visual dos números, não um formulário
          <div
            role="group"
            aria-label="Números principais"
            className="grid grid-cols-2 items-stretch gap-3 md:snap-x md:auto-cols-[minmax(9.75rem,1fr)] md:grid-flow-col md:grid-cols-none md:overflow-x-auto md:pb-1 [&>*]:min-w-0 md:[&>*]:snap-start max-md:[&>*:last-child:nth-child(odd)]:col-span-2"
          >
            {numeros.map((w) => widget(w, numeros))}
          </div>
        )}
        {carregado && (blocos.length > 0 || !pid) && (
          <div className="grid grid-flow-row-dense grid-cols-2 items-stretch gap-3 @2xl:grid-cols-4 @6xl:grid-cols-6 [&>*]:min-w-0">
            {!pid && (
              <div
                data-tutorial="hoje"
                className={`col-span-full grid content-start gap-3 @2xl:grid-cols-2 ${
                  diaAoLado
                    ? '@6xl:col-span-2 @6xl:col-start-5 @6xl:row-span-2 @6xl:row-start-1 @6xl:flex @6xl:flex-col'
                    : ''
                }`}
              >
                <ProximaSessao />
                <PedemAtencao />
              </div>
            )}
            {blocos.map((w) => widget(w, blocos))}
          </div>
        )}
        {carregado && visiveis.length === 0 && (
          <p className="m-0 text-sm text-texto-suave">
            O painel está vazio. Toque no + ao lado dos filtros para escolher o que mostrar.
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

type Granularidade = 'mes' | 'tri' | 'sem' | 'ano';

const OPCOES_COMPARAR: { valor: Granularidade | null; rotulo: string }[] = [
  { valor: null, rotulo: 'Não' },
  { valor: 'mes', rotulo: 'Mês' },
  { valor: 'tri', rotulo: 'Trimestre' },
  { valor: 'sem', rotulo: 'Semestre' },
  { valor: 'ano', rotulo: 'Ano' },
];

function granularidadeDe(parte: string | null): Granularidade {
  if (!parte) return 'ano';
  return parte[0] === 'T' ? 'tri' : parte[0] === 'S' ? 'sem' : 'mes';
}

/** O mês (1 a 12), trimestre ou semestre que contém o mês `m`. */
function parteDoMes(g: Granularidade, m: number): string | null {
  if (g === 'ano') return null;
  if (g === 'tri') return `T${Math.ceil(m / 3)}`;
  if (g === 'sem') return `S${Math.ceil(m / 6)}`;
  return String(m).padStart(2, '0');
}

/** Ao trocar o tamanho do período, o mês de onde partir: o do filtro, ou o de hoje no ano de hoje. */
function mesDeReferencia(parte: string | null, ano: string, hoje: string): number {
  const mesHoje = Number(hoje.slice(5, 7));
  const noAnoDeHoje = ano === hoje.slice(0, 4);
  if (!parte) return noAnoDeHoje ? mesHoje : 12;
  const [m1, m2] = mesesDaParte(parte);
  return noAnoDeHoje ? Math.max(m1, Math.min(m2, mesHoje)) : m2;
}
