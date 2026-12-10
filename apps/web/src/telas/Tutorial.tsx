// Tutorial guiado (pedido do Bruno, 09/12/2026; substitui a janela de 5 passos de 06/11). Começa com
// a escolha entre pular, fazer o tutorial rápido ou o completo. No tour, uma borda dourada mostra onde
// clicar e um cartão explica cada tela; "Pular seção" vai para a próxima parte. O primeiro passo
// (dados profissionais) grava de verdade; do Início em diante a tela mostra um consultório inventado,
// só em memória (app/tutorial.ts), e no fim a pessoa escolhe se o paciente que cadastrou fica.
import { Botao, estiloBotao } from '@psixia/ui';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  type LucideIcon,
  Map as Mapa,
  Rocket,
  SkipForward,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useSessao } from '../app/sessao';
import { emTutorial, entrarNoTutorial, sairDoTutorial } from '../app/tutorial';
import { pedir } from '../banco/cliente';
import {
  type ContextoTutorial,
  type ModoTutorial,
  type PassoTutorial,
  passosDo,
} from './tutorialPassos';

/** Visto o tutorial novo (o de 06/11 usava 'psixia.tutorial'): aparece uma vez para todos. */
export const CHAVE_TUTORIAL = 'psixia.tutorial.v2';
/** Nos testes o tutorial só aparece quando o teste pede (senão cobriria todas as telas). */
export const CHAVE_TUTORIAL_TESTE = 'psixia.tutorial.teste';
/** Configurações › Ajuda e suporte pede o tutorial de novo com este evento. */
export const EVENTO_TUTORIAL = 'psixia:tutorial';

export function refazerTutorial(): void {
  window.dispatchEvent(new Event(EVENTO_TUTORIAL));
}

function lerVisto(): boolean {
  try {
    if (localStorage.getItem(CHAVE_TUTORIAL)) return true;
    if (__TESTE__ && !localStorage.getItem(CHAVE_TUTORIAL_TESTE)) return true;
    return false;
  } catch {
    // Sem armazenamento (janela anônima restrita): não incomodar a cada abertura.
    return true;
  }
}

function marcarVisto() {
  try {
    localStorage.setItem(CHAVE_TUTORIAL, 'visto');
  } catch {
    // Sem armazenamento: nada a guardar.
  }
}

type Fase = 'fechado' | 'escolher' | 'tour' | 'sair' | 'aviso';

const RESERVADOS = new Set(['novo', 'espera', 'supervisao']);

export function Tutorial() {
  const [fase, setFase] = useState<Fase>(() => (lerVisto() ? 'fechado' : 'escolher'));
  const [modo, setModo] = useState<ModoTutorial>('completo');
  const [indice, setIndice] = useState(0);
  const [ctx, setCtx] = useState<ContextoTutorial>({ pacienteExemplo: null, pacienteNovo: null });
  const [nomeNovo, setNomeNovo] = useState('');
  const [guardarNovo, setGuardarNovo] = useState(true);
  const [preparando, setPreparando] = useState(false);
  const [aviso, setAviso] = useState('');
  const sessao = useSessao();
  const navegar = useNavigate();
  const caminho = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    const abrir = () => {
      setFase((f) => (f === 'fechado' ? 'escolher' : f));
    };
    window.addEventListener(EVENTO_TUTORIAL, abrir);
    return () => window.removeEventListener(EVENTO_TUTORIAL, abrir);
  }, []);

  const passos = passosDo(modo);
  const passo = passos[indice];

  const terminar = useCallback(
    async (guardar: boolean) => {
      setPreparando(true);
      let destino = '/';
      let erro: string | undefined;
      try {
        const r = await sairDoTutorial(guardar && ctx.pacienteNovo ? ctx.pacienteNovo : undefined);
        if (r.levado) destino = `/pacientes/${r.levado}`;
        erro = r.erro;
      } catch (e) {
        erro = (e as Error).message;
      }
      marcarVisto();
      await sessao.recarregar().catch(() => {});
      setPreparando(false);
      setCtx({ pacienteExemplo: null, pacienteNovo: null });
      // Fecha antes de ir: com o tour aberto, o passo atual levaria a tela de volta para ele.
      if (erro) {
        setAviso(`O paciente que você cadastrou não foi guardado: ${erro}`);
        setFase('aviso');
      } else setFase('fechado');
      await navegar({ href: destino, replace: true });
    },
    [ctx.pacienteNovo, sessao.recarregar, navegar],
  );

  const avancar = useCallback(() => {
    if (indice >= passos.length - 1) void terminar(guardarNovo);
    else setIndice(indice + 1);
  }, [indice, passos.length, terminar, guardarNovo]);

  // Começo de cada passo: troca para os pacientes inventados (uma vez) e vai à tela do passo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda a cada passo novo
  useEffect(() => {
    if (fase !== 'tour' || !passo) return;
    let vivo = true;
    void (async () => {
      let c = ctx;
      if (passo.inventados && !emTutorial()) {
        setPreparando(true);
        try {
          const exemplo = await entrarNoTutorial();
          c = { ...ctx, pacienteExemplo: exemplo };
          setCtx(c);
          await sessao.recarregar();
        } catch (e) {
          setPreparando(false);
          setAviso(`Não deu para abrir o consultório de exemplo: ${(e as Error).message}`);
          setFase('aviso');
          return;
        }
        setPreparando(false);
      }
      if (!vivo) return;
      const r = typeof passo.rota === 'function' ? passo.rota(c) : passo.rota;
      if (r && location.hash.replace(/^#/, '').split('?')[0] !== r) await navegar({ href: r });
    })();
    return () => {
      vivo = false;
    };
  }, [fase, passo]);

  // Passos que esperam a pessoa salvar um formulário: o endereço muda quando ela salva.
  const anterior = useRef(caminho);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = caminho;
    if (fase !== 'tour' || !passo) return;
    // Chegou à tela do passo seguinte por outro caminho (o menu de baixo, um atalho): segue junto.
    const prox = passos[indice + 1];
    const rotaProx = typeof prox?.rota === 'function' ? prox.rota(ctx) : prox?.rota;
    if (passo.clicarParaSeguir && rotaProx && caminho === rotaProx && antes !== caminho) {
      avancar();
      return;
    }
    if (!passo.esperar) return;
    if (passo.esperar === 'profissional') {
      if (antes === '/configuracoes/profissional' && caminho === '/configuracoes') avancar();
      return;
    }
    const m = /^\/pacientes\/([^/]+)$/.exec(caminho);
    const id = m?.[1];
    if (antes === '/pacientes/novo' && id && !RESERVADOS.has(id)) {
      setCtx((c) => ({ ...c, pacienteNovo: id }));
      void pedir('obterPaciente', { id }).then((p) => setNomeNovo(p?.nome ?? ''));
      avancar();
    }
  }, [caminho, fase, passo, avancar, passos, indice, ctx]);

  if (fase === 'fechado') return null;
  if (fase === 'escolher')
    return (
      <Escolha
        aoEscolher={(m) => {
          if (!m) {
            marcarVisto();
            setFase('fechado');
            return;
          }
          setModo(m);
          setIndice(0);
          setGuardarNovo(true);
          setFase('tour');
        }}
      />
    );
  if (fase === 'aviso')
    return (
      <Cartao
        rect={null}
        cabecalho={null}
        corpo={
          <p role="alert" className="m-0 text-[15px] leading-relaxed">
            {aviso}
          </p>
        }
        rodape={
          <Botao
            variante="primaria"
            onClick={() => {
              if (emTutorial()) void terminar(false);
              setFase('fechado');
            }}
          >
            Entendi
          </Botao>
        }
      />
    );
  if (!passo) return null;
  return (
    <Tour
      passo={passo}
      indice={indice}
      passos={passos}
      preparando={preparando}
      confirmandoSaida={fase === 'sair'}
      nomeNovo={ctx.pacienteNovo ? nomeNovo || 'o paciente que você cadastrou' : null}
      guardarNovo={guardarNovo}
      setGuardarNovo={setGuardarNovo}
      avancar={avancar}
      voltar={() => setIndice((i) => Math.max(0, i - 1))}
      pularSecao={() => {
        const prox = passos.findIndex((p, i) => i > indice && p.secao !== passo.secao);
        if (prox < 0) void terminar(guardarNovo);
        else setIndice(prox);
      }}
      pedirSaida={() => setFase('sair')}
      continuar={() => setFase('tour')}
      sair={() => void terminar(guardarNovo)}
    />
  );
}

// ─── A escolha do começo ────────────────────────────────────────────────────────────────────

function Escolha({ aoEscolher }: { aoEscolher: (m: ModoTutorial | null) => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const escolhido = useRef<ModoTutorial | null>(null);
  useEffect(() => {
    dialogo.current?.showModal();
  }, []);
  const escolher = (m: ModoTutorial | null) => {
    escolhido.current = m;
    dialogo.current?.close();
  };
  const opcao = (
    m: ModoTutorial | null,
    Icone: LucideIcon,
    titulo: string,
    texto: string,
    destaque = false,
  ) => (
    <button
      type="button"
      onClick={() => escolher(m)}
      className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors hover:border-primaria ${
        destaque ? 'border-[#d4a017] bg-[#d4a017]/10' : 'border-borda bg-superficie'
      }`}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-info-fundo text-primaria">
        <Icone size={18} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[15px] font-semibold text-texto">{titulo}</span>
        <span className="text-sm text-texto-suave">{texto}</span>
      </span>
    </button>
  );
  return (
    <dialog
      ref={dialogo}
      aria-label="Conheça o Psixia"
      onClose={() => aoEscolher(escolhido.current)}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border border-borda bg-superficie-elevada p-0 text-texto shadow-ui backdrop:bg-black/40"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-lg font-bold tracking-tight">Boas-vindas ao Psixia</h2>
          <p className="m-0 text-[15px] leading-relaxed text-texto-suave">
            Quer que a gente mostre onde fica cada coisa? O tutorial usa pacientes inventados: nada
            muda nos seus dados, a não ser o que você mesmo salvar.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {opcao(
            'completo',
            Mapa,
            'Tutorial completo (uns 8 minutos)',
            'Passa por tudo com calma: seus dados, Início, Agenda, cadastro de paciente, a ficha inteira, Campanhas, Financeiro e Configurações.',
            true,
          )}
          {opcao(
            'curto',
            Compass,
            'Tutorial rápido (uns 2 minutos)',
            'Uma parada em cada tela, só o principal.',
          )}
          {opcao(
            null,
            Rocket,
            'Pular o tutorial',
            'Dá para fazer depois em Configurações › Ajuda e suporte.',
          )}
        </div>
      </div>
    </dialog>
  );
}

// ─── O tour ─────────────────────────────────────────────────────────────────────────────────

interface Retangulo {
  top: number;
  left: number;
  width: number;
  height: number;
}

const iguais = (a: Retangulo | null, b: Retangulo | null) =>
  a === b ||
  (!!a &&
    !!b &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5);

/** Acha o alvo do passo (esperando a tela carregar) e acompanha a posição dele na tela. */
function useAlvo(passo: PassoTutorial, ativo: boolean): Retangulo | null {
  const [rect, setRect] = useState<Retangulo | null>(null);
  const el = useRef<Element | null>(null);
  useEffect(() => {
    el.current = null;
    setRect(null);
    if (!ativo || !passo.alvo) return;
    let quadro = 0;
    let rolou = false;
    let tentativas = 0;
    let ultimo: Retangulo | null = null;
    const seguir = () => {
      if (!el.current?.isConnected) {
        // A tela pode estar chegando: tenta abrir a aba, achar o alvo, de novo a cada quadro.
        if (tentativas++ % 6 === 0) passo.antes?.();
        el.current = passo.alvo?.() ?? null;
        if (el.current && !rolou) {
          rolou = true;
          passo.antes?.();
          const r = el.current.getBoundingClientRect();
          el.current.scrollIntoView({
            block: r.height > window.innerHeight * 0.6 ? 'start' : 'center',
            behavior: 'smooth',
          });
        }
      }
      const r = el.current?.getBoundingClientRect();
      const novo =
        r && r.width > 0 ? { top: r.top, left: r.left, width: r.width, height: r.height } : null;
      if (!iguais(novo, ultimo)) {
        ultimo = novo;
        setRect(novo);
      }
      quadro = requestAnimationFrame(seguir);
    };
    quadro = requestAnimationFrame(seguir);
    // Clicar no que está em destaque segue o tutorial (os itens do menu, o "Novo").
    const clique = (e: MouseEvent) => {
      if (passo.clicarParaSeguir && el.current?.contains(e.target as Node))
        window.dispatchEvent(new Event('psixia:tutorial-clicou'));
    };
    document.addEventListener('click', clique, true);
    return () => {
      cancelAnimationFrame(quadro);
      document.removeEventListener('click', clique, true);
    };
  }, [passo, ativo]);
  return rect;
}

function Tour({
  passo,
  indice,
  passos,
  preparando,
  confirmandoSaida,
  nomeNovo,
  guardarNovo,
  setGuardarNovo,
  avancar,
  voltar,
  pularSecao,
  pedirSaida,
  continuar,
  sair,
}: {
  passo: PassoTutorial;
  indice: number;
  passos: readonly PassoTutorial[];
  preparando: boolean;
  confirmandoSaida: boolean;
  nomeNovo: string | null;
  guardarNovo: boolean;
  setGuardarNovo: (v: boolean) => void;
  avancar: () => void;
  voltar: () => void;
  pularSecao: () => void;
  pedirSaida: () => void;
  continuar: () => void;
  sair: () => void;
}) {
  const [recolhido, setRecolhido] = useState(false);
  const rect = useAlvo(passo, !preparando && !confirmandoSaida);
  const secoes = [...new Set(passos.map((p) => p.secao))];
  const nSecao = secoes.indexOf(passo.secao) + 1;
  const ultimo = indice === passos.length - 1;
  const anterior = passos[indice - 1];
  // Voltar para os dados de verdade (o primeiro passo) depois de entrar nos inventados, não.
  const podeVoltar = !!anterior && anterior.inventados === passo.inventados;

  // biome-ignore lint/correctness/useExhaustiveDependencies: um passo novo abre o cartão de novo
  useEffect(() => setRecolhido(false), [indice]);
  useEffect(() => {
    const seguir = () => avancar();
    window.addEventListener('psixia:tutorial-clicou', seguir);
    return () => window.removeEventListener('psixia:tutorial-clicou', seguir);
  }, [avancar]);

  const guardar = nomeNovo && (ultimo || confirmandoSaida) && (
    <label className="flex items-start gap-2 rounded-xl bg-superficie p-2.5 text-sm">
      <input
        type="checkbox"
        checked={guardarNovo}
        onChange={(e) => setGuardarNovo(e.target.checked)}
        className="mt-0.5 size-4 accent-[#d4a017]"
      />
      <span>
        Guardar <strong>{nomeNovo}</strong> nos meus pacientes de verdade (desmarque se foi só um
        teste).
      </span>
    </label>
  );

  if (recolhido)
    return createPortal(
      <div className="fixed right-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-[70] md:bottom-4">
        <button
          type="button"
          onClick={() => setRecolhido(false)}
          className="flex items-center gap-2 rounded-full border-2 border-[#d4a017] bg-superficie-elevada px-4 py-2 text-sm font-semibold text-texto shadow-ui"
        >
          <ChevronUp size={16} aria-hidden />
          Tutorial: {passo.titulo}
        </button>
      </div>,
      document.body,
    );

  const corpo = confirmandoSaida ? (
    <div className="flex flex-col gap-2">
      <h2 className="m-0 text-lg font-bold tracking-tight">Sair do tutorial?</h2>
      <p className="m-0 text-[15px] leading-relaxed">
        Os pacientes inventados somem e você volta aos seus dados. Dá para refazer o tutorial em
        Configurações › Ajuda e suporte.
      </p>
      {guardar}
    </div>
  ) : (
    <div className="flex flex-col gap-2" aria-live="polite">
      <p className="m-0 text-xs font-semibold tracking-wide text-texto-suave uppercase">
        {passo.secao} · parte {nSecao} de {secoes.length}
      </p>
      <h2 className="m-0 text-lg font-bold tracking-tight">{passo.titulo}</h2>
      {preparando ? (
        <p role="status" className="m-0 text-[15px]">
          Preparando o consultório de exemplo…
        </p>
      ) : (
        <>
          <p className="m-0 text-[15px] leading-relaxed">{passo.texto}</p>
          {passo.lista && (
            <ul className="m-0 flex flex-col gap-1 pl-5 text-[15px] leading-snug">
              {passo.lista.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          )}
          {guardar}
        </>
      )}
    </div>
  );

  const rodape = confirmandoSaida ? (
    <div className="flex flex-wrap justify-end gap-2">
      <Botao variante="secundaria" onClick={continuar}>
        Continuar o tutorial
      </Botao>
      <Botao variante="primaria" onClick={sair}>
        Sair
      </Botao>
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      <div className="h-1 overflow-hidden rounded-full bg-borda" aria-hidden>
        <div
          className="h-full rounded-full bg-[#d4a017] transition-all"
          style={{ width: `${((indice + 1) / passos.length) * 100}%` }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {podeVoltar && (
            <Botao variante="secundaria" onClick={voltar} disabled={preparando}>
              Voltar
            </Botao>
          )}
          {!ultimo && (
            <Botao variante="fantasma" onClick={pularSecao} disabled={preparando}>
              <SkipForward size={16} aria-hidden />
              Pular seção
            </Botao>
          )}
        </div>
        <Botao variante="primaria" onClick={avancar} disabled={preparando}>
          {ultimo ? 'Concluir' : passo.esperar ? 'Pular este passo' : 'Próximo'}
        </Botao>
      </div>
    </div>
  );

  return (
    <>
      {/* A borda dourada (e o escuro em volta) não pega o clique: a tela continua usável. */}
      {rect && !confirmandoSaida ? (
        <div
          aria-hidden
          className="tutorial-destaque pointer-events-none fixed z-[65] rounded-xl"
          style={{
            top: rect.top - 6,
            left: rect.left - 6,
            width: rect.width + 12,
            height: rect.height + 12,
          }}
        />
      ) : (
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[65] bg-black/40" />
      )}
      <Cartao
        rect={confirmandoSaida ? null : rect}
        cabecalho={
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-texto-suave tabular-nums">
              Passo {indice + 1} de {passos.length}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setRecolhido(true)}
                aria-label="Recolher o tutorial"
                title="Recolher (para ver a tela inteira)"
                className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
              >
                <ChevronDown size={16} aria-hidden />
              </button>
              <button
                type="button"
                onClick={pedirSaida}
                aria-label="Sair do tutorial"
                className={estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })}
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          </div>
        }
        corpo={corpo}
        rodape={rodape}
      />
    </>
  );
}

/** O cartão do passo: perto do destaque no computador; em cima ou embaixo no celular. */
function Cartao({
  rect,
  cabecalho,
  corpo,
  rodape,
}: {
  rect: Retangulo | null;
  cabecalho: ReactNode;
  corpo: ReactNode;
  rodape: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [altura, setAltura] = useState(240);
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight;
    if (h && Math.abs(h - altura) > 1) setAltura(h);
  });
  const larguraTela = window.innerWidth;
  const alturaTela = window.innerHeight;
  const celular = larguraTela < 768;
  // No celular o cartão fica por cima do fim da página: um espaço a mais embaixo deixa rolar até
  // o botão de salvar aparecer acima dele.
  useEffect(() => {
    if (!celular) return;
    const antes = document.body.style.paddingBottom;
    document.body.style.paddingBottom = `${altura + 24}px`;
    return () => {
      document.body.style.paddingBottom = antes;
    };
  }, [celular, altura]);
  const largura = Math.min(400, larguraTela - 24);
  let estilo: CSSProperties;
  if (celular) {
    // Em cima quando o destaque está na metade de baixo (a barra do menu, por exemplo).
    // Destaque alto (um formulário): o cartão fica embaixo, para não cobrir os primeiros campos.
    const emBaixo =
      rect && rect.height < alturaTela * 0.5 && rect.top + rect.height / 2 > alturaTela / 2;
    estilo = emBaixo
      ? { top: 'calc(8px + env(safe-area-inset-top))', left: 12, right: 12 }
      : { bottom: 'calc(4.25rem + env(safe-area-inset-bottom))', left: 12, right: 12 };
  } else if (!rect) {
    estilo = { top: Math.max(12, (alturaTela - altura) / 2), left: (larguraTela - largura) / 2 };
  } else {
    const centro = rect.left + rect.width / 2 - largura / 2;
    const esquerda = Math.min(Math.max(12, centro), larguraTela - largura - 12);
    const abaixo = rect.top + rect.height + 16;
    const acima = rect.top - 16 - altura;
    if (abaixo + altura <= alturaTela - 12) estilo = { top: abaixo, left: esquerda };
    else if (acima >= 12) estilo = { top: acima, left: esquerda };
    else if (rect.left + rect.width + 16 + largura <= larguraTela - 12)
      estilo = {
        top: Math.min(Math.max(12, rect.top), alturaTela - altura - 12),
        left: rect.left + rect.width + 16,
      };
    else if (rect.left - 16 - largura >= 12)
      estilo = {
        top: Math.min(Math.max(12, rect.top), alturaTela - altura - 12),
        left: rect.left - 16 - largura,
      };
    else estilo = { bottom: 16, right: 16 };
  }
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="false"
      aria-label="Tutorial"
      className="fixed z-[70] flex max-h-[70dvh] flex-col gap-3 overflow-y-auto rounded-2xl border-2 border-[#d4a017] bg-superficie-elevada p-4 text-texto shadow-ui md:w-[400px]"
      style={celular ? estilo : { ...estilo, width: largura }}
    >
      {cabecalho}
      {corpo}
      {rodape}
    </div>,
    document.body,
  );
}
