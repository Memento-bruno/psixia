import { Search } from 'lucide-react';
import type { InputHTMLAttributes } from 'react';

export type CampoBuscaProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  rotulo: string;
};

/** Campo de busca com lupa. `rotulo` vai para o leitor de tela. */
export function CampoBusca({ rotulo, className = '', ...resto }: CampoBuscaProps) {
  return (
    <label
      className={`flex h-[42px] items-center gap-2 rounded-full border border-borda bg-superficie-elevada px-4 transition-[border-color,box-shadow] duration-200 ease-curva focus-within:border-primaria focus-within:shadow-ui ${className}`}
    >
      <Search size={16} aria-hidden className="shrink-0 text-texto-suave" />
      <span className="sr-only">{rotulo}</span>
      <input
        type="search"
        className="min-w-0 flex-1 bg-transparent text-[15px] text-texto outline-none placeholder:text-texto-fraco"
        {...resto}
      />
    </label>
  );
}
