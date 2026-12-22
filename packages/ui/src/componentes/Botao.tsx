import type { ButtonHTMLAttributes } from 'react';

/*
 * Botões do Psixia (padronizados em 31/10, "raio X" pedido pelo Bruno). Todo botão do app,
 * e todo link que tem cara de botão, sai daqui: mesmas alturas, em pílula, mesmas cores.
 * Em links (<Link>, <a>, <label>) use `estiloBotao(...)` direto no className.
 *
 * Variantes:
 * - primaria: a ação principal da tela (uma por área). Raven Black cheio (Powder Blue no escuro).
 * - secundaria: as demais ações. Branco com contorno, fica bem no fundo cinza e nos cartões.
 * - suave: ação de destaque leve (Entrar na chamada, Exportar). Powder Blue com tinta Raven Black.
 * - fantasma: ação discreta, sem fundo (Cancelar, Fechar, ícones de linha).
 * - link: texto na cor primária, sem fundo (Ver tudo, Voltar).
 * - sucesso / perigo: confirmar presença, cobrar, excluir.
 * - apagar: ícone discreto de lixeira em linhas de lista; fica vermelho ao passar o mouse.
 * - pontilhado: contorno tracejado, sem fundo; atalhos do menu do alto (31/10), quase sempre
 *   com `redondo`.
 *
 * Tamanhos: normal 42 px (padrão, alvo de toque confortável), medio 36 px (barras de
 * ferramentas, linhas de lista) e pequeno 32 px (dentro de cartões cheios).
 */
export type VarianteBotao =
  | 'primaria'
  | 'secundaria'
  | 'suave'
  | 'fantasma'
  | 'link'
  | 'sucesso'
  | 'perigo'
  | 'apagar'
  | 'pontilhado';
export type TamanhoBotao = 'normal' | 'medio' | 'pequeno';

const VARIANTES: Record<VarianteBotao, string> = {
  primaria:
    'bg-primaria text-sobre-primaria font-semibold hover:bg-primaria-forte disabled:hover:bg-primaria',
  secundaria:
    'border border-borda bg-superficie-elevada text-texto font-medium hover:border-primaria hover:text-primaria disabled:hover:border-borda disabled:hover:text-texto',
  suave:
    'bg-secundaria text-sobre-secundaria font-semibold hover:bg-[color-mix(in_oklab,var(--secundaria),var(--sobre-secundaria)_14%)]',
  fantasma: 'bg-transparent text-texto-suave font-medium hover:bg-superficie hover:text-texto',
  link: 'bg-transparent text-primaria font-semibold hover:bg-superficie',
  sucesso:
    'bg-sucesso-fundo text-sucesso font-semibold hover:bg-[color-mix(in_oklab,var(--sucesso-fundo),var(--sucesso)_16%)]',
  perigo:
    'bg-perigo-fundo text-perigo font-semibold hover:bg-[color-mix(in_oklab,var(--perigo-fundo),var(--perigo)_14%)]',
  apagar: 'bg-transparent text-texto-suave font-medium hover:bg-perigo-fundo hover:text-perigo',
  pontilhado:
    'border border-dashed border-texto-fraco bg-transparent text-texto-suave font-medium hover:border-primaria hover:border-solid hover:text-primaria',
};

const TAMANHOS: Record<TamanhoBotao, { texto: string; icone: string }> = {
  normal: { texto: 'h-[42px] px-4 text-sm', icone: 'size-[42px]' },
  medio: { texto: 'h-9 px-3.5 text-sm', icone: 'size-9' },
  pequeno: { texto: 'h-8 px-3 text-xs', icone: 'size-8' },
};

export type EstiloBotao = {
  variante?: VarianteBotao;
  tamanho?: TamanhoBotao;
  /** Botão só com ícone: quadrado (precisa de aria-label). */
  icone?: boolean;
  /** Cantos todo arredondados: círculo (com `icone`) ou pílula. Usado no menu do alto. */
  redondo?: boolean;
};

/** As classes de um botão do Psixia; serve também para <Link>, <a> e <label>. */
export function estiloBotao({
  variante = 'secundaria',
  tamanho = 'normal',
  icone = false,
  redondo = false,
}: EstiloBotao = {}): string {
  const t = TAMANHOS[tamanho];
  // Layout novo (21/12): todo botão é pílula e afunda de leve ao apertar (tato). `redondo` ficou
  // sem efeito e segue aceito para não mexer em quem já o passa.
  void redondo;
  return `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full active:scale-[.96] disabled:active:scale-100 max-md:min-h-11 ${icone ? 'max-md:min-w-11' : 'max-w-full max-md:h-auto max-md:py-2 max-md:text-center max-md:whitespace-normal'} whitespace-nowrap no-underline transition-[color,background-color,border-color,box-shadow,transform] duration-200 ease-curva select-none disabled:cursor-not-allowed disabled:opacity-50 ${
    icone ? t.icone : t.texto
  } ${VARIANTES[variante]}`;
}

export type BotaoProps = ButtonHTMLAttributes<HTMLButtonElement> & EstiloBotao;

/** Botão em pílula com 42 px de altura (alvo de toque confortável). */
export function Botao({
  variante = 'secundaria',
  tamanho,
  icone,
  redondo,
  className = '',
  type,
  ...resto
}: BotaoProps) {
  return (
    <button
      type={type ?? 'button'}
      className={`${estiloBotao({ variante, ...(tamanho ? { tamanho } : {}), ...(icone ? { icone } : {}), ...(redondo ? { redondo } : {}) })} ${className}`}
      {...resto}
    />
  );
}
