// Configurações › Formulários: a psicóloga monta a anamnese, o histórico e formulários novos do jeito dela
// (plano §6.2). Arrastar pela alça reordena seções e perguntas, também com o dedo no celular; cada
// pergunta abre ali mesmo para editar, com a prévia de como fica na ficha.
import { Botao, CampoArea, CampoEscolha, CampoTexto, Etiqueta, estiloBotao } from '@psixia/ui';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  ChevronRight,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  type PointerEvent as EventoPonteiro,
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { TipoCampo, ValorCampo } from '../banco/formularios';
import type { CampoEditor, DadosCampo, ModeloEditor, ResumoModelo } from '../banco/modelos';
import { CabecalhoInterno, Carregando, CorpoTela, IconeAlerta, LISTA_CARTAO, SECAO } from './comum';
import { CampoResposta } from './Prontuario';

export const NOME_TIPO: Record<TipoCampo, string> = {
  texto_curto: 'Texto curto',
  texto_longo: 'Texto longo',
  sim_nao: 'Sim ou não',
  sim_nao_detalhe: 'Sim ou não, com detalhe',
  escolha_unica: 'Escolha de uma opção',
  multipla_escolha: 'Várias opções',
  data: 'Data',
  numero: 'Número',
  escala: 'Escala (0 a 10)',
  lista_medicamentos: 'Lista de medicamentos',
  instrucao: 'Texto de instrução (sem resposta)',
};

/** Mesmo agrupamento de `banco/modelos.ts`: com resposta, o tipo só muda dentro do grupo. */
const GRUPO: Record<TipoCampo, string> = {
  texto_curto: 'texto',
  texto_longo: 'texto',
  escolha_unica: 'texto',
  sim_nao: 'sim',
  sim_nao_detalhe: 'sim',
  multipla_escolha: 'lista',
  data: 'data',
  numero: 'numero',
  escala: 'numero',
  lista_medicamentos: 'medicamentos',
  instrucao: 'nenhum',
};

const mensagemDe = (e: unknown) => String((e as Error)?.message ?? e);

// ─── Lista de formulários ────────────────────────────────────────────────────────────────

export function TelaFormularios() {
  const [modelos, setModelos] = useState<ResumoModelo[]>();
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string>();
  const navegar = useNavigate();
  const criando = useRef(false);

  useEffect(() => {
    pedir('listarModelos', {}).then(setModelos);
  }, []);

  async function criar(e: FormEvent) {
    e.preventDefault();
    // Toque duplo em Criar fazia dois formulários iguais (teste 10.5, 26/11): um de cada vez.
    if (criando.current) return;
    criando.current = true;
    setErro(undefined);
    try {
      const id = await pedir('criarModelo', { nome });
      await navegar({ to: '/configuracoes/formularios/$id', params: { id } });
    } catch (x) {
      setErro(mensagemDe(x));
    } finally {
      criando.current = false;
    }
  }

  if (!modelos) return <Carregando />;
  const ativos = modelos.filter((m) => !m.arquivado);
  const arquivados = modelos.filter((m) => m.arquivado);
  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Formulários"
        info="Anamnese, histórico e os formulários que você criar"
      />
      <CorpoTela>
        <ul aria-label="Formulários" className={LISTA_CARTAO}>
          {ativos.map((m) => (
            <ItemModelo key={m.id} m={m} />
          ))}
        </ul>
        <form onSubmit={(e) => void criar(e)} className={`${SECAO} sm:flex-row sm:items-end`}>
          <CampoTexto
            rotulo="Novo formulário"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Anamnese infantil, Triagem"
            erro={erro}
            className="flex-1"
          />
          <Botao type="submit" variante="primaria">
            <Plus size={16} aria-hidden /> Criar
          </Botao>
        </form>
        {arquivados.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-texto-suave">
              Arquivados ({arquivados.length})
            </summary>
            <ul className={`${LISTA_CARTAO} mt-2`}>
              {arquivados.map((m) => (
                <ItemModelo key={m.id} m={m} />
              ))}
            </ul>
          </details>
        )}
      </CorpoTela>
    </>
  );
}

function ItemModelo({ m }: { m: ResumoModelo }) {
  return (
    <li className="border-b border-borda">
      <Link
        to="/configuracoes/formularios/$id"
        params={{ id: m.id }}
        className="flex min-h-11 items-center gap-3 px-4 py-3 text-texto no-underline hover:bg-superficie"
      >
        <span className="flex flex-1 flex-col gap-px">
          <span className="text-sm font-semibold">{m.nome}</span>
          <span className="text-xs text-texto-suave">
            {m.campos} pergunta(s) · {m.respostas} paciente(s) com resposta
          </span>
        </span>
        {m.padrao && <Etiqueta>Padrão</Etiqueta>}
        <ChevronRight size={16} aria-hidden className="text-texto-fraco" />
      </Link>
    </li>
  );
}

// ─── Arrastar com o mouse ou o dedo ──────────────────────────────────────────────────────

type Alvo = { secaoId: string; antesDe: string | null };
type Arraste =
  | { tipo: 'campo'; id: string; alvo: Alvo | null }
  | { tipo: 'secao'; id: string; alvo: { antesDe: string | null } | null };

/**
 * Arrastar pela alça: os itens marcam `data-secao` e `data-campo`; o alvo é o primeiro item cujo
 * meio está abaixo do dedo. Sem biblioteca: são poucas dezenas de itens.
 */
function useArraste(soltar: (a: Arraste) => void) {
  const [arraste, setArraste] = useState<Arraste | null>(null);
  const atual = useRef<Arraste | null>(null);
  const raiz = useRef<HTMLDivElement>(null);

  const calcular = useCallback((y: number) => {
    const a = atual.current;
    const el = raiz.current;
    if (!a || !el) return;
    const secoes = [...el.querySelectorAll<HTMLElement>('[data-secao]')];
    if (a.tipo === 'secao') {
      const depois = secoes.find(
        (s) => s.dataset.secao !== a.id && s.getBoundingClientRect().top + 24 > y,
      );
      atual.current = { ...a, alvo: { antesDe: depois?.dataset.secao ?? null } };
    } else {
      // A seção sob o dedo (ou a mais perto).
      let secao = secoes[0];
      for (const s of secoes) if (s.getBoundingClientRect().top <= y) secao = s;
      if (!secao?.dataset.secao) return;
      const campos = [...secao.querySelectorAll<HTMLElement>('[data-campo]')].filter(
        (c) => c.dataset.campo !== a.id,
      );
      const depois = campos.find((c) => {
        const r = c.getBoundingClientRect();
        return r.top + r.height / 2 > y;
      });
      atual.current = {
        ...a,
        alvo: { secaoId: secao.dataset.secao, antesDe: depois?.dataset.campo ?? null },
      };
    }
    setArraste(atual.current);
  }, []);

  const iniciar = (e: EventoPonteiro, tipo: 'campo' | 'secao', id: string) => {
    e.preventDefault();
    atual.current = { tipo, id, alvo: null } as Arraste;
    setArraste(atual.current);
    const mover = (ev: PointerEvent) => {
      calcular(ev.clientY);
      if (ev.clientY < 70) window.scrollBy(0, -12);
      else if (ev.clientY > window.innerHeight - 70) window.scrollBy(0, 12);
    };
    const fim = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fim);
      window.removeEventListener('pointercancel', cancelar);
      const a = atual.current;
      atual.current = null;
      setArraste(null);
      if (a?.alvo) soltar(a);
    };
    const cancelar = () => {
      atual.current = { ...(atual.current as Arraste), alvo: null };
      fim();
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', fim);
    window.addEventListener('pointercancel', cancelar);
  };

  return { arraste, iniciar, raiz };
}

function Alca({
  rotulo,
  aoIniciar,
}: {
  rotulo: string;
  aoIniciar: (e: EventoPonteiro<HTMLButtonElement>) => void;
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title="Arraste para mudar de lugar"
      onPointerDown={aoIniciar}
      className="inline-flex size-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-ui text-texto-fraco hover:bg-superficie active:cursor-grabbing"
    >
      <GripVertical size={18} aria-hidden />
    </button>
  );
}

const Marca = () => <div aria-hidden className="mx-3 h-0.5 rounded bg-primaria" />;

// ─── Editor de um formulário ─────────────────────────────────────────────────────────────

export function TelaEditarFormulario({ id }: { id: string }) {
  const app = useSessao();
  const [modelo, setModelo] = useState<ModeloEditor | null>();
  const [aberto, setAberto] = useState<string | null>(null);
  const [novaPergunta, setNovaPergunta] = useState<string | null>(null);
  const [erro, setErro] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [verArquivados, setVerArquivados] = useState(false);

  const recarregar = useCallback(async () => {
    setModelo(await pedir('obterModelo', { id }));
  }, [id]);
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  /** Toda mudança: grava, recarrega e atualiza a lista de pacientes (os alertas dependem disso). */
  const fazer = async (fn: () => Promise<unknown>, feito?: string) => {
    setErro(undefined);
    setAviso(undefined);
    try {
      await fn();
      await recarregar();
      await app.recarregar();
      if (feito) setAviso(feito);
      return true;
    } catch (e) {
      setErro(mensagemDe(e));
      return false;
    }
  };

  const { arraste, iniciar, raiz } = useArraste((a) => {
    if (!a.alvo) return;
    if (a.tipo === 'secao')
      void fazer(() => pedir('moverSecao', { id: a.id, antesDe: a.alvo?.antesDe ?? null }));
    else
      void fazer(() =>
        pedir('moverCampo', {
          id: a.id,
          secaoId: (a.alvo as Alvo).secaoId,
          antesDe: (a.alvo as Alvo).antesDe,
        }),
      );
  });

  if (modelo === undefined) return <Carregando />;
  if (modelo === null)
    return (
      <p className="px-4 py-10 text-center text-sm text-texto-suave">Formulário não encontrado.</p>
    );

  const secoes = modelo.secoes.filter((s) => verArquivados || !s.arquivada);
  const totalArquivados =
    modelo.secoes.filter((s) => s.arquivada).length +
    modelo.secoes.flatMap((s) => s.campos).filter((c) => c.arquivado).length;
  const simNao = modelo.secoes
    .flatMap((s) => s.campos)
    .filter((c) => !c.arquivado && (c.tipo === 'sim_nao' || c.tipo === 'sim_nao_detalhe'));

  // Subir e descer sem arrastar (teclado, leitor de tela, ou quem prefere tocar).
  const vizinhos = (campo: CampoEditor) => {
    const secao = modelo.secoes.find((s) => s.campos.some((c) => c.id === campo.id));
    const lista = secao?.campos ?? [];
    const i = lista.findIndex((c) => c.id === campo.id);
    return { secao, lista, i };
  };
  const subir = (campo: CampoEditor) => {
    const { secao, lista, i } = vizinhos(campo);
    if (!secao || i <= 0) return;
    void fazer(() =>
      pedir('moverCampo', { id: campo.id, secaoId: secao.id, antesDe: lista[i - 1]?.id ?? null }),
    );
  };
  const descer = (campo: CampoEditor) => {
    const { secao, lista, i } = vizinhos(campo);
    if (!secao || i < 0 || i >= lista.length - 1) return;
    void fazer(() =>
      pedir('moverCampo', { id: campo.id, secaoId: secao.id, antesDe: lista[i + 2]?.id ?? null }),
    );
  };

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Formulários', link: { to: '/configuracoes/formularios' } }}
        titulo={modelo.nome}
        subtitulo={`Versão ${modelo.versao}${modelo.padrao ? ' · formulário padrão' : ''}`}
        info={
          <>
            Arraste pela alça <GripVertical size={12} aria-hidden className="inline" /> para mudar a
            ordem. Arquivar tira a pergunta do formulário, mas as respostas já dadas continuam no
            prontuário.
          </>
        }
      >
        <CabecalhoModelo modelo={modelo} fazer={fazer} />
      </CabecalhoInterno>
      <div className="flex flex-col gap-3 px-4 py-4" ref={raiz}>
        <div role="status" aria-live="polite">
          {erro && <p className="m-0 rounded-ui bg-perigo-fundo p-3 text-sm text-perigo">{erro}</p>}
          {aviso && <p className="m-0 text-sm text-sucesso">{aviso}</p>}
        </div>
        {totalArquivados > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={verArquivados}
              onChange={(e) => setVerArquivados(e.target.checked)}
            />
            Mostrar arquivados ({totalArquivados})
          </label>
        )}
        {secoes.map((secao) => {
          const campos = secao.campos.filter((c) => verArquivados || !c.arquivado);
          const alvoCampo = arraste?.tipo === 'campo' ? arraste.alvo : null;
          return (
            <div key={secao.id} className="flex flex-col gap-3">
              {arraste?.tipo === 'secao' && arraste.alvo?.antesDe === secao.id && <Marca />}
              <section
                data-secao={secao.id}
                aria-label={`Seção ${secao.titulo}`}
                className={`rounded-ui border border-borda ${
                  arraste?.tipo === 'secao' && arraste.id === secao.id ? 'opacity-50' : ''
                } ${secao.arquivada ? 'border-dashed' : ''}`}
              >
                <CabecalhoSecao
                  titulo={secao.titulo}
                  arquivada={secao.arquivada}
                  aoArrastar={(e) => iniciar(e, 'secao', secao.id)}
                  renomear={(titulo) =>
                    fazer(() => pedir('renomearSecao', { id: secao.id, titulo }))
                  }
                  arquivar={(arquivar) =>
                    fazer(
                      () => pedir('arquivarSecao', { id: secao.id, arquivar }),
                      arquivar ? 'Seção arquivada.' : 'Seção restaurada.',
                    )
                  }
                />
                <ul className="m-0 flex list-none flex-col p-0">
                  {campos.map((c) => (
                    <li key={c.id} data-campo={c.id} className="border-t border-borda-suave">
                      {alvoCampo?.secaoId === secao.id && alvoCampo.antesDe === c.id && <Marca />}
                      <LinhaCampo
                        campo={c}
                        arrastando={arraste?.tipo === 'campo' && arraste.id === c.id}
                        aberto={aberto === c.id}
                        alternar={() => setAberto(aberto === c.id ? null : c.id)}
                        aoArrastar={(e) => iniciar(e, 'campo', c.id)}
                      />
                      {aberto === c.id && (
                        <EditorCampo
                          campo={c}
                          simNao={simNao.filter((x) => x.id !== c.id)}
                          subir={() => subir(c)}
                          descer={() => descer(c)}
                          salvar={async (dados) => {
                            const ok = await fazer(
                              () => pedir('editarCampo', { id: c.id, dados }),
                              'Pergunta salva.',
                            );
                            if (ok) setAberto(null);
                          }}
                          arquivar={(arquivar) =>
                            fazer(
                              () => pedir('arquivarCampo', { id: c.id, arquivar }),
                              arquivar ? 'Pergunta arquivada.' : 'Pergunta restaurada.',
                            )
                          }
                          excluir={async () => {
                            if (!confirm(`Excluir de vez a pergunta "${c.rotulo}"?`)) return;
                            const ok = await fazer(
                              () => pedir('excluirCampo', { id: c.id }),
                              'Pergunta excluída.',
                            );
                            if (ok) setAberto(null);
                          }}
                        />
                      )}
                    </li>
                  ))}
                  {alvoCampo?.secaoId === secao.id && alvoCampo.antesDe === null && <Marca />}
                </ul>
                {!secao.arquivada && (
                  <div className="border-t border-borda-suave px-3 py-2">
                    {novaPergunta === secao.id ? (
                      <EditorCampo
                        simNao={simNao}
                        salvar={async (dados) => {
                          const ok = await fazer(
                            () => pedir('criarCampo', { secaoId: secao.id, dados }),
                            'Pergunta criada.',
                          );
                          if (ok) setNovaPergunta(null);
                        }}
                        cancelar={() => setNovaPergunta(null)}
                      />
                    ) : (
                      <Botao onClick={() => setNovaPergunta(secao.id)}>
                        <Plus size={16} aria-hidden /> Nova pergunta
                      </Botao>
                    )}
                  </div>
                )}
              </section>
            </div>
          );
        })}
        {arraste?.tipo === 'secao' && arraste.alvo?.antesDe === null && <Marca />}
        <NovaSecao
          criar={(titulo) =>
            fazer(() => pedir('criarSecao', { modeloId: modelo.id, titulo }), 'Seção criada.')
          }
        />
      </div>
    </>
  );
}

function CabecalhoModelo({
  modelo,
  fazer,
}: {
  modelo: ModeloEditor;
  fazer: (fn: () => Promise<unknown>, feito?: string) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [nome, setNome] = useState(modelo.nome);
  const [arquivado, setArquivado] = useState<boolean>();
  useEffect(() => {
    if (modelo.padrao) return;
    pedir('listarModelos', {}).then((l) =>
      setArquivado(l.find((m) => m.id === modelo.id)?.arquivado ?? false),
    );
  }, [modelo]);

  if (editando)
    return (
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (await fazer(() => pedir('renomearModelo', { id: modelo.id, nome })))
            setEditando(false);
        }}
        className="flex items-end gap-2"
      >
        <CampoTexto
          rotulo="Nome do formulário"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          className="flex-1"
        />
        <Botao type="submit" variante="primaria">
          Salvar
        </Botao>
      </form>
    );
  return (
    <div className="flex flex-wrap gap-2">
      <Botao onClick={() => setEditando(true)}>
        <Pencil size={16} aria-hidden /> Renomear
      </Botao>
      {!modelo.padrao && arquivado !== undefined && (
        <Botao
          onClick={async () => {
            const arquivar = !arquivado;
            if (await fazer(() => pedir('arquivarModelo', { id: modelo.id, arquivar })))
              setArquivado(arquivar);
          }}
        >
          {arquivado ? (
            <>
              <ArchiveRestore size={16} aria-hidden /> Restaurar formulário
            </>
          ) : (
            <>
              <Archive size={16} aria-hidden /> Arquivar formulário
            </>
          )}
        </Botao>
      )}
    </div>
  );
}

function CabecalhoSecao({
  titulo,
  arquivada,
  aoArrastar,
  renomear,
  arquivar,
}: {
  titulo: string;
  arquivada: boolean;
  aoArrastar: (e: EventoPonteiro<HTMLButtonElement>) => void;
  renomear: (titulo: string) => Promise<boolean>;
  arquivar: (arquivar: boolean) => Promise<boolean>;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(titulo);
  return (
    <div className="flex items-center gap-1 bg-superficie px-1 py-1">
      <Alca rotulo={`Mover a seção ${titulo}`} aoIniciar={aoArrastar} />
      {editando ? (
        <form
          className="flex flex-1 items-end gap-2 py-1"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await renomear(texto)) setEditando(false);
          }}
        >
          <CampoTexto
            rotulo="Título da seção"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="flex-1"
          />
          <Botao type="submit" variante="primaria">
            Salvar
          </Botao>
        </form>
      ) : (
        <>
          <h2 className="m-0 flex-1 truncate text-sm font-semibold">
            {titulo}
            {arquivada && <span className="ml-2 font-normal text-texto-suave">(arquivada)</span>}
          </h2>
          <button
            type="button"
            aria-label={`Renomear a seção ${titulo}`}
            onClick={() => setEditando(true)}
            className={estiloBotao({ variante: 'fantasma', icone: true })}
          >
            <Pencil size={16} aria-hidden />
          </button>
          <button
            type="button"
            aria-label={`${arquivada ? 'Restaurar' : 'Arquivar'} a seção ${titulo}`}
            onClick={() => void arquivar(!arquivada)}
            className={estiloBotao({ variante: 'fantasma', icone: true })}
          >
            {arquivada ? (
              <ArchiveRestore size={16} aria-hidden />
            ) : (
              <Archive size={16} aria-hidden />
            )}
          </button>
        </>
      )}
    </div>
  );
}

function LinhaCampo({
  campo: c,
  arrastando,
  aberto,
  alternar,
  aoArrastar,
}: {
  campo: CampoEditor;
  arrastando: boolean;
  aberto: boolean;
  alternar: () => void;
  aoArrastar: (e: EventoPonteiro<HTMLButtonElement>) => void;
}) {
  return (
    <div className={`flex items-center gap-1 px-1 ${arrastando ? 'opacity-50' : ''}`}>
      <Alca rotulo={`Mover a pergunta ${c.rotulo}`} aoIniciar={aoArrastar} />
      <button
        type="button"
        aria-expanded={aberto}
        onClick={alternar}
        className={`flex min-h-11 min-w-0 flex-1 flex-col items-start gap-0.5 py-2 pr-2 text-left ${
          c.arquivado ? 'text-texto-suave' : ''
        }`}
      >
        <span className="w-full truncate text-sm font-medium">{c.rotulo}</span>
        <span className="flex flex-wrap items-center gap-1 text-xs text-texto-suave">
          {NOME_TIPO[c.tipo]}
          {c.arquivado && <Etiqueta>Arquivada</Etiqueta>}
          {c.alerta && (
            <Etiqueta tom="info">
              <IconeAlerta alerta={c.alerta} />
              {/\p{Extended_Pictographic}/u.test(c.alerta) ? 'Alerta' : `Alerta: ${c.alerta}`}
            </Etiqueta>
          )}
          {c.sensivel && <Etiqueta tom="aviso">Sensível</Etiqueta>}
          {c.mostrarSe && <Etiqueta>Condicional</Etiqueta>}
          {c.respostas > 0 && <span>· {c.respostas} resposta(s)</span>}
        </span>
      </button>
    </div>
  );
}

function NovaSecao({ criar }: { criar: (titulo: string) => Promise<boolean> }) {
  const [titulo, setTitulo] = useState('');
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await criar(titulo)) setTitulo('');
      }}
      className="flex items-end gap-2"
    >
      <CampoTexto
        rotulo="Nova seção"
        value={titulo}
        onChange={(e) => setTitulo(e.target.value)}
        placeholder="Ex.: Rotina, Sono"
        className="flex-1"
      />
      <Botao type="submit">
        <Plus size={16} aria-hidden /> Criar seção
      </Botao>
    </form>
  );
}

const DADOS_VAZIOS: DadosCampo = {
  rotulo: '',
  ajuda: null,
  tipo: 'texto_longo',
  opcoes: {},
  alerta: null,
  sensivel: false,
  mostrarSe: null,
};

/** Editar (ou criar) uma pergunta, com a prévia de como ela aparece na ficha. */
function EditorCampo({
  campo,
  simNao,
  salvar,
  arquivar,
  excluir,
  subir,
  descer,
  cancelar,
}: {
  campo?: CampoEditor;
  simNao: CampoEditor[];
  salvar: (d: DadosCampo) => Promise<void>;
  arquivar?: (arquivar: boolean) => Promise<boolean>;
  excluir?: () => Promise<void>;
  subir?: () => void;
  descer?: () => void;
  cancelar?: () => void;
}) {
  const [d, setD] = useState<DadosCampo>(
    campo
      ? {
          rotulo: campo.rotulo,
          ajuda: campo.ajuda,
          tipo: campo.tipo,
          opcoes: campo.opcoes,
          alerta: campo.alerta,
          sensivel: campo.sensivel,
          mostrarSe: campo.mostrarSe,
        }
      : DADOS_VAZIOS,
  );
  const [escolhas, setEscolhas] = useState((campo?.opcoes.escolhas ?? []).join('\n'));
  const [previa, setPrevia] = useState<ValorCampo>({ texto: null, sim: null });
  const [gravando, setGravando] = useState(false);
  const mudar = (m: Partial<DadosCampo>) => setD((x) => ({ ...x, ...m }));
  const comResposta = (campo?.respostas ?? 0) > 0;
  const tipos = (Object.keys(NOME_TIPO) as TipoCampo[]).filter(
    (t) => !comResposta || !campo || GRUPO[t] === GRUPO[campo.tipo],
  );
  const temEscolhas = d.tipo === 'escolha_unica' || d.tipo === 'multipla_escolha';
  const dados: DadosCampo = {
    ...d,
    opcoes: temEscolhas
      ? {
          escolhas: escolhas
            .split('\n')
            .map((e) => e.trim())
            .filter(Boolean),
        }
      : d.tipo === 'escala'
        ? d.opcoes
        : {},
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setGravando(true);
        try {
          await salvar(dados);
        } finally {
          setGravando(false);
        }
      }}
      aria-label={campo ? `Editar ${campo.rotulo}` : 'Nova pergunta'}
      className="flex flex-col gap-3 bg-superficie-elevada px-3 py-3"
    >
      <CampoTexto
        rotulo="Pergunta"
        value={d.rotulo}
        onChange={(e) => mudar({ rotulo: e.target.value })}
        autoFocus={!campo}
      />
      <CampoEscolha
        rotulo="Tipo de resposta"
        value={d.tipo}
        onChange={(e) => mudar({ tipo: e.target.value as TipoCampo })}
        opcoes={tipos.map((t) => ({ valor: t, rotulo: NOME_TIPO[t] }))}
        ajuda={
          comResposta
            ? 'Já tem respostas: o tipo só muda para um parecido. Para outro, arquive esta e crie uma nova.'
            : undefined
        }
      />
      {temEscolhas && (
        <CampoArea
          rotulo="Opções (uma por linha)"
          value={escolhas}
          onChange={(e) => setEscolhas(e.target.value)}
          rows={4}
        />
      )}
      {d.tipo === 'escala' && (
        <div className="grid grid-cols-2 gap-2">
          <CampoTexto
            rotulo="De"
            type="number"
            value={d.opcoes.min ?? 0}
            onChange={(e) => mudar({ opcoes: { ...d.opcoes, min: Number(e.target.value) } })}
          />
          <CampoTexto
            rotulo="Até"
            type="number"
            value={d.opcoes.max ?? 10}
            onChange={(e) => mudar({ opcoes: { ...d.opcoes, max: Number(e.target.value) } })}
          />
          <CampoTexto
            rotulo="Texto no começo"
            value={d.opcoes.rotuloMin ?? ''}
            placeholder="Ex.: Nada"
            onChange={(e) => mudar({ opcoes: { ...d.opcoes, rotuloMin: e.target.value } })}
          />
          <CampoTexto
            rotulo="Texto no fim"
            value={d.opcoes.rotuloMax ?? ''}
            placeholder="Ex.: Muito"
            onChange={(e) => mudar({ opcoes: { ...d.opcoes, rotuloMax: e.target.value } })}
          />
        </div>
      )}
      <CampoArea
        rotulo={d.tipo === 'instrucao' ? 'Texto da instrução' : 'Explicação (opcional)'}
        value={d.ajuda ?? ''}
        onChange={(e) => mudar({ ajuda: e.target.value || null })}
        rows={2}
      />
      {d.tipo !== 'instrucao' && (
        <>
          <CampoEscolha
            rotulo="Mostrar só quando"
            value={d.mostrarSe ?? ''}
            onChange={(e) => mudar({ mostrarSe: e.target.value || null })}
            opcoes={[
              { valor: '', rotulo: 'Sempre' },
              ...simNao.map((c) => ({ valor: c.id, rotulo: `"${c.rotulo}" for sim` })),
            ]}
          />
          <Opcao
            marcada={d.alerta !== null}
            aoMudar={(sim) =>
              mudar({ alerta: sim ? d.alerta || d.rotulo.slice(0, 8) || 'Alerta' : null })
            }
            titulo="Alerta na lista de pacientes"
            explicacao={
              d.tipo === 'sim_nao' || d.tipo === 'sim_nao_detalhe'
                ? 'Aparece uma etiqueta na lista e na ficha quando a resposta for "sim".'
                : 'Aparece uma etiqueta na lista e na ficha quando a pergunta estiver respondida.'
            }
          >
            {d.alerta !== null && (
              <CampoTexto
                rotulo="Texto da etiqueta (curto)"
                value={d.alerta}
                maxLength={12}
                onChange={(e) => mudar({ alerta: e.target.value })}
              />
            )}
          </Opcao>
          <Opcao
            marcada={d.sensivel}
            aoMudar={(sim) => mudar({ sensivel: sim })}
            titulo="Campo sensível"
            explicacao="Fica borrado na ficha até um toque, para não aparecer por cima do ombro."
          />
        </>
      )}
      <details className="rounded-ui border border-borda bg-fundo">
        <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-texto-suave">
          Prévia na ficha
        </summary>
        <div className="px-3 py-3">
          <CampoResposta
            campo={{
              id: campo?.id ?? 'previa',
              rotulo: dados.rotulo || '(sua pergunta)',
              ajuda: dados.ajuda,
              tipo: dados.tipo,
              opcoes: dados.opcoes,
              alerta: dados.alerta,
              sensivel: false,
              mostrarSe: null,
              chave: null,
            }}
            valor={previa}
            aoMudar={(v) => setPrevia((x) => ({ ...x, ...v }))}
          />
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        <Botao type="submit" variante="primaria" disabled={gravando}>
          {campo ? 'Salvar pergunta' : 'Criar pergunta'}
        </Botao>
        {cancelar && <Botao onClick={cancelar}>Cancelar</Botao>}
        {subir && (
          <Botao onClick={subir} aria-label="Subir">
            <ArrowUp size={16} aria-hidden />
          </Botao>
        )}
        {descer && (
          <Botao onClick={descer} aria-label="Descer">
            <ArrowDown size={16} aria-hidden />
          </Botao>
        )}
        {campo && arquivar && (
          <Botao onClick={() => void arquivar(!campo.arquivado)}>
            {campo.arquivado ? (
              <>
                <ArchiveRestore size={16} aria-hidden /> Restaurar
              </>
            ) : (
              <>
                <Archive size={16} aria-hidden /> Arquivar
              </>
            )}
          </Botao>
        )}
        {campo && excluir && !comResposta && !campo.chave && (
          <Botao onClick={() => void excluir()}>
            <Trash2 size={16} aria-hidden /> Excluir
          </Botao>
        )}
      </div>
    </form>
  );
}

function Opcao({
  marcada,
  aoMudar,
  titulo,
  explicacao,
  children,
}: {
  marcada: boolean;
  aoMudar: (marcada: boolean) => void;
  titulo: string;
  explicacao: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex cursor-pointer items-start gap-2">
        <input
          type="checkbox"
          checked={marcada}
          onChange={(e) => aoMudar(e.target.checked)}
          className="mt-1"
        />
        <span className="flex flex-col">
          <span className="text-sm font-medium">{titulo}</span>
          <span className="text-xs text-texto-suave">{explicacao}</span>
        </span>
      </label>
      {children}
    </div>
  );
}
