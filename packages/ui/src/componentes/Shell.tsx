import type { LucideIcon } from 'lucide-react';
import { PanelLeft } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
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
 * Estrutura das telas (redesign, 2026-10-23). No computador: as seções numa barra no alto e, à
 * esquerda, a gaveta de pacientes que abre e fecha (fixa ao lado do conteúdo a partir de 1024 px,
 * por cima dele em telas menores). No celular (06/11, item 4 da análise de usabilidade): as mesmas
 * seções numa barra fixa embaixo, ao alcance do polegar, com os mesmos nomes do computador.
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
      {/*
       * Menu do alto em abas (pedido do Bruno, 31/10, a partir de uma referência): faixa branca,
       * abas em pílula cinza e a aba ativa "encaixada" no fundo da tela, como uma pasta de arquivo.
       * Todas as seções ficam sempre à vista; se a janela for estreita demais, só a fileira de abas
       * rola para o lado (a página nunca).
       */}
      <header className="faixa-alto sticky top-0 z-30 hidden h-16 shrink-0 items-stretch gap-3 bg-superficie-elevada px-3 md:flex lg:px-5">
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
                  ? 'border-primaria bg-secundaria text-sobre-secundaria'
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
      {/*
       * Celular: no alto só o logo, os atalhos e o avatar; as seções vão para a barra de baixo
       * (06/11, item 4 da análise de usabilidade, aprovado pelo Bruno "com os menus que existem,
       * sem mudar nome"). Polegar alcança sem esticar a mão, e não há mais abas rolando de lado.
       */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-borda bg-superficie-elevada px-3 md:hidden">
        <span className="flex min-w-0 flex-1 items-center gap-2 text-base font-bold tracking-tight">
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
        {/* Embaixo, no celular, sobra o espaço da barra fixa para nada ficar escondido atrás dela. */}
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
              <it.icone size={16} aria-hidden className="hidden 2xl:block" />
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

/**
 * A barra de baixo do celular: as mesmas seções do computador, com os mesmos nomes. Cada item tem
 * pelo menos 56 px de altura (alvo de toque acima dos 44 px recomendados). Os itens dividem a
 * largura, mas nenhum fica menor que o próprio nome: "Configurações" leva um pouco mais de espaço
 * e nada é cortado nem rola para o lado. A seção aberta ganha uma pílula Powder Blue atrás do
 * ícone.
 */
function BarraDeBaixo({ itens }: { itens: readonly ItemNavegacao[] }) {
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-borda bg-superficie-elevada px-1 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {itens.map((it) =>
        it.link(
          <>
            <span
              aria-hidden
              className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                it.ativo ? 'bg-secundaria text-sobre-secundaria' : 'text-texto-suave'
              }`}
            >
              <it.icone size={20} strokeWidth={it.ativo ? 2.4 : 2} />
            </span>
            <RotuloFixo rotulo={it.rotulo} />
          </>,
          `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] leading-tight tracking-tight whitespace-nowrap no-underline max-[430px]:text-[10px] ${
            it.ativo ? 'font-semibold text-primaria' : 'font-medium text-texto-suave'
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
        <h1 className="m-0 text-[26px] font-bold tracking-tight">{titulo}</h1>
        {acao}
      </div>
      {children}
    </header>
  );
}
