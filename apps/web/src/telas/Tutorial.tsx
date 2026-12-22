// Tutorial guiado (pedido do Bruno, 09/12/2026; substitui a janela de 5 passos de 06/11). Começa com
// a escolha entre pular, fazer o tutorial rápido ou o completo. No tour, uma borda dourada mostra onde
// clicar e um cartão explica cada tela; "Pular seção" vai para a próxima parte. O primeiro passo
// (dados profissionais) grava de verdade; do Início em diante a tela mostra um consultório inventado,
// só em memória (app/tutorial.ts), e no fim a pessoa escolhe se o paciente que cadastrou fica.
import { Botao, estiloBotao } from '@psixia/ui';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import {
  ArrowRight,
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
    ordem: number,
    destaque = false,
  ) => (
    // Layout novo (22/12): a opção recomendada é um cartão de noite azul, como os blocos de destaque
    // do app; as outras, cartões claros. O dourado fica só para a borda que mostra onde clicar.
    <button
      type="button"
      onClick={() => escolher(m)}
      style={{ '--i': ordem } as CSSProperties}
      className={`tutorial-opcao flex w-full cursor-pointer items-center gap-3.5 rounded-[20px] p-3.5 text-left ${
        destaque
          ? 'cartao-noite tema-noite'
          : 'border border-borda bg-superficie-elevada hover:border-primaria'
      }`}
    >
      <span
        className={`flex size-11 shrink-0 items-center justify-center rounded-full ${
          destaque ? 'avatar-perfil' : 'bg-info-fundo text-primaria'
        }`}
      >
        <Icone size={20} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={`text-[15px] font-semibold ${destaque ? 'text-white' : 'text-texto'}`}>
          {titulo}
        </span>
        <span className={`text-sm ${destaque ? 'text-white/70' : 'text-texto-suave'}`}>
          {texto}
        </span>
      </span>
      <ArrowRight
        size={18}
        aria-hidden
        className={`tutorial-opcao-seta shrink-0 ${destaque ? 'text-white/80' : 'text-texto-fraco'}`}
      />
    </button>
  );
  return (
    <dialog
      ref={dialogo}
      aria-label="Conheça o Psixia"
      onClose={() => aoEscolher(escolhido.current)}
      className="m-auto w-[min(31rem,calc(100vw-1.5rem))] rounded-[26px] border border-borda bg-superficie-elevada p-0 text-texto shadow-ui"
    >
      <div className="flex flex-col gap-5 p-5 md:p-6">
        <div className="flex flex-col gap-2">
          <span className="rotulo-miudo text-texto-fraco">Tutorial</span>
          <h2 className="titulo-tela titulo-secao m-0">Boas-vindas ao Psixia</h2>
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
            0,
            true,
          )}
          {opcao(
            'curto',
            Compass,
            'Tutorial rápido (uns 2 minutos)',
            'Uma parada em cada tela, só o principal.',
            1,
          )}
          {opcao(
            null,
            Rocket,
            'Pular o tutorial',
            'Dá para fazer depois em Configurações › Ajuda e suporte.',
            2,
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
  /** O raio dos cantos do destaque: acompanha o do alvo (cartões de 22 a 26 px, botões em pílula). */
  raio: number;
}

const iguais = (a: Retangulo | null, b: Retangulo | null) =>
  a === b ||
  (!!a &&
    !!b &&
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5 &&
    a.raio === b.raio);

/** A folga da borda dourada em volta do alvo. */
const FOLGA = 6;
/** A largura do cartão do passo no computador. */
const LARGURA_CARTAO = 420;
/** A altura do cartão do passo (medida por ele mesmo): a rolagem até o alvo deixa lugar para ele. */
let alturaDoCartao = 300;

/** A caixa do alvo na tela; com `ate`, a caixa que cobre os dois blocos. */
function medir(el: Element, ate: Element | null): Retangulo | null {
  const a = el.getBoundingClientRect();
  if (a.width <= 0) return null;
  const b = ate?.getBoundingClientRect();
  const junto = b && b.width > 0;
  const top = junto ? Math.min(a.top, b.top) : a.top;
  const left = junto ? Math.min(a.left, b.left) : a.left;
  const width = (junto ? Math.max(a.right, b.right) : a.right) - left;
  const height = (junto ? Math.max(a.bottom, b.bottom) : a.bottom) - top;
  const canto = junto ? 16 : Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const raio = Math.round(Math.min(Math.max(canto, 8) + FOLGA, (height + 2 * FOLGA) / 2));
  return { top, left, width, height, raio };
}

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
    let ate: Element | null = null;
    const seguir = () => {
      if (!el.current?.isConnected) {
        // A tela pode estar chegando: tenta abrir a aba, achar o alvo, de novo a cada quadro.
        if (tentativas++ % 6 === 0) passo.antes?.();
        el.current = passo.alvo?.() ?? null;
        ate = null;
        if (el.current && !rolou) {
          rolou = true;
          passo.antes?.();
          // O espaço livre é o da tela menos a barra do alto e, no celular, o cartão do tutorial
          // (a folga de rolagem do html, que o cartão ajusta): o alvo vai para o meio desse espaço.
          const folgas = getComputedStyle(document.documentElement);
          const livre =
            window.innerHeight -
            (Number.parseFloat(folgas.scrollPaddingTop) || 0) -
            (Number.parseFloat(folgas.scrollPaddingBottom) || 0);
          const r = medir(el.current, passo.ate?.() ?? null);
          // No computador o cartão fica abaixo (ou acima) do alvo. Se com o alvo no meio da tela ele
          // não coubesse, o alvo vai para o alto e o cartão fica embaixo dele, sem cobri-lo.
          const semLugar =
            !!r &&
            window.innerWidth >= 768 &&
            r.width > window.innerWidth - 2 * (LARGURA_CARTAO + 28) &&
            (livre - r.height) / 2 < alturaDoCartao + 28;
          el.current.scrollIntoView({
            block: r && (r.height > livre * 0.85 || semLugar) ? 'start' : 'center',
            behavior: 'smooth',
          });
        }
      }
      if (el.current && !ate?.isConnected) ate = passo.ate?.() ?? null;
      const novo = el.current ? medir(el.current, ate) : null;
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
  // Durante o tour, quem rola até um alvo para um pouco abaixo da barra do alto: a borda dourada
  // (6 px de folga, mais o brilho) fica inteira à vista, sem entrar por baixo do menu.
  useEffect(() => {
    const raiz = document.documentElement;
    const antes = raiz.style.scrollPaddingTop;
    const base = Number.parseFloat(getComputedStyle(raiz).scrollPaddingTop) || 64;
    raiz.style.scrollPaddingTop = `${base + 14}px`;
    return () => {
      raiz.style.scrollPaddingTop = antes;
    };
  }, []);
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
      <div className="fixed right-3 bottom-[calc(var(--barra-baixo)+4px)] z-[70] md:bottom-4">
        <button
          type="button"
          onClick={() => setRecolhido(false)}
          className="tutorial-cartao flex min-h-11 items-center gap-2 rounded-full border-2 border-[#d4a017] bg-superficie-elevada px-4 py-2 text-sm font-semibold text-texto"
        >
          <ChevronUp size={16} aria-hidden />
          Tutorial: {passo.titulo}
        </button>
      </div>,
      document.body,
    );

  const corpo = confirmandoSaida ? (
    <div className="flex flex-col gap-2">
      <h2 className="m-0 font-titulo text-[19px] leading-tight font-semibold tracking-tight">
        Sair do tutorial?
      </h2>
      <p className="m-0 text-[15px] leading-relaxed">
        Os pacientes inventados somem e você volta aos seus dados. Dá para refazer o tutorial em
        Configurações › Ajuda e suporte.
      </p>
      {guardar}
    </div>
  ) : (
    <div key={indice} className="anim-aba flex flex-col gap-2" aria-live="polite">
      <h2 className="m-0 font-titulo text-[19px] leading-tight font-semibold tracking-tight">
        {passo.titulo}
      </h2>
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
      <div className="flex items-center gap-2.5">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-borda" aria-hidden>
          <div
            className="h-full rounded-full bg-[#d4a017] transition-[width] duration-500 ease-[var(--ease-curva)]"
            style={{ width: `${((indice + 1) / passos.length) * 100}%` }}
          />
        </div>
        <span className="text-xs text-texto-fraco tabular-nums">
          <span className="sr-only">Passo </span>
          {indice + 1} de {passos.length}
        </span>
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
              <SkipForward size={16} aria-hidden className="max-[380px]:hidden" />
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
        // A chave por passo faz a borda "focar" de novo em cada alvo; a posição acompanha o alvo
        // quadro a quadro, sem transição, para não ficar para trás enquanto a tela rola.
        <div
          key={indice}
          aria-hidden
          className="tutorial-destaque pointer-events-none fixed z-[65]"
          style={{
            top: rect.top - FOLGA,
            left: rect.left - FOLGA,
            width: rect.width + 2 * FOLGA,
            height: rect.height + 2 * FOLGA,
            borderRadius: rect.raio,
          }}
        />
      ) : (
        <div aria-hidden className="tutorial-veu pointer-events-none fixed inset-0 z-[65]" />
      )}
      <Cartao
        rect={confirmandoSaida ? null : rect}
        cabecalho={
          // Uma linha só: a seção à esquerda e os botões à direita; o número do passo fica ao lado da
          // barra de progresso (o cartão fica mais baixo e cabe embaixo do destaque em notebook).
          <div className="flex items-center gap-2">
            <span className="rotulo-miudo min-w-0 flex-1 truncate text-texto-suave">
              {passo.secao} · parte {nSecao} de {secoes.length}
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
    if (h) alturaDoCartao = h;
    if (h && Math.abs(h - altura) > 1) setAltura(h);
  });
  const larguraTela = window.innerWidth;
  const alturaTela = window.innerHeight;
  const celular = larguraTela < 768;
  // No celular o cartão fica por cima do fim da página: um espaço a mais embaixo deixa rolar até
  // o botão de salvar aparecer acima dele.
  // A folga de rolagem do html cresce junto: quem rola até um alvo (o próprio tutorial, o foco do
  // teclado) para no espaço que sobra acima do cartão, e não atrás dele.
  useEffect(() => {
    if (!celular) return;
    const raiz = document.documentElement;
    const antes = document.body.style.paddingBottom;
    const folgaAntes = raiz.style.scrollPaddingBottom;
    document.body.style.paddingBottom = `${altura + 24}px`;
    raiz.style.scrollPaddingBottom = `calc(var(--barra-baixo) + ${altura + 16}px)`;
    return () => {
      document.body.style.paddingBottom = antes;
      raiz.style.scrollPaddingBottom = folgaAntes;
    };
  }, [celular, altura]);
  const largura = Math.min(LARGURA_CARTAO, larguraTela - 24);
  let estilo: CSSProperties;
  let lado = 'meio';
  if (celular) {
    // Em cima quando o destaque está na metade de baixo (a barra do menu, por exemplo).
    // Destaque alto (um formulário): o cartão fica embaixo, para não cobrir os primeiros campos.
    const emBaixo =
      rect && rect.height < alturaTela * 0.5 && rect.top + rect.height / 2 > alturaTela / 2;
    lado = emBaixo ? 'cima' : 'baixo';
    // Embaixo, o cartão fica logo acima da barra flutuante do menu, com um respiro.
    estilo = emBaixo
      ? { top: 'calc(8px + env(safe-area-inset-top))', left: 12, right: 12 }
      : { bottom: 'calc(var(--barra-baixo) + 4px)', left: 12, right: 12 };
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
      // No celular o cartão troca de lado (em cima ou embaixo) conforme o alvo: a chave refaz a entrada.
      key={lado}
      // Texto comprido em tela baixa: só o miolo rola; os botões ficam sempre à vista.
      className="tutorial-cartao fixed z-[70] flex max-h-[70dvh] flex-col gap-3 overflow-hidden rounded-[22px] border-2 border-[#d4a017] bg-superficie-elevada p-4 text-texto md:max-h-[calc(100dvh-24px)] md:p-5"
      style={celular ? estilo : { ...estilo, width: largura }}
    >
      {cabecalho && <div className="shrink-0">{cabecalho}</div>}
      <div className="min-h-0 flex-1 overflow-y-auto">{corpo}</div>
      <div className="shrink-0">{rodape}</div>
    </div>,
    document.body,
  );
}
