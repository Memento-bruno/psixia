// Configurações › Questionários (pedido do Bruno, 31/10): escalas e inventários com pontuação. A
// psicóloga escreve as perguntas, as respostas com os pontos e as faixas de resultado; ao aplicar
// na ficha do paciente, o Psixia soma sozinho e diz em que faixa o total caiu.
import {
  buracosNasFaixas,
  type EstruturaQuestionario,
  type FaixaResultado,
  INSTRUCAO_IA_QUESTIONARIO,
  type ItemQuestionario,
  juntarRespostaDaIA,
  lerQuestionarioDoTexto,
  limitesDoTotal,
  MODELOS_PRONTOS,
  type OpcaoResposta,
  type QuestionarioLido,
  type TomFaixa,
} from '@psixia/core';
import { Botao, CampoArea, CampoTexto, Etiqueta, estiloBotao, Info, Segmentado } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ClipboardCheck,
  Copy,
  FileUp,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { carregarModulo } from '../app/carregarModulo';
import { pedirIAComInstrucao, situacaoIA } from '../app/ia';
import { pedir } from '../banco/cliente';
import type { Questionario, ResumoQuestionario } from '../banco/questionarios';
import { CabecalhoInterno, Carregando, CorpoTela, LISTA_CARTAO, SECAO } from './comum';

const mensagemDe = (e: unknown) => String((e as Error)?.message ?? e);

/** Por que nenhum teste real vem pronto: aparece na lista e no editor. */
export const AVISO_DIREITOS =
  'O Psixia dá as ferramentas e um exemplo fictício; nenhum teste real vem pronto. Instrumentos como o Inventário de Ansiedade de Beck têm direitos autorais e, no Brasil, testes psicológicos são regulados pelo CFP (SATEPSI): monte ou importe só o que você tem direito de usar.';

export const NOME_TOM: Record<TomFaixa, string> = {
  sucesso: 'Verde',
  info: 'Azul',
  aviso: 'Amarelo',
  perigo: 'Vermelho',
  neutro: 'Cinza',
};

// ─── Lista ───────────────────────────────────────────────────────────────────────────────

export function TelaQuestionarios({ paciente }: { paciente?: string | undefined }) {
  const [lista, setLista] = useState<ResumoQuestionario[]>();
  const [erro, setErro] = useState<string>();
  const navegar = useNavigate();

  useEffect(() => {
    pedir('listarQuestionarios', {}).then(setLista);
  }, []);

  // Toque duplo no modelo criava dois questionários (teste 10.2, 26/11): um de cada vez.
  const criando = useRef(false);

  async function criar(origem?: string) {
    if (criando.current) return;
    criando.current = true;
    setErro(undefined);
    try {
      const id = await pedir('criarQuestionario', origem ? { origem } : {});
      await navegar({
        to: '/configuracoes/questionarios/$id',
        params: { id },
        search: paciente ? { paciente } : {},
      });
    } catch (x) {
      setErro(mensagemDe(x));
    } finally {
      criando.current = false;
    }
  }

  if (!lista) return <Carregando />;
  const ativos = lista.filter((q) => !q.arquivado);
  const arquivados = lista.filter((q) => q.arquivado);
  return (
    <>
      <CabecalhoInterno
        voltar={
          paciente
            ? { rotulo: 'Paciente', link: { to: '/pacientes/$id', params: { id: paciente } } }
            : { rotulo: 'Configurações', link: { to: '/configuracoes' } }
        }
        titulo="Questionários"
        info="Escalas e inventários com pontuação. Você monta as perguntas, os pontos de cada resposta e as faixas de resultado; na ficha do paciente, em Questionários, o Psixia soma sozinho, mostra a faixa e guarda o histórico com gráfico e PDF."
      />
      <CorpoTela>
        {ativos.length > 0 ? (
          <ul aria-label="Questionários" className={LISTA_CARTAO}>
            {ativos.map((q) => (
              <ItemQuestionarioLista key={q.id} q={q} paciente={paciente} />
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-texto-suave">
            Nenhum questionário ainda. Comece de um modelo abaixo ou do zero.
          </p>
        )}
        <ImportarPdf paciente={paciente} />
        <section aria-label="Criar questionário" className="flex flex-col gap-3">
          <div className="flex items-center gap-1.5">
            <h2 className="m-0 text-base font-semibold">Novo questionário</h2>
            <Info rotulo="Sobre os modelos e direitos autorais">{AVISO_DIREITOS}</Info>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <CartaoModelo
              titulo="Em branco"
              texto="Do zero: suas perguntas, respostas e faixas."
              aoEscolher={() => void criar()}
            />
            {MODELOS_PRONTOS.map((m) => (
              <CartaoModelo
                key={m.origem}
                titulo={m.nome}
                texto={m.sobre}
                etiqueta="Exemplo fictício"
                aoEscolher={() => void criar(m.origem)}
              />
            ))}
          </div>
          {erro && (
            <p role="alert" className="m-0 text-sm text-perigo">
              {erro}
            </p>
          )}
        </section>
        {arquivados.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-texto-suave">
              Arquivados ({arquivados.length})
            </summary>
            <ul className={`${LISTA_CARTAO} mt-2`}>
              {arquivados.map((q) => (
                <ItemQuestionarioLista key={q.id} q={q} paciente={paciente} />
              ))}
            </ul>
          </details>
        )}
      </CorpoTela>
    </>
  );
}

function CartaoModelo({
  titulo,
  texto,
  etiqueta,
  aoEscolher,
}: {
  titulo: string;
  texto: string;
  etiqueta?: string;
  aoEscolher: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-borda bg-superficie-elevada p-4">
      <span className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold">{titulo}</span>
        {etiqueta && <Etiqueta tom={'info'}>{etiqueta}</Etiqueta>}
      </span>
      <span className="flex-1 text-xs text-texto-suave">{texto}</span>
      <Botao tamanho="medio" className="w-fit" onClick={aoEscolher} aria-label={`Usar: ${titulo}`}>
        <Plus size={16} aria-hidden /> Usar este
      </Botao>
    </div>
  );
}

function ItemQuestionarioLista({
  q,
  paciente,
}: {
  q: ResumoQuestionario;
  paciente?: string | undefined;
}) {
  return (
    <li className="border-b border-borda">
      <Link
        to="/configuracoes/questionarios/$id"
        params={{ id: q.id }}
        search={paciente ? { paciente } : {}}
        className="flex min-h-11 items-center gap-3 px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <ClipboardCheck size={18} aria-hidden className="shrink-0 text-primaria" />
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">{q.nome}</span>
          <span className="text-xs text-texto-suave">
            {[
              q.sigla,
              `${q.perguntas} ${q.perguntas === 1 ? 'pergunta' : 'perguntas'}`,
              q.aplicacoes
                ? `aplicado ${q.aplicacoes} ${q.aplicacoes === 1 ? 'vez' : 'vezes'}`
                : 'ainda não aplicado',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
    </li>
  );
}

// ─── Editor ──────────────────────────────────────────────────────────────────────────────

let contador = 0;
const novoId = () => `i${Date.now().toString(36)}${(contador++).toString(36)}`;

export function TelaEditarQuestionario({
  id,
  paciente,
}: {
  id: string;
  paciente?: string | undefined;
}) {
  const [q, setQ] = useState<Questionario | null>();
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [e, setE] = useState<EstruturaQuestionario>();
  const [mudou, setMudou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: 'ok' | 'erro'; texto: string }>();
  const navegar = useNavigate();
  const duplicando = useRef(false);

  useEffect(() => {
    pedir('obterQuestionario', { id }).then((r) => {
      setQ(r);
      if (r) {
        setNome(r.nome);
        setSigla(r.sigla ?? '');
        setE(r.estrutura);
      }
    });
  }, [id]);

  if (q === undefined) return <Carregando />;
  if (q === null || !e)
    return (
      <p className="px-4 py-8 text-center text-sm text-texto-suave">Questionário não encontrado.</p>
    );

  const mudar = (f: (x: EstruturaQuestionario) => EstruturaQuestionario) => {
    setE(f(e));
    setMudou(true);
    setAviso(undefined);
  };
  const mudarItem = (i: number, f: (x: ItemQuestionario) => ItemQuestionario) =>
    mudar((x) => ({ ...x, itens: x.itens.map((it, n) => (n === i ? f(it) : it)) }));
  const mover = (i: number, d: -1 | 1) =>
    mudar((x) => {
      const itens = [...x.itens];
      const [it] = itens.splice(i, 1);
      if (it) itens.splice(i + d, 0, it);
      return { ...x, itens };
    });

  async function salvar() {
    if (!e || !q) return;
    setSalvando(true);
    setAviso(undefined);
    try {
      await pedir('salvarQuestionario', {
        id,
        dados: { nome, sigla: sigla || null, estrutura: e },
      });
      const novo = await pedir('obterQuestionario', { id });
      setQ(novo);
      if (novo) setE(novo.estrutura);
      setMudou(false);
      setAviso({ tom: 'ok', texto: 'Questionário salvo.' });
    } catch (x) {
      setAviso({ tom: 'erro', texto: mensagemDe(x) });
    } finally {
      setSalvando(false);
    }
  }

  async function duplicar() {
    if (!e || duplicando.current) return;
    duplicando.current = true;
    try {
      const novo = await pedir('criarQuestionario', {
        ...(q?.origem ? { origem: q.origem } : {}),
        dados: { nome: `${nome} (cópia)`, sigla: sigla || null, estrutura: e },
      });
      await navegar({
        to: '/configuracoes/questionarios/$id',
        params: { id: novo },
        search: paciente ? { paciente } : {},
      });
    } catch (x) {
      setAviso({ tom: 'erro', texto: mensagemDe(x) });
    } finally {
      duplicando.current = false;
    }
  }

  async function arquivar() {
    if (!q) return;
    await pedir('arquivarQuestionario', { id, arquivar: !q.arquivado });
    setQ({ ...q, arquivado: !q.arquivado });
  }

  async function excluir() {
    if (!window.confirm('Excluir este questionário? Ele ainda não foi aplicado em ninguém.'))
      return;
    try {
      await pedir('excluirQuestionario', { id });
      await navegar({ to: '/configuracoes/questionarios', search: paciente ? { paciente } : {} });
    } catch (x) {
      setAviso({ tom: 'erro', texto: mensagemDe(x) });
    }
  }

  const { minimo, maximo } = limitesDoTotal(e);
  const buraco = buracosNasFaixas(e);
  const botaoSalvar = (
    <Botao variante="primaria" disabled={salvando || !mudou} onClick={() => void salvar()}>
      <Save size={16} aria-hidden />
      {salvando ? 'Salvando…' : 'Salvar'}
    </Botao>
  );

  return (
    <>
      <CabecalhoInterno
        voltar={{
          rotulo: 'Questionários',
          link: { to: '/configuracoes/questionarios', search: paciente ? { paciente } : {} },
        }}
        titulo={nome || 'Questionário'}
        subtitulo={`${e.itens.length} ${e.itens.length === 1 ? 'pergunta' : 'perguntas'} · total de ${minimo} a ${maximo}${q.aplicacoes ? ` · aplicado ${q.aplicacoes} ${q.aplicacoes === 1 ? 'vez' : 'vezes'}` : ''}`}
        info={AVISO_DIREITOS}
        acao={botaoSalvar}
      />
      <div className="flex flex-col gap-6 px-4 pt-4 pb-8 lg:px-6">
        {q.aplicacoes > 0 && (
          <p className="m-0 rounded-ui bg-info-fundo p-3 text-sm text-info">
            Já aplicado. Pode mudar à vontade: as aplicações antigas continuam com as perguntas e os
            pontos de quando foram feitas.
          </p>
        )}
        {paciente && !mudou && (
          <Link
            to="/pacientes/$id"
            params={{ id: paciente }}
            search={{ secao: 'questionarios', aplicar: id }}
            className={`${estiloBotao({ variante: 'suave' })} w-fit`}
          >
            <ClipboardCheck size={16} aria-hidden /> Aplicar no paciente
          </Link>
        )}

        <Bloco titulo="Sobre">
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem]">
            <CampoTexto
              rotulo="Nome"
              value={nome}
              onChange={(x) => {
                setNome(x.target.value);
                setMudou(true);
              }}
            />
            <CampoTexto
              rotulo="Sigla"
              ajuda="Curta, aparece no histórico e no gráfico (ex.: EFE)."
              value={sigla}
              maxLength={16}
              onChange={(x) => {
                setSigla(x.target.value);
                setMudou(true);
              }}
            />
          </div>
          <CampoArea
            rotulo="Instrução para o paciente"
            ajuda="O que se lê antes das perguntas."
            value={e.instrucao}
            onChange={(x) => mudar((y) => ({ ...y, instrucao: x.target.value }))}
          />
          <div className="flex max-w-sm flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-sm font-medium">
              Resultado
              <Info rotulo="Sobre o cálculo">
                Soma: os pontos de todas as respostas somados (o comum nas escalas e inventários).
                Média: a soma dividida pelo número de perguntas respondidas.
              </Info>
            </span>
            <Segmentado<'soma' | 'media'>
              rotulo="Cálculo do resultado"
              valor={e.calculo}
              aoMudar={(c) => mudar((y) => ({ ...y, calculo: c }))}
              opcoes={[
                { valor: 'soma', rotulo: 'Soma dos pontos' },
                { valor: 'media', rotulo: 'Média' },
              ]}
            />
          </div>
        </Bloco>

        <Bloco
          titulo="Respostas e pontos"
          info="As respostas que valem para todas as perguntas (ex.: Nada = 0, Muito = 3). Uma pergunta pode ter respostas próprias."
        >
          <EditorOpcoes opcoes={e.opcoes} aoMudar={(opcoes) => mudar((y) => ({ ...y, opcoes }))} />
        </Bloco>

        <Bloco titulo={`Perguntas (${e.itens.length})`}>
          <ol className="m-0 flex list-none flex-col gap-3 p-0">
            {e.itens.map((item, i) => (
              <li key={item.id} className="flex flex-col gap-2 rounded-ui border border-borda p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-2.5 w-6 shrink-0 text-right text-sm font-semibold text-texto-suave tabular-nums">
                    {i + 1}.
                  </span>
                  <textarea
                    aria-label={`Pergunta ${i + 1}`}
                    value={item.texto}
                    rows={2}
                    onChange={(x) => mudarItem(i, (it) => ({ ...it, texto: x.target.value }))}
                    className="min-w-0 flex-1 rounded-ui border border-transparent bg-superficie px-3 py-2 text-[15px] text-texto outline-none focus:border-primaria"
                  />
                  <div className="flex shrink-0 flex-col gap-1 sm:flex-row">
                    <Botao
                      tamanho="pequeno"
                      variante="fantasma"
                      icone
                      aria-label="Subir"
                      disabled={i === 0}
                      onClick={() => mover(i, -1)}
                    >
                      <ArrowUp size={15} aria-hidden />
                    </Botao>
                    <Botao
                      tamanho="pequeno"
                      variante="fantasma"
                      icone
                      aria-label="Descer"
                      disabled={i === e.itens.length - 1}
                      onClick={() => mover(i, 1)}
                    >
                      <ArrowDown size={15} aria-hidden />
                    </Botao>
                    <Botao
                      tamanho="pequeno"
                      variante="apagar"
                      icone
                      aria-label={`Apagar a pergunta ${i + 1}`}
                      onClick={() =>
                        mudar((y) => ({ ...y, itens: y.itens.filter((_, n) => n !== i) }))
                      }
                    >
                      <Trash2 size={15} aria-hidden />
                    </Botao>
                  </div>
                </div>
                <details className="pl-8">
                  <summary className="cursor-pointer text-xs text-texto-suave">
                    Opções desta pergunta
                    {[
                      item.invertido ? 'invertida' : null,
                      item.opcoes?.length ? 'respostas próprias' : null,
                      item.alertaAPartirDe !== undefined ? 'com alerta' : null,
                    ]
                      .filter(Boolean)
                      .map((t) => ` · ${t}`)
                      .join('')}
                  </summary>
                  <div className="mt-2 flex flex-col gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={!!item.invertido}
                        onChange={(x) =>
                          mudarItem(i, (it) => {
                            const { invertido: _, ...resto } = it;
                            return x.target.checked ? { ...resto, invertido: true } : resto;
                          })
                        }
                      />
                      Pontuação invertida (a resposta de mais pontos vale o mínimo)
                    </label>
                    <label className="flex flex-wrap items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={item.alertaAPartirDe !== undefined}
                        onChange={(x) =>
                          mudarItem(i, (it) => {
                            const { alertaAPartirDe: _, ...resto } = it;
                            return x.target.checked ? { ...resto, alertaAPartirDe: 1 } : resto;
                          })
                        }
                      />
                      Avisar quando a resposta valer
                      <input
                        type="number"
                        aria-label="Pontos para avisar"
                        disabled={item.alertaAPartirDe === undefined}
                        value={item.alertaAPartirDe ?? ''}
                        onChange={(x) =>
                          mudarItem(i, (it) => ({ ...it, alertaAPartirDe: Number(x.target.value) }))
                        }
                        className="h-9 w-16 rounded-ui border border-transparent bg-superficie px-2 text-sm outline-none focus:border-primaria disabled:opacity-50"
                      />
                      pontos ou mais
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={!!item.opcoes?.length}
                        onChange={(x) =>
                          mudarItem(i, (it) => {
                            const { opcoes: _, ...resto } = it;
                            return x.target.checked
                              ? { ...resto, opcoes: e.opcoes.map((o) => ({ ...o })) }
                              : resto;
                          })
                        }
                      />
                      Respostas próprias (diferentes das do questionário)
                    </label>
                    {item.opcoes?.length ? (
                      <EditorOpcoes
                        opcoes={item.opcoes}
                        aoMudar={(opcoes) => mudarItem(i, (it) => ({ ...it, opcoes }))}
                      />
                    ) : null}
                  </div>
                </details>
              </li>
            ))}
          </ol>
          <Botao
            className="w-fit"
            onClick={() =>
              mudar((y) => ({ ...y, itens: [...y.itens, { id: novoId(), texto: '' }] }))
            }
          >
            <Plus size={16} aria-hidden /> Pergunta
          </Botao>
        </Bloco>

        <Bloco
          titulo="Faixas de resultado"
          info="Em que faixa cai cada total. Os dois números entram na faixa: 0 a 4, 5 a 9…"
        >
          <p className="m-0 text-xs text-texto-suave tabular-nums">
            Com estas perguntas, o resultado vai de {minimo} a {maximo}.
          </p>
          <EditorFaixas faixas={e.faixas} aoMudar={(faixas) => mudar((y) => ({ ...y, faixas }))} />
          {buraco && <p className="m-0 text-xs text-aviso">{buraco}</p>}
        </Bloco>

        <Bloco titulo="Fonte e observações">
          <CampoArea
            rotulo="Referência"
            ajuda="Autores, manual, pontos de corte. Sai no fim do PDF."
            value={e.referencia ?? ''}
            onChange={(x) => mudar((y) => ({ ...y, referencia: x.target.value }))}
          />
        </Bloco>

        {aviso && (
          <p
            role={aviso.tom === 'erro' ? 'alert' : 'status'}
            className={`m-0 text-sm ${aviso.tom === 'erro' ? 'text-perigo' : 'text-sucesso'}`}
          >
            {aviso.texto}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {botaoSalvar}
          <Botao onClick={() => void duplicar()}>
            <Copy size={16} aria-hidden /> Duplicar
          </Botao>
          <Botao onClick={() => void arquivar()}>
            {q.arquivado ? (
              <>
                <ArchiveRestore size={16} aria-hidden /> Desarquivar
              </>
            ) : (
              <>
                <Archive size={16} aria-hidden /> Arquivar
              </>
            )}
          </Botao>
          {q.aplicacoes === 0 && (
            <Botao variante="perigo" onClick={() => void excluir()}>
              <Trash2 size={16} aria-hidden /> Excluir
            </Botao>
          )}
        </div>
      </div>
    </>
  );
}

function Bloco({ titulo, info, children }: { titulo: string; info?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4">
      <h2 className="m-0 flex items-center gap-1.5 text-base font-semibold">
        {titulo}
        {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
      </h2>
      {children}
    </section>
  );
}

const ENTRADA =
  'h-10 min-w-0 rounded-ui border border-transparent bg-superficie px-3 text-[15px] text-texto outline-none focus:border-primaria';

function EditorOpcoes({
  opcoes,
  aoMudar,
}: {
  opcoes: OpcaoResposta[];
  aoMudar: (o: OpcaoResposta[]) => void;
}) {
  const mudar = (i: number, o: Partial<OpcaoResposta>) =>
    aoMudar(opcoes.map((x, n) => (n === i ? { ...x, ...o } : x)));
  return (
    <div className="flex flex-col gap-2">
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {opcoes.map((o, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: as respostas não têm id; a posição é a chave.
          <li key={i} className="flex items-center gap-2">
            <input
              aria-label={`Resposta ${i + 1}`}
              value={o.rotulo}
              placeholder="Texto da resposta"
              onChange={(x) => mudar(i, { rotulo: x.target.value })}
              className={`${ENTRADA} flex-1`}
            />
            <input
              type="number"
              step="any"
              aria-label={`Pontos da resposta ${i + 1}`}
              value={Number.isFinite(o.pontos) ? o.pontos : ''}
              onChange={(x) =>
                mudar(i, { pontos: x.target.value === '' ? Number.NaN : Number(x.target.value) })
              }
              className={`${ENTRADA} w-20 text-right tabular-nums`}
            />
            <span className="w-10 text-xs text-texto-suave">pontos</span>
            <Botao
              tamanho="pequeno"
              variante="apagar"
              icone
              aria-label={`Apagar a resposta ${i + 1}`}
              onClick={() => aoMudar(opcoes.filter((_, n) => n !== i))}
            >
              <Trash2 size={15} aria-hidden />
            </Botao>
          </li>
        ))}
      </ul>
      <Botao
        tamanho="medio"
        className="w-fit"
        onClick={() => {
          const ultimo = opcoes.at(-1)?.pontos;
          aoMudar([
            ...opcoes,
            { rotulo: '', pontos: Number.isFinite(ultimo) ? (ultimo ?? 0) + 1 : 0 },
          ]);
        }}
      >
        <Plus size={16} aria-hidden /> Resposta
      </Botao>
    </div>
  );
}

const TONS: TomFaixa[] = ['sucesso', 'info', 'aviso', 'perigo', 'neutro'];

function EditorFaixas({
  faixas,
  aoMudar,
}: {
  faixas: FaixaResultado[];
  aoMudar: (f: FaixaResultado[]) => void;
}) {
  const mudar = (i: number, f: Partial<FaixaResultado>) =>
    aoMudar(faixas.map((x, n) => (n === i ? { ...x, ...f } : x)));
  const num = (v: string) => (v === '' ? Number.NaN : Number(v));
  return (
    <div className="flex flex-col gap-2">
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {faixas.map((f, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: as faixas não têm id; a posição é a chave.
          <li key={i} className="flex flex-col gap-2 rounded-ui border border-borda-suave p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-texto-suave">De</span>
              <input
                type="number"
                step="any"
                aria-label={`Faixa ${i + 1}: de`}
                value={Number.isFinite(f.de) ? f.de : ''}
                onChange={(x) => mudar(i, { de: num(x.target.value) })}
                className={`${ENTRADA} w-20 text-right tabular-nums`}
              />
              <span className="text-sm text-texto-suave">até</span>
              <input
                type="number"
                step="any"
                aria-label={`Faixa ${i + 1}: até`}
                value={Number.isFinite(f.ate) ? f.ate : ''}
                onChange={(x) => mudar(i, { ate: num(x.target.value) })}
                className={`${ENTRADA} w-20 text-right tabular-nums`}
              />
              <input
                aria-label={`Faixa ${i + 1}: nome`}
                placeholder="Nome (ex.: Leve)"
                value={f.rotulo}
                onChange={(x) => mudar(i, { rotulo: x.target.value })}
                className={`${ENTRADA} min-w-32 flex-1`}
              />
              <select
                aria-label={`Faixa ${i + 1}: cor`}
                value={f.tom ?? 'neutro'}
                onChange={(x) => mudar(i, { tom: x.target.value as TomFaixa })}
                className={`${ENTRADA} w-28`}
              >
                {TONS.map((t) => (
                  <option key={t} value={t}>
                    {NOME_TOM[t]}
                  </option>
                ))}
              </select>
              <Botao
                tamanho="pequeno"
                variante="apagar"
                icone
                aria-label={`Apagar a faixa ${i + 1}`}
                onClick={() => aoMudar(faixas.filter((_, n) => n !== i))}
              >
                <Trash2 size={15} aria-hidden />
              </Botao>
            </div>
            <input
              aria-label={`Faixa ${i + 1}: interpretação`}
              placeholder="Interpretação (opcional, sai no resultado e no PDF)"
              value={f.texto ?? ''}
              onChange={(x) => mudar(i, { texto: x.target.value })}
              className={ENTRADA}
            />
          </li>
        ))}
      </ul>
      <Botao
        tamanho="medio"
        className="w-fit"
        onClick={() => {
          const ultima = faixas.at(-1);
          const de = ultima && Number.isFinite(ultima.ate) ? ultima.ate + 1 : 0;
          aoMudar([
            ...faixas,
            { de, ate: de, rotulo: '', tom: TONS[Math.min(faixas.length, 3)] ?? 'neutro' },
          ]);
        }}
      >
        <Plus size={16} aria-hidden /> Faixa
      </Botao>
    </div>
  );
}

/** Para a tela do paciente: a cor da etiqueta de uma faixa. */
export const tomDaFaixa = (f: FaixaResultado | null | undefined): TomFaixa => f?.tom ?? 'neutro';

// ─── Importar de um PDF ──────────────────────────────────────────────────────────────────

/** Sobe o PDF do questionário (ou cola o texto) e o Psixia monta as perguntas para revisar. */
function ImportarPdf({ paciente }: { paciente?: string | undefined }) {
  const [lido, setLido] = useState<{ q: QuestionarioLido; texto: string; arquivo: string }>();
  const [colado, setColado] = useState('');
  const [lendo, setLendo] = useState<string>();
  const [ia, setIa] = useState(false);
  const [erro, setErro] = useState<string>();
  const navegar = useNavigate();
  // Toque duplo em "Criar e revisar" criava dois questionários (teste 10.2, 26/11).
  const criando = useRef(false);

  useEffect(() => {
    if (lido) situacaoIA().then((s) => setIa(s === 'pronta'));
  }, [lido]);

  function ler(texto: string, arquivo: string) {
    setErro(undefined);
    if (!texto.trim()) {
      setLido(undefined);
      setErro(
        'Este PDF não tem texto (parece uma foto ou digitalização). Copie o texto do teste e cole em "Colar o texto".',
      );
      return;
    }
    setLido({
      q: lerQuestionarioDoTexto(texto, arquivo === 'texto colado' ? 'texto' : 'pdf'),
      texto,
      arquivo,
    });
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    setLendo('Lendo o arquivo…');
    setErro(undefined);
    try {
      const dados = await arquivo.arrayBuffer();
      const ehTexto = arquivo.type.startsWith('text/') || /\.txt$/i.test(arquivo.name);
      const texto = ehTexto
        ? new TextDecoder().decode(dados)
        : await (await carregarModulo(() => import('../app/lerPdf'))).textoDoPdf(dados);
      ler(texto, arquivo.name);
    } catch (x) {
      setErro(`Não deu para ler o arquivo: ${mensagemDe(x)}`);
    } finally {
      setLendo(undefined);
    }
  }

  async function organizarComIA() {
    if (!lido) return;
    setLendo('A IA do aparelho está organizando… pode levar um minuto.');
    try {
      const resposta = await pedirIAComInstrucao(
        INSTRUCAO_IA_QUESTIONARIO,
        lido.texto.slice(0, 12_000),
      );
      setLido({ ...lido, q: juntarRespostaDaIA(resposta, lido.q) });
    } catch (x) {
      setErro(`A IA não conseguiu: ${mensagemDe(x)}`);
    } finally {
      setLendo(undefined);
    }
  }

  async function criar() {
    if (!lido || criando.current) return;
    criando.current = true;
    setErro(undefined);
    try {
      const id = await pedir('criarQuestionario', {
        origem: 'importado',
        dados: { nome: lido.q.nome, sigla: lido.q.sigla, estrutura: lido.q.estrutura },
      });
      await navegar({
        to: '/configuracoes/questionarios/$id',
        params: { id },
        search: paciente ? { paciente } : {},
      });
    } catch (x) {
      setErro(mensagemDe(x));
    } finally {
      criando.current = false;
    }
  }

  const q = lido?.q;
  return (
    <section aria-label="Importar de um PDF" className={SECAO}>
      <div className="flex items-center gap-1.5">
        <h2 className="m-0 text-base font-semibold">Importar de um PDF</h2>
        <Info rotulo="Sobre importar de um PDF">
          Suba o PDF do teste que você tem e o Psixia monta as perguntas, as respostas com os pontos
          e as faixas para você revisar. O arquivo é lido aqui no aparelho e não é enviado para
          lugar nenhum. Use só material que você tem direito de usar (cópia licenciada).
        </Info>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={estiloBotao({ variante: 'secundaria' })}>
          <FileUp size={16} aria-hidden /> Escolher PDF
          <input
            type="file"
            accept="application/pdf,.pdf,text/plain,.txt"
            className="sr-only"
            aria-label="PDF do questionário"
            onChange={(e) => {
              void escolherArquivo(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {lendo && (
          <span role="status" className="text-sm text-texto-suave">
            {lendo}
          </span>
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-texto-suave">Colar o texto</summary>
        <div className="mt-2 flex flex-col gap-2">
          <CampoArea
            rotulo="Texto do questionário"
            value={colado}
            rows={8}
            onChange={(e) => setColado(e.target.value)}
            placeholder={
              '1. Primeira pergunta\n2. Segunda pergunta\n…\n0 = Nada\n1 = Pouco\n…\n0 a 4 Mínimo'
            }
          />
          <Botao
            tamanho="medio"
            className="w-fit"
            disabled={!colado.trim()}
            onClick={() => ler(colado, 'texto colado')}
          >
            Ler o texto
          </Botao>
        </div>
      </details>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      {q && lido && (
        <section
          aria-label="O que o Psixia leu"
          className="flex flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">{q.nome}</span>
            <span className="text-xs text-texto-suave">de {lido.arquivo}</span>
          </div>
          <ul className="m-0 flex flex-col gap-1 pl-5 text-sm">
            <li>
              {q.estrutura.itens.length} {q.estrutura.itens.length === 1 ? 'pergunta' : 'perguntas'}
              {q.estrutura.itens[0] ? `, a primeira: “${q.estrutura.itens[0].texto}”` : ''}
            </li>
            <li>
              Respostas: {q.estrutura.opcoes.map((o) => `${o.rotulo} (${o.pontos})`).join(', ')}
              {q.estrutura.itens.some((i) => i.opcoes) &&
                ' · algumas perguntas têm respostas próprias'}
            </li>
            <li>
              Faixas:{' '}
              {q.estrutura.faixas.length
                ? q.estrutura.faixas.map((f) => `${f.de} a ${f.ate} ${f.rotulo}`).join(', ')
                : 'nenhuma'}
            </li>
          </ul>
          {q.avisos.length > 0 && (
            <ul className="m-0 flex flex-col gap-1 rounded-ui bg-aviso-fundo p-3 pl-7 text-xs text-aviso">
              {q.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <Botao variante="primaria" onClick={() => void criar()}>
              Criar e revisar
            </Botao>
            {ia && (
              <Botao disabled={!!lendo} onClick={() => void organizarComIA()}>
                <Sparkles size={16} aria-hidden /> Organizar com a IA do aparelho
              </Botao>
            )}
            <Botao variante="fantasma" onClick={() => setLido(undefined)}>
              Cancelar
            </Botao>
          </div>
        </section>
      )}
    </section>
  );
}
