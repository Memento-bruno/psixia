import type { ReactNode } from 'react';

type Tom = 'perigo' | 'aviso' | 'info' | 'sucesso' | 'neutro';

const TONS: Record<Tom, string> = {
  perigo: 'bg-perigo-fundo text-perigo',
  aviso: 'bg-aviso-fundo text-aviso',
  info: 'bg-info-fundo text-info',
  sucesso: 'bg-sucesso-fundo text-sucesso',
  neutro: 'bg-superficie text-texto-suave',
};

/** Etiqueta curta de alerta (Aniv., Med., R$ 150). Sempre com texto: cor sozinha não informa. */
export function Etiqueta({
  tom = 'neutro',
  titulo,
  children,
}: {
  tom?: Tom;
  /** Explicação completa, mostrada ao passar o mouse e lida pelo leitor de tela. */
  titulo?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={titulo}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${TONS[tom]}`}
    >
      {children}
      {titulo && <span className="sr-only">: {titulo}</span>}
    </span>
  );
}
