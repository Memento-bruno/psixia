// Ficha do paciente › Questionários (pedido do Bruno, 31/10): aplicar uma escala ou inventário,
// ver o resultado calculado na hora (total, faixa, alertas) e o histórico com gráfico e PDF. Daqui
// também se cria um questionário novo, sem precisar ir antes a Configurações.
import {
  calcularResultado,
  dataBr,
  type EstruturaQuestionario,
  hojeLocal,
  opcoesDoItem,
  pontosDaResposta,
  type RespostasQuestionario,
  type ResultadoQuestionario,
} from '@psieasy/core';
import { Botao, CampoArea, CampoTexto, Etiqueta, estiloBotao, Info } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import {
  ClipboardCheck,
  FileText,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import type { Aplicacao, Questionario, ResumoQuestionario } from '../banco/questionarios';
import { emitirQuestionario, entregar, FaltaProfissional } from '../documentos/emitir';
import { Carregando } from './comum';
import { tomDaFaixa } from './Questionarios';

const mensagemDe = (e: unknown) => String((e as Error)?.message ?? e);
const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

type Modo =
  | { tipo: 'lista' }
  | { tipo: 'aplicar'; questionario: Questionario }
  | { tipo: 'corrigir'; aplicacao: Aplicacao };

export function AbaQuestionarios({
  ficha,
  aplicarInicial,
}: {
  ficha: FichaPaciente;
  aplicarInicial?: string | undefined;
}) {
  const [lista, setLista] = useState<ResumoQuestionario[]>();
  const [aplicacoes, setAplicacoes] = useState<Aplicacao[]>();
  const [modo, setModo] = useState<Modo>({ tipo: 'lista' });
  const [escolhido, setEscolhido] = useState('');
  const [erro, setErro] = useState<string>();

  const recarregar = useCallback(async () => {
    const [l, a] = await Promise.all([
      pedir('listarQuestionarios', {}),
      pedir('listarAplicacoes', { pacienteId: ficha.id }),
    ]);
    setLista(l.filter((q) => !q.arquivado));
    setAplicacoes(a);
  }, [ficha.id]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  const abrirAplicacao = useCallback(async (id: string) => {
    setErro(undefined);
    const q = await pedir('obterQuestionario', { id });
    if (q) setModo({ tipo: 'aplicar', questionario: q });
    else setErro('Questionário não encontrado.');
  }, []);

  useEffect(() => {
    if (aplicarInicial) void abrirAplicacao(aplicarInicial);
  }, [aplicarInicial, abrirAplicacao]);

  if (!lista || !aplicacoes) return <Carregando />;

  if (modo.tipo !== 'lista') {
    const voltar = () => {
      setModo({ tipo: 'lista' });
      void recarregar();
    };
    return modo.tipo === 'aplicar' ? (
      <FormAplicacao
        key={modo.questionario.id}
        pacienteId={ficha.id}
        questionarioId={modo.questionario.id}
        nome={modo.questionario.nome}
        estrutura={modo.questionario.estrutura}
        aoTerminar={voltar}
      />
    ) : (
      <FormAplicacao
        key={modo.aplicacao.id}
        pacienteId={ficha.id}
        questionarioId={modo.aplicacao.questionarioId}
        nome={modo.aplicacao.nome}
        estrutura={modo.aplicacao.estrutura}
        aplicacao={modo.aplicacao}
        aoTerminar={voltar}
      />
    );
  }

  const escolha = escolhido || lista[0]?.id || '';
  return (
    <div className="flex flex-col gap-4">
      <section
        aria-label="Aplicar questionário"
        className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
      >
        <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
          Aplicar questionário
          <Info rotulo="Sobre os questionários">
            Escalas e inventários com pontuação. Marque as respostas do paciente e o Psixia soma
            sozinho e mostra a faixa do resultado, pelas regras do questionário. Cada aplicação fica
            guardada com a data, para ver a evolução.
          </Info>
        </h2>
        {lista.length > 0 ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex min-w-0 flex-1 flex-col gap-1.5 text-sm font-medium">
              Questionário
              <select
                value={escolha}
                onChange={(e) => setEscolhido(e.target.value)}
                className="h-11 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria"
              >
                {lista.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.nome}
                  </option>
                ))}
              </select>
            </label>
            <Botao
              variante="primaria"
              disabled={!escolha}
              onClick={() => void abrirAplicacao(escolha)}
            >
              <ClipboardCheck size={16} aria-hidden /> Aplicar
            </Botao>
          </div>
        ) : (
          <p className="m-0 text-sm text-texto-suave">
            Nenhum questionário ainda. Crie um do zero ou comece do GAD-7, do PHQ-9 ou da estrutura
            de 21 itens (tipo BAI).
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link
            to="/configuracoes/questionarios"
            search={{ paciente: ficha.id }}
            className={estiloBotao({ tamanho: 'medio' })}
          >
            <Plus size={16} aria-hidden /> Criar questionário
          </Link>
          {lista.length > 0 && (
            <Link
              to="/configuracoes/questionarios"
              search={{ paciente: ficha.id }}
              className={estiloBotao({ tamanho: 'medio', variante: 'fantasma' })}
            >
              <Settings2 size={16} aria-hidden /> Editar questionários
            </Link>
          )}
        </div>
        {erro && (
          <p role="alert" className="m-0 text-sm text-perigo">
            {erro}
          </p>
        )}
      </section>
      <Historico
        ficha={ficha}
        aplicacoes={aplicacoes}
        corrigir={(a) => setModo({ tipo: 'corrigir', aplicacao: a })}
        recarregar={() => void recarregar()}
      />
    </div>
  );
}

// ─── Aplicar (ou corrigir) ───────────────────────────────────────────────────────────────

function FormAplicacao({
  pacienteId,
  questionarioId,
  nome,
  estrutura: e,
  aplicacao,
  aoTerminar,
}: {
  pacienteId: string;
  questionarioId: string;
  nome: string;
  estrutura: EstruturaQuestionario;
  aplicacao?: Aplicacao;
  aoTerminar: () => void;
}) {
  const [data, setData] = useState(aplicacao?.aplicadoEm ?? hojeLocal());
  const [respostas, setRespostas] = useState<RespostasQuestionario>(aplicacao?.respostas ?? {});
  const [observacoes, setObservacoes] = useState(aplicacao?.observacoes ?? '');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string>();
  const resultado = useMemo(() => calcularResultado(e, respostas), [e, respostas]);

  async function salvar() {
    setSalvando(true);
    setErro(undefined);
    try {
      await pedir('salvarAplicacao', {
        id: aplicacao?.id ?? null,
        questionarioId,
        pacienteId,
        dados: { aplicadoEm: data, respostas, observacoes: observacoes || null },
      });
      aoTerminar();
    } catch (x) {
      setErro(mensagemDe(x));
    } finally {
      setSalvando(false);
    }
  }

  const sair = () => {
    if (
      Object.keys(respostas).length > 0 &&
      !aplicacao &&
      !window.confirm('Sair sem salvar as respostas marcadas?')
    )
      return;
    aoTerminar();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <section
        aria-label={`Aplicando: ${nome}`}
        className="flex flex-col gap-4 rounded-2xl border border-borda bg-superficie-elevada p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="m-0 text-base font-semibold">{nome}</h2>
            <span className="text-xs text-texto-suave">
              {aplicacao ? 'Corrigindo uma aplicação' : 'Nova aplicação'} · {e.itens.length}{' '}
              perguntas
            </span>
          </div>
          <CampoTexto
            rotulo="Aplicado em"
            type="date"
            value={data}
            onChange={(x) => setData(x.target.value)}
            className="w-44"
          />
        </div>
        {e.instrucao && (
          <p className="m-0 rounded-ui bg-superficie p-3 text-sm leading-relaxed">{e.instrucao}</p>
        )}
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {e.itens.map((item, i) => {
            const opcoes = opcoesDoItem(e, item);
            return (
              <li key={item.id} className="flex flex-col gap-2 border-b border-borda-suave pb-4">
                <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                  <legend className="mb-2 p-0 text-sm font-semibold">
                    <span className="text-texto-suave tabular-nums">{i + 1}.</span> {item.texto}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {opcoes.map((o, n) => {
                      const marcado = respostas[item.id] === n;
                      const pontos = pontosDaResposta(e, item, n);
                      return (
                        <label
                          // biome-ignore lint/suspicious/noArrayIndexKey: a posição é a resposta.
                          key={n}
                          className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-ui border px-3 py-1.5 text-sm transition-colors ${
                            marcado
                              ? 'border-primaria bg-info-fundo font-semibold text-primaria'
                              : 'border-borda hover:border-primaria/60'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${item.id}`}
                            checked={marcado}
                            onChange={() => setRespostas((r) => ({ ...r, [item.id]: n }))}
                            className="sr-only"
                          />
                          <span>{o.rotulo}</span>
                          <span className="text-xs text-texto-suave tabular-nums">
                            {fmt(pontos ?? 0)}
                          </span>
                        </label>
                      );
                    })}
                    {respostas[item.id] !== undefined && respostas[item.id] !== null && (
                      <Botao
                        tamanho="pequeno"
                        variante="fantasma"
                        className="self-center"
                        onClick={() => setRespostas((r) => ({ ...r, [item.id]: null }))}
                      >
                        Limpar
                      </Botao>
                    )}
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
        <CampoArea
          rotulo="Observações"
          value={observacoes}
          onChange={(x) => setObservacoes(x.target.value)}
        />
        {erro && (
          <p role="alert" className="m-0 text-sm text-perigo">
            {erro}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Botao variante="primaria" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : 'Salvar resultado'}
          </Botao>
          <Botao variante="fantasma" onClick={sair}>
            Cancelar
          </Botao>
        </div>
      </section>
      <div className="lg:sticky lg:top-4">
        <PainelResultado resultado={resultado} calculo={e.calculo} />
      </div>
    </div>
  );
}

/** O resultado calculado: total, régua de min a max com as faixas e os alertas. */
function PainelResultado({
  resultado: r,
  calculo,
}: {
  resultado: ResultadoQuestionario;
  calculo: EstruturaQuestionario['calculo'];
}) {
  return (
    <section
      aria-label="Resultado"
      aria-live="polite"
      className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
    >
      <span className="text-xs font-semibold tracking-wide text-texto-suave uppercase">
        Resultado
      </span>
      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-bold tracking-tight tabular-nums">
          {r.pontuacao === null ? '–' : fmt(r.pontuacao)}
        </span>
        <span className="text-sm text-texto-suave tabular-nums">
          {calculo === 'media' ? 'média' : 'pontos'} · de {fmt(r.minimo)} a {fmt(r.maximo)}
        </span>
      </div>
      {r.faixa ? (
        <div className="flex flex-col gap-1">
          <span>
            <Etiqueta tom={tomDaFaixa(r.faixa)}>{r.faixa.rotulo}</Etiqueta>
          </span>
          {r.faixa.texto && <p className="m-0 text-sm text-texto-suave">{r.faixa.texto}</p>}
        </div>
      ) : (
        r.pontuacao !== null && (
          <span className="text-xs text-texto-suave">Nenhuma faixa para este total.</span>
        )
      )}
      {r.maximo > r.minimo && r.pontuacao !== null && (
        <div
          aria-hidden
          className="relative h-2 overflow-hidden rounded-full bg-superficie"
          title={`${fmt(r.pontuacao)} de ${fmt(r.maximo)}`}
        >
          <span
            className="absolute inset-y-0 left-0 rounded-full bg-primaria transition-[width]"
            style={{ width: `${((r.pontuacao - r.minimo) / (r.maximo - r.minimo)) * 100}%` }}
          />
        </div>
      )}
      <span className="text-xs text-texto-suave tabular-nums">
        {r.respondidas} de {r.total} perguntas respondidas
      </span>
      {r.alertas.map((a) => (
        <p
          key={a.item}
          role="alert"
          className="m-0 flex gap-2 rounded-ui bg-perigo-fundo p-2.5 text-xs text-perigo"
        >
          <TriangleAlert size={15} aria-hidden className="shrink-0" />
          <span>
            Pergunta {a.item}: “{a.resposta}”. {a.texto}
          </span>
        </p>
      ))}
    </section>
  );
}

// ─── Histórico ───────────────────────────────────────────────────────────────────────────

function Historico({
  ficha,
  aplicacoes,
  corrigir,
  recarregar,
}: {
  ficha: FichaPaciente;
  aplicacoes: Aplicacao[];
  corrigir: (a: Aplicacao) => void;
  recarregar: () => void;
}) {
  if (aplicacoes.length === 0)
    return (
      <p className="m-0 px-1 text-sm text-texto-suave">
        Nenhum questionário aplicado neste paciente ainda.
      </p>
    );
  // Agrupa por questionário, na ordem da aplicação mais recente.
  const grupos = new Map<string, Aplicacao[]>();
  for (const a of aplicacoes)
    grupos.set(a.questionarioId, [...(grupos.get(a.questionarioId) ?? []), a]);
  return (
    <div className="flex flex-col gap-4">
      {[...grupos.values()].map((lista) => {
        const ultima = lista[0];
        if (!ultima) return null;
        return (
          <section
            key={ultima.questionarioId}
            aria-label={`Histórico: ${ultima.nome}`}
            className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
          >
            <h3 className="m-0 text-base font-semibold">
              {ultima.nome}
              <span className="ml-2 text-xs font-normal text-texto-suave">
                {lista.length} {lista.length === 1 ? 'aplicação' : 'aplicações'}
              </span>
            </h3>
            {lista.length > 1 && <Evolucao aplicacoes={lista} />}
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {lista.map((a) => (
                <LinhaAplicacao
                  key={a.id}
                  a={a}
                  ficha={ficha}
                  corrigir={() => corrigir(a)}
                  recarregar={recarregar}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function LinhaAplicacao({
  a,
  ficha,
  corrigir,
  recarregar,
}: {
  a: Aplicacao;
  ficha: FichaPaciente;
  corrigir: () => void;
  recarregar: () => void;
}) {
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState<{ texto: string; semProfissional: boolean }>();
  const r = a.resultado;

  async function pdf() {
    setGerando(true);
    setErro(undefined);
    try {
      const { arquivo } = await emitirQuestionario(a.id, {
        id: ficha.id,
        nome: ficha.nome,
        codigo: ficha.codigo,
        nascimento: ficha.nascimento_confirmado ? ficha.nascimento : null,
      });
      await entregar(arquivo);
    } catch (x) {
      setErro({ texto: mensagemDe(x), semProfissional: x instanceof FaltaProfissional });
    } finally {
      setGerando(false);
    }
  }

  async function excluir() {
    if (!window.confirm(`Excluir a aplicação de ${dataBr(a.aplicadoEm)}?`)) return;
    await pedir('excluirAplicacao', { id: a.id });
    recarregar();
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-borda-suave bg-superficie p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-sm font-semibold tabular-nums">{dataBr(a.aplicadoEm)}</span>
        <span className="text-sm tabular-nums">
          {r.pontuacao === null ? '–' : fmt(r.pontuacao)}
          <span className="text-texto-suave"> / {fmt(r.maximo)}</span>
        </span>
        {r.faixa && <Etiqueta tom={tomDaFaixa(r.faixa)}>{r.faixa.rotulo}</Etiqueta>}
        {!r.completo && (
          <Etiqueta tom="aviso">
            {r.respondidas} de {r.total}
          </Etiqueta>
        )}
        {r.alertas.length > 0 && (
          <Etiqueta tom="perigo" titulo={r.alertas.map((x) => `Pergunta ${x.item}`).join(', ')}>
            <TriangleAlert size={12} aria-hidden /> Alerta
          </Etiqueta>
        )}
        <span className="ml-auto flex gap-1">
          <Botao
            tamanho="pequeno"
            variante="fantasma"
            disabled={gerando}
            onClick={() => void pdf()}
            aria-label={`PDF da aplicação de ${dataBr(a.aplicadoEm)}`}
          >
            <FileText size={15} aria-hidden /> {gerando ? 'Gerando…' : 'PDF'}
          </Botao>
          <Botao
            tamanho="pequeno"
            variante="fantasma"
            icone
            aria-label={`Corrigir a aplicação de ${dataBr(a.aplicadoEm)}`}
            onClick={corrigir}
          >
            <Pencil size={15} aria-hidden />
          </Botao>
          <Botao
            tamanho="pequeno"
            variante="apagar"
            icone
            aria-label={`Excluir a aplicação de ${dataBr(a.aplicadoEm)}`}
            onClick={() => void excluir()}
          >
            <Trash2 size={15} aria-hidden />
          </Botao>
        </span>
      </div>
      {a.observacoes && (
        <p className="m-0 text-xs whitespace-pre-line text-texto-suave">{a.observacoes}</p>
      )}
      <details>
        <summary className="cursor-pointer text-xs text-texto-suave">Ver respostas</summary>
        <ol className="m-0 mt-2 flex flex-col gap-1 pl-5 text-xs">
          {a.estrutura.itens.map((item) => {
            const n = a.respostas[item.id];
            const o =
              n === null || n === undefined ? undefined : opcoesDoItem(a.estrutura, item)[n];
            return (
              <li key={item.id}>
                {item.texto}:{' '}
                <strong>
                  {o
                    ? `${o.rotulo} (${fmt(pontosDaResposta(a.estrutura, item, n ?? 0) ?? 0)})`
                    : 'sem resposta'}
                </strong>
              </li>
            );
          })}
        </ol>
      </details>
      {erro && (
        <p role="alert" className="m-0 text-xs text-perigo">
          {erro.texto}{' '}
          {erro.semProfissional && (
            <Link to="/configuracoes/profissional" className="text-primaria">
              Preencher agora
            </Link>
          )}
        </p>
      )}
    </li>
  );
}

/** Linha do total ao longo do tempo, com as faixas de fundo (SVG puro, funciona offline). */
function Evolucao({ aplicacoes }: { aplicacoes: Aplicacao[] }) {
  const pontos = [...aplicacoes]
    .reverse()
    .filter((a): a is Aplicacao & { pontuacao: number } => a.pontuacao !== null);
  const ultima = aplicacoes[0];
  if (pontos.length < 2 || !ultima) return null;
  const L = 360;
  const A = 140;
  const ESQ = 34;
  const DIR = 12;
  const TOPO = 10;
  const BASE = A - 22;
  const min = ultima.resultado.minimo;
  const max = Math.max(ultima.resultado.maximo, ...pontos.map((p) => p.pontuacao));
  const y = (v: number) => BASE - ((v - min) / (max - min || 1)) * (BASE - TOPO);
  const x = (i: number) => ESQ + (i * (L - ESQ - DIR)) / (pontos.length - 1);
  const cor: Record<string, string> = {
    sucesso: 'var(--sucesso-fundo)',
    info: 'var(--info-fundo)',
    aviso: 'var(--aviso-fundo)',
    perigo: 'var(--perigo-fundo)',
    neutro: 'var(--superficie)',
  };
  const curto = (d: string) =>
    `${d.slice(8, 10)}/${d.slice(5, 7)}${pontos.length <= 6 ? `/${d.slice(2, 4)}` : ''}`;
  return (
    <figure className="m-0 flex flex-col gap-1">
      <figcaption className="text-xs text-texto-suave">Evolução do resultado</figcaption>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full max-w-xl"
        role="img"
        aria-label={`Evolução: ${pontos.map((p) => `${dataBr(p.aplicadoEm)} ${fmt(p.pontuacao)}${p.faixa ? ` (${p.faixa})` : ''}`).join(', ')}`}
      >
        {ultima.estrutura.faixas.map((f) => {
          const topo = y(Math.min(f.ate, max));
          const fundo = y(Math.max(f.de, min));
          return (
            <g key={`${f.de}-${f.ate}`}>
              <rect
                x={ESQ}
                width={L - ESQ - DIR}
                y={topo}
                height={Math.max(0, fundo - topo)}
                fill={cor[f.tom ?? 'neutro']}
                opacity={0.7}
              />
              <text
                x={ESQ - 8}
                y={fundo}
                dy="-0.2em"
                textAnchor="end"
                fontSize={9}
                fill="var(--texto-suave)"
              >
                {f.de}
              </text>
            </g>
          );
        })}
        <polyline
          points={pontos.map((p, i) => `${x(i)},${y(p.pontuacao)}`).join(' ')}
          fill="none"
          stroke="var(--primaria)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {pontos.map((p, i) => (
          <g key={p.id}>
            <circle cx={x(i)} cy={y(p.pontuacao)} r={3.5} fill="var(--primaria)" />
            <text
              x={x(i)}
              y={y(p.pontuacao) - 7}
              textAnchor="middle"
              fontSize={10}
              fontWeight={600}
              fill="var(--texto)"
            >
              {fmt(p.pontuacao)}
            </text>
            <text
              x={x(i)}
              y={A - 6}
              textAnchor={i === 0 ? 'start' : i === pontos.length - 1 ? 'end' : 'middle'}
              fontSize={9}
              fill="var(--texto-suave)"
            >
              {curto(p.aplicadoEm)}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
