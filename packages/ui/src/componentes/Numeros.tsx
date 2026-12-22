import type { ReactNode } from 'react';

export type Numero = { rotulo: string; valor: ReactNode; tom?: 'perigo' | 'normal' };

/** Faixa de indicadores (Hoje · A receber · Aniversário), divididos por linhas finas. */
export function FaixaDeNumeros({ itens }: { itens: readonly Numero[] }) {
  return (
    <dl
      className="grid border-b border-borda"
      style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}
    >
      {itens.map((n, i) => (
        <div
          key={n.rotulo}
          className={`px-4 py-3 ${i < itens.length - 1 ? 'border-r border-borda' : ''}`}
        >
          <dt className="text-xs text-texto-suave">{n.rotulo}</dt>
          <dd
            className={`numero-leve m-0 text-[26px] tabular-nums ${n.tom === 'perigo' ? 'text-perigo' : ''}`}
          >
            {n.valor}
          </dd>
        </div>
      ))}
    </dl>
  );
}
