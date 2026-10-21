import type { ButtonHTMLAttributes } from 'react';

type Variante = 'primaria' | 'secundaria' | 'fantasma' | 'perigo';

const VARIANTES: Record<Variante, string> = {
  primaria: 'bg-primaria text-sobre-primaria hover:bg-primaria-forte font-semibold',
  secundaria: 'bg-superficie text-texto hover:bg-borda font-medium',
  fantasma: 'bg-transparent text-texto-suave hover:bg-superficie font-medium',
  perigo: 'bg-perigo-fundo text-perigo hover:brightness-95 font-semibold',
};

export type BotaoProps = ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante };

/** Botão com 40 px de altura (alvo de toque confortável) e cantos de 8 px. */
export function Botao({ variante = 'secundaria', className = '', type, ...resto }: BotaoProps) {
  return (
    <button
      type={type ?? 'button'}
      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-ui px-3.5 text-sm transition-colors disabled:opacity-50 ${VARIANTES[variante]} ${className}`}
      {...resto}
    />
  );
}
