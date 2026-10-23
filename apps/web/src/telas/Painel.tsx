// Painel do consultório (a Home do app antigo, §6.2), agora com widgets que a psicóloga arruma
// (arrastar, esconder, voltar ao padrão) e um filtro só, de ano, mês e paciente, valendo para
// todos ao mesmo tempo. As contas ficam em app/painel.ts; a arrumação sincroniza (tabela paineis).
import { formatarReais, hojeLocal } from '@psieasy/core';
import { Botao, Cabecalho } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ARRUMACAO_PADRAO,
  type ArrumacaoPainel,
  devedoresPainel,
  type FiltroPainel,
  type IdWidget,
  MESES,
  moverWidget,
  normalizarArrumacao,
  numerosPainel,
  seriePainel,
  WIDGETS,
} from '../app/painel';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { FiltroPlanilha } from '../banco/exportar';
import { Colunas, NuvemPalavras } from './Graficos';
import { usePlanilha } from './Planilhas';

const reaisCurtos = (c: number) =>
  c >= 100_000
    ? `${(c / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
    : String(Math.round(c / 100));

const porcento = (v: number | null) =>
  v === null ? '–' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;

const CHAVE_FILTRO = 'psieasy.painel.filtro';

/** O filtro fica lembrado neste aparelho (só a escolha, nenhum dado). */
function filtroInicial(hoje: string): FiltroPainel {
  const padrao = { ano: hoje.slice(0, 4), mes: null, pacienteId: null };
  try {
    const v = JSON.parse(sessionStorage.getItem(CHAVE_FILTRO) ?? 'null') as FiltroPainel | null;
    return v && 'ano' in v ? v : padrao;
  } catch {
    return padrao;
  }
}

function Numero({
  rotulo,
  valor,
  detalhe,
  tom,
  baixar,
}: {
  rotulo: string;
  valor: string | number;
  detalhe?: string;
  tom?: 'perigo';
  /** Baixa a planilha com as linhas que o card conta (como os cards do app antigo). */
  baixar?: () => void;
}) {
  return (
    <div className="relative flex h-full min-w-0 flex-col gap-0.5 rounded-ui border border-borda px-3 py-2.5">
      {baixar && (
        <button
          type="button"
          onClick={baixar}
          aria-label={`Planilha: ${rotulo}`}
          title="Baixar a planilha destas linhas"
          className="absolute top-1 right-1 flex size-8 items-center justify-center rounded-ui text-texto-fraco hover:bg-superficie hover:text-primaria"
        >
          <Download size={14} aria-hidden />
        </button>
      )}
      <span className={`truncate text-xs text-texto-suave ${baixar ? 'pr-7' : ''}`}>{rotulo}</span>
      <span
        className={`truncate text-lg font-bold tabular-nums ${tom === 'perigo' ? 'text-perigo' : ''}`}
      >
        {valor}
      </span>
      {detalhe && <span className="truncate text-xs text-texto-fraco">{detalhe}</span>}
    </div>
  );
}

const TAMANHO: Record<(typeof WIDGETS)[IdWidget]['tamanho'], string> = {
  numero: 'col-span-1',
  grafico: 'col-span-2 @5xl:col-span-3',
  largo: 'col-span-full',
};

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

export function Painel({ titulo = 'Painel' }: { titulo?: string }) {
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

  const nuvemVisivel = arrumacao.some((w) => w.id === 'nuvem' && w.visivel);
  useEffect(() => {
    if (!nuvemVisivel) return;
    setPalavras(undefined);
    pedir('palavrasFrequentes', {
      ...(filtro.ano ? { ano: filtro.ano } : {}),
      ...(filtro.mes ? { mes: filtro.mes } : {}),
      ...(filtro.pacienteId ? { pacienteId: filtro.pacienteId } : {}),
    }).then(setPalavras);
  }, [filtro, nuvemVisivel]);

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
  const n = useMemo(() => numerosPainel(pacientes, filtro), [pacientes, filtro]);
  const serie = useMemo(() => seriePainel(pacientes, filtro, hoje), [pacientes, filtro, hoje]);
  const devedores = useMemo(() => devedoresPainel(pacientes, filtro), [pacientes, filtro]);

  const paciente = filtro.pacienteId ? pacientes.find((p) => p.id === filtro.pacienteId) : null;
  const periodo = filtro.mes
    ? `${MESES[Number(filtro.mes) - 1]}${filtro.ano ? ` de ${filtro.ano}` : ' (todos os anos)'}`
    : filtro.ano
      ? filtro.ano
      : 'todos os anos';
  const sobre = `${periodo}${paciente ? ` · ${paciente.nome}` : ''}`;
  const emQue = filtro.ano
    ? filtro.mes
      ? 'por mês, em destaque o escolhido'
      : 'por mês'
    : 'por ano';

  const doPaciente: FiltroPlanilha = filtro.pacienteId ? { pacienteId: filtro.pacienteId } : {};
  const doPeriodo: FiltroPlanilha = {
    ...doPaciente,
    ...(filtro.ano ? { ano: filtro.ano } : {}),
    ...(filtro.mes ? { mes: filtro.mes } : {}),
  };

  const conteudo: Record<IdWidget, () => ReactNode> = {
    pacientes: () => (
      <Numero
        rotulo="Pacientes"
        valor={n.pacientes}
        detalhe="cadastrados (todos os anos)"
        baixar={() => planilha.baixar('pacientes', doPaciente)}
      />
    ),
    ativos: () => (
      <Numero
        rotulo="Pacientes ativos"
        valor={n.ativos}
        detalhe="hoje"
        baixar={() => planilha.baixar('pacientes', { ...doPaciente, status: 'ativo' })}
      />
    ),
    atendidos: () => <Numero rotulo="Pacientes atendidos" valor={n.atendidos} detalhe={periodo} />,
    sessoes: () => (
      <Numero
        rotulo="Sessões"
        valor={n.sessoes}
        detalhe={periodo}
        baixar={() => planilha.baixar('sessoes', doPeriodo)}
      />
    ),
    presenca: () => <Numero rotulo="Presença" valor={porcento(n.presenca)} detalhe={periodo} />,
    recebido: () => (
      <Numero
        rotulo="Recebido"
        valor={formatarReais(n.recebidoCentavos)}
        detalhe={periodo}
        baixar={() => planilha.baixar('sessoes', { ...doPeriodo, situacao: 'recebido' })}
      />
    ),
    aReceber: () => (
      <Numero
        rotulo={`A receber · ${n.sessoesAReceber} ${n.sessoesAReceber === 1 ? 'sessão' : 'sessões'}`}
        valor={formatarReais(n.aReceberCentavos)}
        detalhe={periodo}
        baixar={() => planilha.baixar('sessoes', { ...doPeriodo, situacao: 'a_receber' })}
        {...(n.aReceberCentavos ? { tom: 'perigo' as const } : {})}
      />
    ),
    ticket: () => (
      <Numero
        rotulo="Valor médio pago"
        valor={n.ticketMedioCentavos === null ? '–' : formatarReais(n.ticketMedioCentavos)}
        detalhe={periodo}
      />
    ),
    graficoRecebido: () => (
      <Colunas
        titulo={`Recebido ${emQue}`}
        pontos={serie.map((p) => ({ ...p, valor: p.sessoes ? p.recebidoCentavos : null }))}
        formatar={formatarReais}
        formatarEixo={reaisCurtos}
      />
    ),
    graficoSessoes: () => (
      <Colunas
        titulo={`Sessões ${emQue}`}
        pontos={serie.map((p) => ({ ...p, valor: p.sessoes }))}
        formatar={(v) => `${v} ${v === 1 ? 'sessão' : 'sessões'}`}
        formatarEixo={(v) => String(v)}
      />
    ),
    graficoPresenca: () => (
      <Colunas
        titulo={`Presença ${emQue}`}
        pontos={serie.map((p) => ({
          ...p,
          valor: p.presenca === null ? null : Math.round(p.presenca * 100),
        }))}
        formatar={(v) => `${v}%`}
      />
    ),
    devedores: () => (
      <figure className="m-0 flex flex-col gap-2">
        <figcaption className="text-sm font-semibold">Quem está devendo ({periodo})</figcaption>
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
      </figure>
    ),
    nuvem: () => (
      <figure className="m-0 flex flex-col gap-2">
        <figcaption className="text-sm font-semibold">
          Palavras mais frequentes nas evoluções ({sobre})
        </figcaption>
        {palavras === undefined ? (
          <p className="m-0 text-sm text-texto-suave">Contando…</p>
        ) : (
          <NuvemPalavras palavras={palavras} />
        )}
        <p className="m-0 text-xs text-texto-fraco">
          Cada palavra conta uma vez por sessão. Palavras comuns ("que", "para") ficam de fora;
          outras podem ser ignoradas em Mais.
        </p>
      </figure>
    ),
  };

  const visiveis = arrumacao.filter((w) => w.visivel);
  const escondidos = arrumacao.filter((w) => !w.visivel);
  const mudarVisivel = (id: IdWidget, visivel: boolean) =>
    guardar(arrumacao.map((w) => (w.id === id ? { ...w, visivel } : w)));
  const select = 'h-10 min-w-0 rounded-ui border border-borda bg-superficie px-2 text-sm';

  return (
    <>
      <Cabecalho
        titulo={titulo}
        acao={
          <Botao
            variante={arrumando ? 'primaria' : 'secundaria'}
            aria-pressed={arrumando}
            onClick={() => setArrumando(!arrumando)}
          >
            <SlidersHorizontal size={16} aria-hidden />
            {arrumando ? 'Pronto' : 'Arrumar'}
          </Botao>
        }
      >
        <fieldset
          aria-label="Filtro do painel"
          className="m-0 grid grid-cols-2 gap-2 border-0 p-0 sm:grid-cols-[auto_auto_minmax(0,1fr)]"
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
            {MESES.map((m, i) => (
              <option key={m} value={String(i + 1).padStart(2, '0')}>
                {m.charAt(0).toUpperCase() + m.slice(1)}
              </option>
            ))}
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
        </fieldset>
      </Cabecalho>

      {planilha.aviso}
      {arrumando && (
        <p className="m-0 px-4 pt-3 text-xs text-texto-suave" role="status">
          Arraste pela alça para mudar a ordem, ou use as setas. O olho esconde o widget. A
          arrumação vale também nos outros aparelhos.
        </p>
      )}

      {/* A largura que conta é a do painel, não a da tela: no computador ele também aparece
          ao lado da lista de pacientes, mais estreito. */}
      <div className="@container">
        <section
          aria-label="Painel do consultório"
          aria-busy={!carregado}
          className="grid grid-flow-row-dense grid-cols-2 items-start gap-3 px-4 pt-4 pb-4 @2xl:grid-cols-4 @5xl:grid-cols-6 [&>*]:min-w-0"
        >
          {/* Antes da lista chegar do banco, os números seriam zero: melhor dizer que está contando. */}
          {!carregado && (
            <p className="col-span-full m-0 text-sm text-texto-suave" role="status">
              Contando os números do consultório…
            </p>
          )}
          {carregado &&
            visiveis.map((w, i) => {
              const alvo = arraste && arraste.antesDe === w.id && arraste.id !== w.id;
              return (
                // biome-ignore lint/a11y/useSemanticElements: um widget do painel, não um formulário
                <div
                  key={w.id}
                  data-widget={w.id}
                  aria-label={WIDGETS[w.id].nome}
                  role="group"
                  className={`relative ${TAMANHO[WIDGETS[w.id].tamanho]} ${
                    arraste?.id === w.id ? 'opacity-50' : ''
                  } ${alvo ? 'outline-2 outline-offset-4 outline-primaria' : ''} ${
                    arrumando ? 'rounded-ui ring-1 ring-borda ring-offset-4 ring-offset-fundo' : ''
                  }`}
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
                        onClick={() =>
                          guardar(moverWidget(arrumacao, w.id, visiveis[i - 1]?.id ?? null))
                        }
                        className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
                      >
                        <ChevronLeft size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Mover ${WIDGETS[w.id].nome} para depois`}
                        disabled={i === visiveis.length - 1}
                        onClick={() =>
                          guardar(moverWidget(arrumacao, w.id, visiveis[i + 2]?.id ?? null))
                        }
                        className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie disabled:opacity-30"
                      >
                        <ChevronRight size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        aria-label={`Esconder ${WIDGETS[w.id].nome}`}
                        onClick={() => mudarVisivel(w.id, false)}
                        className="flex size-8 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie"
                      >
                        <EyeOff size={16} aria-hidden />
                      </button>
                    </div>
                  )}
                  {conteudo[w.id]()}
                </div>
              );
            })}
          {carregado && visiveis.length === 0 && (
            <p className="col-span-full m-0 text-sm text-texto-suave">
              Todos os widgets estão escondidos. Toque em Arrumar para mostrar.
            </p>
          )}
        </section>
      </div>

      {arrumando && (
        <section aria-label="Widgets escondidos" className="flex flex-col gap-2 px-4 pb-6">
          {escondidos.length > 0 && (
            <>
              <h2 className="m-0 text-sm font-semibold">Escondidos</h2>
              <div className="flex flex-wrap gap-2">
                {escondidos.map((w) => (
                  <Botao key={w.id} onClick={() => mudarVisivel(w.id, true)}>
                    <Eye size={16} aria-hidden />
                    {WIDGETS[w.id].nome}
                  </Botao>
                ))}
              </div>
            </>
          )}
          <Botao variante="fantasma" className="w-fit" onClick={() => guardar(ARRUMACAO_PADRAO)}>
            <RotateCcw size={16} aria-hidden />
            Voltar ao painel padrão
          </Botao>
        </section>
      )}
    </>
  );
}
