import type { LucideIcon } from 'lucide-react';
import { Search } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SeloPsixia } from './LogoPsixia';

export type ItemNavegacao = {
  rotulo: string;
  icone: LucideIcon;
  ativo: boolean;
  /** Renderiza o link (o roteador do app decide como navegar). */
  link: (conteudo: ReactNode, classe: string) => ReactNode;
};

export type Gaveta = {
  /** O que vai dentro: a lista de pacientes para navegar rápido. */
  conteudo: ReactNode;
  aberta: boolean;
  alternar: () => void;
};

/**
 * Estrutura das telas. Layout novo (aprovado pelo Bruno em 21/12/2026): no computador, a barra
 * do alto fica sobre o fundo da tela, com as seções numa pílula em que a marca preta desliza até
 * a seção aberta, a busca de pacientes (abre a gaveta, Ctrl+K), os atalhos e o avatar. No celular,
 * as mesmas seções numa barra flutuante embaixo, ao alcance do polegar.
 */
export function Shell({
  itens,
  marca,
  gaveta,
  atalhos,
  perfil,
  rodape,
  children,
}: {
  itens: readonly ItemNavegacao[];
  /**
   * Logo da clínica: no alto à esquerda, e o selo do Psixia vai para a direita (pedido do Bruno,
   * 26/10). Sem logo da clínica, o Psixia fica à esquerda.
   */
  marca?: ReactNode;
  gaveta?: Gaveta;
  /** Ações rápidas no alto, à direita (novo paciente, nova sessão); no celular, numa barra fina. */
  atalhos?: ReactNode;
  /** Na ponta direita do alto: o círculo com as iniciais de quem usa (leva aos dados dela). */
  perfil?: ReactNode;
  /** Linha discreta no fim de todas as telas (links de suporte). */
  rodape?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-fundo max-md:overflow-x-clip">
      {/*
       * max-md:overflow-x-clip (06/11): no celular, nada pode deixar a página mais larga que a
       * tela. Se deixar, o navegador afasta o zoom e a barra fixa de baixo para de receber o
       * toque. O teste toque-celular.spec.ts acusa o que passar da borda.
       */}
      <header className="barra-alto sticky top-0 z-30 hidden h-[72px] shrink-0 items-center gap-3 px-4 md:flex lg:px-6">
        <div className="flex shrink-0 items-center gap-2.5">
          {marca ? (
            <span className="flex shrink-0 items-center">{marca}</span>
          ) : (
            <span className="flex items-center gap-2.5 text-[17px] font-semibold tracking-tight">
              <SeloPsixia />
              {/* Entre 768 e 1279 px o menu ocupa o meio: fica só o selo. */}
              <span className="hidden xl:inline">Psixia</span>
            </span>
          )}
        </div>
        <MenuDoAlto itens={itens} />
        <div className="flex shrink-0 items-center justify-end gap-2">
          {gaveta && (
            <button
              type="button"
              onClick={gaveta.alternar}
              aria-expanded={gaveta.aberta}
              aria-controls="gaveta-pacientes"
              aria-label={
                gaveta.aberta ? 'Fechar a lista de pacientes' : 'Abrir a lista de pacientes'
              }
              title="Lista de pacientes (Ctrl+K)"
              className={`flex h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-full border px-3 text-[13.5px] transition-[color,background-color,border-color,transform] duration-200 ease-curva active:scale-[.97] min-[1500px]:w-[230px] min-[1500px]:px-3.5 ${
                gaveta.aberta
                  ? 'border-primaria bg-secundaria text-sobre-secundaria'
                  : 'border-borda bg-superficie-elevada text-texto-fraco hover:border-primaria hover:text-texto'
              }`}
            >
              <Search size={16} aria-hidden className="shrink-0" />
              <span className="hidden min-[1500px]:inline">Buscar paciente</span>
              <kbd className="ml-auto hidden rounded-md bg-superficie px-1.5 py-0.5 font-sans text-[11px] font-semibold text-texto-suave min-[1500px]:inline">
                Ctrl K
              </kbd>
            </button>
          )}
          {atalhos}
          {marca && (
            <span className="ml-1 flex shrink-0 items-center" title="Psixia">
              <SeloPsixia />
            </span>
          )}
          {perfil}
        </div>
      </header>
      {/*
       * Celular: no alto só o logo, os atalhos e o avatar; as seções vão para a barra de baixo
       * (06/11, item 4 da análise de usabilidade, aprovado pelo Bruno "com os menus que existem,
       * sem mudar nome"). Polegar alcança sem esticar a mão, e não há mais abas rolando de lado.
       */}
      <header className="barra-alto sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 px-3 md:hidden">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold tracking-tight">
          {marca ?? (
            <>
              <SeloPsixia />
              Psixia
            </>
          )}
        </span>
        {atalhos}
        {marca && (
          <span className="flex shrink-0 items-center" title="Psixia">
            <SeloPsixia />
          </span>
        )}
        {perfil}
      </header>
      <div className="flex min-h-0 flex-1">
        {gaveta?.aberta && (
          <>
            {/* Em telas médias a gaveta fica por cima do conteúdo; tocar fora fecha. */}
            <button
              type="button"
              aria-label="Fechar a lista de pacientes"
              tabIndex={-1}
              onClick={gaveta.alternar}
              className="anim-veu fixed inset-0 z-30 hidden bg-black/30 md:block lg:hidden"
            />
            <aside
              id="gaveta-pacientes"
              aria-label="Lista de pacientes"
              className="anim-gaveta fixed top-0 bottom-0 left-0 z-40 hidden w-[300px] border-r border-borda bg-superficie-elevada md:block lg:sticky lg:top-[72px] lg:z-auto lg:mb-4 lg:ml-6 lg:h-[calc(100dvh-88px)] lg:overflow-hidden lg:rounded-2xl lg:border lg:shadow-ui xl:w-[320px]"
            >
              {gaveta.conteudo}
            </aside>
          </>
        )}
        {/* Embaixo, no celular, sobra o espaço da barra flutuante para nada ficar escondido atrás dela. */}
        <main className="min-w-0 flex-1 pb-[calc(var(--barra-baixo)+24px)] md:pb-0">
          {/*
           * Meio-termo pedido pelo Bruno (20/11): nem a coluna estreita de antes, nem de borda a
           * borda. No computador o conteúdo para em 1480 px e fica no centro (num monitor de
           * 1920 px sobram uns 6 cm de cada lado); em telas menores, só a margem de 24 px.
           */}
          <div className="mx-auto w-full max-w-[1480px]">
            {children}
            {rodape && (
              <footer className="px-4 py-6 text-center text-xs text-texto-suave lg:px-6">
                {rodape}
              </footer>
            )}
          </div>
        </main>
      </div>
      <BarraDeBaixo itens={itens} />
    </div>
  );
}

/**
 * Onde está o item ativo dentro do menu, para a marca deslizar até ele. Mede de novo quando a
 * janela ou as fontes mudam de tamanho. Na primeira medida a marca aparece no lugar, sem deslizar.
 */
function useMarcaAtiva(ativo: number) {
  const ref = useRef<HTMLElement>(null);
  const [caixa, setCaixa] = useState<{ x: number; l: number; animar: boolean }>();
  useLayoutEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const medir = (animar: boolean) => {
      const el = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!el) return setCaixa(undefined);
      // Em celular estreito o nome da seção aberta é mais largo que o lugar dela na barra
      // (data-rotulo): a marca cresce para caber o nome, sem mexer nos vizinhos.
      const nome = el.querySelector<HTMLElement>('[data-rotulo]');
      const l = Math.max(el.offsetWidth, nome ? nome.offsetWidth + 8 : 0);
      setCaixa((antes) => ({
        x: el.offsetLeft - (l - el.offsetWidth) / 2,
        l,
        animar: animar && antes !== undefined,
      }));
    };
    // Mede de novo quando o item ativo muda (deslizando) e quando a janela muda (sem deslizar).
    medir(ativo >= 0);
    const ro = new ResizeObserver(() => medir(false));
    ro.observe(nav);
    return () => ro.disconnect();
  }, [ativo]);
  return { ref, caixa };
}

/**
 * As seções no alto: uma pílula branca com os nomes; a marca preta desliza até a seção aberta
 * (a "pílula que desliza" das microinterações). Todas as seções ficam sempre à vista; se a janela
 * for estreita demais, só a fileira rola para o lado (a página nunca).
 */
function MenuDoAlto({ itens }: { itens: readonly ItemNavegacao[] }) {
  const ativo = itens.findIndex((it) => it.ativo);
  const { ref, caixa } = useMarcaAtiva(ativo);
  // Em janela estreita a fileira rola: a seção da página aberta é trazida para a vista.
  useEffect(() => {
    if (ativo < 0) return;
    ref.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [ativo, ref]);
  return (
    <div className="flex min-w-0 flex-1 justify-center-safe px-1">
      <nav
        ref={ref}
        aria-label="Principal"
        className="abas-alto relative flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-full border border-borda bg-superficie-elevada p-1 shadow-ui"
      >
        {caixa && (
          <span
            aria-hidden
            className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-primaria ${
              caixa.animar ? 'transition-[transform,width] duration-[450ms] ease-curva' : ''
            }`}
            style={{ width: caixa.l, transform: `translateX(${caixa.x}px)` }}
          />
        )}
        {itens.map((it) =>
          it.link(
            <span className="relative flex items-center gap-1.5">
              <it.icone size={16} aria-hidden className="hidden 2xl:block" />
              <RotuloFixo rotulo={it.rotulo} />
            </span>,
            `relative flex h-[34px] shrink-0 items-center rounded-full px-3 text-sm no-underline transition-colors duration-300 lg:px-3.5 ${
              it.ativo
                ? 'font-semibold text-sobre-primaria'
                : 'font-medium text-texto-suave hover:text-texto'
            }`,
          ),
        )}
      </nav>
    </div>
  );
}

/**
 * A barra de baixo do celular: as mesmas seções do computador, com os mesmos nomes, numa barra
 * escura que flutua sobre a tela (layout novo, 21/12). Cada item tem 52 px de altura (alvo de
 * toque acima dos 44 px recomendados). Os itens dividem a largura, mas nenhum fica menor que o
 * próprio nome nem que 44 px: "Configurações" leva um pouco mais de espaço e nada é cortado nem
 * rola para o lado. A seção aberta vira uma pílula clara, e a marca desliza de uma para a outra.
 *
 * Celular estreito (até 380 px, 22/12): os sete nomes não cabem lado a lado em tamanho legível
 * (encostavam uns nos outros, como na barra antiga). Ali os lugares são iguais, as seções
 * fechadas mostram só o ícone e a aberta mostra o nome, que pode passar do próprio lugar. Os
 * nomes continuam valendo para o leitor de tela, e nenhum item muda de posição ao trocar de tela.
 */
function BarraDeBaixo({ itens }: { itens: readonly ItemNavegacao[] }) {
  const ativo = itens.findIndex((it) => it.ativo);
  const { ref, caixa } = useMarcaAtiva(ativo);
  return (
    <nav
      ref={ref}
      aria-label="Principal"
      className="barra-baixo fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom))] z-30 flex rounded-[28px] p-1 max-[380px]:inset-x-1.5 md:hidden"
    >
      {caixa && (
        <span
          aria-hidden
          className={`pointer-events-none absolute top-1 bottom-1 left-0 rounded-3xl bg-fundo ${
            caixa.animar ? 'transition-[transform,width] duration-[450ms] ease-curva' : ''
          }`}
          style={{ width: caixa.l, transform: `translateX(${caixa.x}px)` }}
        />
      )}
      {itens.map((it) =>
        it.link(
          <>
            <it.icone
              size={19}
              strokeWidth={it.ativo ? 2.3 : 1.9}
              aria-hidden
              className="relative max-[380px]:size-[17px]"
            />
            <span data-rotulo className={`relative ${it.ativo ? '' : 'max-[380px]:sr-only'}`}>
              <RotuloFixo rotulo={it.rotulo} />
            </span>
          </>,
          `relative flex min-h-[52px] min-w-11 flex-auto flex-col items-center justify-center gap-0.5 rounded-3xl px-1 text-[10.5px] leading-tight tracking-tight whitespace-nowrap no-underline transition-colors duration-300 max-[430px]:text-[10px] max-[380px]:min-w-0 max-[380px]:flex-1 max-[380px]:px-0 max-[380px]:text-[9.5px] ${
            it.ativo ? 'font-semibold text-texto' : 'barra-baixo-item font-medium'
          }`,
        ),
      )}
    </nav>
  );
}

/**
 * O item ativo fica em negrito, e o negrito é mais largo: sem reservar a largura dele, o menu todo
 * mudava de tamanho e a faixa do alto "rebolava" a cada troca de página (pedido do Bruno, 30/10).
 * Uma cópia invisível em negrito, no mesmo lugar, fixa a largura do item.
 */
function RotuloFixo({ rotulo }: { rotulo: string }) {
  return (
    <span className="grid">
      <span className="col-start-1 row-start-1">{rotulo}</span>
      <span aria-hidden className="invisible col-start-1 row-start-1 font-semibold">
        {rotulo}
      </span>
    </span>
  );
}

/** Cabeçalho das telas principais: título, ações e, embaixo, busca ou filtros. */
export function Cabecalho({
  titulo,
  acao,
  children,
}: {
  titulo: string;
  acao?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 px-4 pt-5 pb-3 lg:px-6">
      {/* Sem espaço para título e ações na mesma linha (celular), as ações descem: a página
          nunca fica mais larga que a tela (06/11). */}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="titulo-tela m-0">{titulo}</h1>
        {acao}
      </div>
      {children}
    </header>
  );
}
