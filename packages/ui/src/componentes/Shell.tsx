import type { LucideIcon } from 'lucide-react';
import { PanelLeft } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { SeloPsixia } from './LogoPsixia';

export type ItemNavegacao = {
  rotulo: string;
  /** Nome mais curto para a barra do celular, onde cada item tem pouco espaço. */
  rotuloCurto?: string;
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
 * Estrutura das telas (redesign, 2026-10-23). No computador: as seções numa barra no alto e, à
 * esquerda, a gaveta de pacientes que abre e fecha (fixa ao lado do conteúdo a partir de 1024 px,
 * por cima dele em telas menores). No celular: barra embaixo, ao alcance do polegar, com o item
 * `destaque` (o Início) em evidência no meio.
 */
export function Shell({
  itens,
  marca,
  destaque,
  gaveta,
  atalhos,
  perfil,
  children,
}: {
  itens: readonly ItemNavegacao[];
  /**
   * Logo da clínica: no alto à esquerda, e o selo do Psixia vai para a direita (pedido do Bruno,
   * 26/10). Sem logo da clínica, o Psixia fica à esquerda.
   */
  marca?: ReactNode;
  /** Índice do item que fica em evidência no meio da barra do celular. */
  destaque?: number;
  gaveta?: Gaveta;
  /** Ações rápidas no alto, à direita (novo paciente, nova sessão); no celular, numa barra fina. */
  atalhos?: ReactNode;
  /** Na ponta direita do alto: o círculo com as iniciais de quem usa (leva aos dados dela). */
  perfil?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-fundo">
      {/*
       * Menu do alto em abas (pedido do Bruno, 31/10, a partir de uma referência): faixa branca,
       * abas em pílula cinza e a aba ativa "encaixada" no fundo da tela, como uma pasta de arquivo.
       * Todas as seções ficam sempre à vista; se a janela for estreita demais, só a fileira de abas
       * rola para o lado (a página nunca).
       */}
      <header className="sticky top-0 z-30 hidden h-16 shrink-0 items-stretch gap-3 bg-superficie-elevada px-3 md:flex lg:px-5">
        <div className="flex shrink-0 items-center gap-2.5">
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
              className={`flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed transition-colors ${
                gaveta.aberta
                  ? 'border-primaria bg-info-fundo text-primaria'
                  : 'border-texto-fraco text-texto-suave hover:border-primaria hover:text-primaria'
              }`}
            >
              <PanelLeft size={17} aria-hidden />
            </button>
          )}
          {marca ? (
            <span className="flex shrink-0 items-center">{marca}</span>
          ) : (
            <span className="flex items-center gap-2 text-lg font-bold tracking-tight">
              <SeloPsixia />
              {/* Entre 768 e 1279 px as abas ocupam o meio: fica só o selo. */}
              <span className="hidden xl:inline">Psixia</span>
            </span>
          )}
        </div>
        <AbasDoAlto itens={itens} />
        <div className="flex shrink-0 items-center justify-end gap-2">
          {atalhos}
          {marca && (
            <span className="ml-1 flex shrink-0 items-center" title="Psixia">
              <SeloPsixia />
            </span>
          )}
          {perfil}
        </div>
      </header>
      {atalhos && (
        <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-borda bg-fundo/90 px-3 backdrop-blur md:hidden">
          <span className="flex flex-1 items-center gap-2 text-base font-bold tracking-tight">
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
      )}
      <div className="flex min-h-0 flex-1">
        {gaveta?.aberta && (
          <>
            {/* Em telas médias a gaveta fica por cima do conteúdo; tocar fora fecha. */}
            <button
              type="button"
              aria-label="Fechar a lista de pacientes"
              tabIndex={-1}
              onClick={gaveta.alternar}
              className="fixed inset-0 z-30 hidden bg-black/30 md:block lg:hidden"
            />
            <aside
              id="gaveta-pacientes"
              aria-label="Lista de pacientes"
              className="fixed top-0 bottom-0 left-0 z-40 hidden w-[300px] border-r border-borda bg-superficie-elevada md:block lg:sticky lg:top-16 lg:z-auto lg:h-[calc(100dvh-4rem)] xl:w-[320px]"
            >
              {gaveta.conteudo}
            </aside>
          </>
        )}
        <main className="min-w-0 flex-1 pb-24 md:pb-0">{children}</main>
      </div>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-borda bg-superficie-elevada px-1 pt-1.5 pb-[max(env(safe-area-inset-bottom),12px)] md:hidden"
        style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
      >
        {itens.map((it, i) =>
          i === destaque
            ? it.link(
                <>
                  <span
                    className={`-mt-6 flex size-14 items-center justify-center rounded-full border-4 border-superficie-elevada bg-primaria text-sobre-primaria shadow-ui ${
                      it.ativo ? '' : 'opacity-90'
                    }`}
                  >
                    <it.icone size={24} aria-hidden strokeWidth={2.4} />
                  </span>
                  <RotuloCelular item={it} />
                </>,
                `flex min-h-11 flex-col items-center justify-end gap-0.5 text-[11px] no-underline ${
                  it.ativo ? 'font-bold text-primaria' : 'text-texto-suave'
                }`,
              )
            : it.link(
                <>
                  <it.icone size={22} aria-hidden strokeWidth={it.ativo ? 2.4 : 2} />
                  <RotuloCelular item={it} />
                </>,
                `flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] no-underline ${
                  it.ativo ? 'font-bold text-primaria' : 'text-texto-suave'
                }`,
              ),
        )}
      </nav>
    </div>
  );
}

/**
 * As abas do alto. Inativas: pílulas cinza. Ativa: mais alta, da cor do fundo da tela e presa à
 * borda de baixo, com as duas "curvinhas" (.aba-pe, em tokens.css) que a emendam no conteúdo.
 */
function AbasDoAlto({ itens }: { itens: readonly ItemNavegacao[] }) {
  const ref = useRef<HTMLElement>(null);
  const ativo = itens.findIndex((it) => it.ativo);
  // Em janela estreita a fileira rola: a aba da página aberta é trazida para a vista.
  useEffect(() => {
    if (ativo < 0) return;
    ref.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [ativo]);
  return (
    <nav
      ref={ref}
      aria-label="Principal"
      className="abas-alto flex min-w-0 flex-1 items-start justify-center-safe gap-1 overflow-x-auto px-3 pt-3"
    >
      {itens.map((it) =>
        it.link(
          <>
            {it.ativo ? (
              <>
                <span aria-hidden className="aba-pe aba-pe-esq" />
                <span aria-hidden className="aba-pe aba-pe-dir" />
              </>
            ) : (
              // A pílula da aba inativa é desenhada por baixo: a caixa do link tem sempre o mesmo
              // tamanho, ativa ou não, e o menu não "rebola" ao trocar de página (30/10).
              <span
                aria-hidden
                className="absolute inset-x-0 top-0 h-10 rounded-full bg-fundo transition-colors group-hover:bg-superficie"
              />
            )}
            <span className="relative flex items-center gap-1.5">
              <it.icone size={16} aria-hidden className="hidden xl:block" />
              <RotuloFixo rotulo={it.rotulo} />
            </span>
          </>,
          `group relative flex h-[52px] shrink-0 items-center px-3 pb-3 text-sm no-underline lg:gap-1.5 lg:px-5 ${
            it.ativo
              ? 'rounded-t-[22px] bg-fundo font-semibold text-texto'
              : 'font-medium text-texto-suave hover:text-texto'
          }`,
        ),
      )}
    </nav>
  );
}

/** Na barra do celular: o nome curto aparece; leitores de tela ouvem o nome inteiro. */
function RotuloCelular({ item }: { item: ItemNavegacao }) {
  if (!item.rotuloCurto)
    return (
      <span className="max-w-full truncate tracking-tight max-[380px]:text-[10px]">
        {item.rotulo}
      </span>
    );
  return (
    <>
      <span aria-hidden className="max-w-full truncate tracking-tight max-[380px]:text-[10px]">
        {item.rotuloCurto}
      </span>
      <span className="sr-only">{item.rotulo}</span>
    </>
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
      <div className="flex min-h-10 items-center justify-between gap-3">
        <h1 className="m-0 text-[26px] font-bold tracking-tight">{titulo}</h1>
        {acao}
      </div>
      {children}
    </header>
  );
}
