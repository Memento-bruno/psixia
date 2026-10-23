import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { SeloPsixia } from './LogoPsixia';

export type ItemNavegacao = {
  rotulo: string;
  icone: LucideIcon;
  ativo: boolean;
  /** Renderiza o link (o roteador do app decide como navegar). */
  link: (conteudo: ReactNode, classe: string) => ReactNode;
};

/**
 * Estrutura das telas: no celular, barra de navegação embaixo (ao alcance do polegar); a partir de
 * 768 px, barra lateral à esquerda.
 */
export function Shell({
  itens,
  marca,
  children,
}: {
  itens: readonly ItemNavegacao[];
  /** Logo da clínica, no alto da barra lateral, ao lado do nome do app (sem ele, o do Psixia). */
  marca?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      <nav
        aria-label="Principal"
        className="hidden w-56 shrink-0 flex-col gap-1 border-r border-borda bg-superficie-elevada p-3 md:flex"
      >
        <div className="flex items-center gap-2 px-2 pt-1 pb-4 text-lg font-bold tracking-tight">
          {marca ?? <SeloPsixia />}
          Psixia
        </div>
        {itens.map((it) =>
          it.link(
            <>
              <it.icone size={18} aria-hidden />
              {it.rotulo}
            </>,
            `flex h-10 items-center gap-3 rounded-ui px-3 text-sm no-underline ${
              it.ativo
                ? 'bg-superficie font-semibold text-primaria'
                : 'text-texto-suave hover:bg-superficie hover:text-texto'
            }`,
          ),
        )}
      </nav>
      <main className="min-w-0 flex-1 pb-20 md:pb-0">{children}</main>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 grid border-t border-borda bg-superficie-elevada px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),12px)] md:hidden"
        style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
      >
        {itens.map((it) =>
          it.link(
            <>
              <it.icone size={22} aria-hidden strokeWidth={it.ativo ? 2.4 : 2} />
              {it.rotulo}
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

/** Cabeçalho de uma tela: título, ação à direita e conteúdo abaixo (busca, filtros). */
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
    <header className="flex flex-col gap-3 border-b border-borda px-4 pt-5 pb-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="m-0 text-[22px] font-bold tracking-tight">{titulo}</h1>
        {acao}
      </div>
      {children}
    </header>
  );
}
