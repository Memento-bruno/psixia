export type OpcaoSegmentada<T extends string> = { valor: T; rotulo: string; contagem?: number };

export type SegmentadoProps<T extends string> = {
  rotulo: string;
  opcoes: readonly OpcaoSegmentada<T>[];
  /** `null`: nenhuma opção escolhida ainda. */
  valor: T | null;
  aoMudar: (valor: T) => void;
};

/** Escolha de uma opção entre poucas (ex.: Ativos / Inativos / Alta / Todos). */
export function Segmentado<T extends string>({
  rotulo,
  opcoes,
  valor,
  aoMudar,
}: SegmentadoProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={rotulo}
      className="grid gap-0.5 rounded-ui bg-superficie p-[3px]"
      style={{ gridTemplateColumns: `repeat(${opcoes.length}, minmax(0, 1fr))` }}
    >
      {opcoes.map((o) => {
        const ativo = o.valor === valor;
        return (
          // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
          <button
            key={o.valor}
            type="button"
            role="radio"
            aria-checked={ativo}
            onClick={() => aoMudar(o.valor)}
            className={`h-[34px] rounded-[6px] text-[13px] transition-colors ${
              ativo
                ? 'bg-segmento font-semibold text-texto shadow-ui'
                : 'text-texto-suave hover:text-texto'
            }`}
          >
            {o.rotulo}
            {o.contagem !== undefined && <span className="ml-1 tabular-nums">{o.contagem}</span>}
          </button>
        );
      })}
    </div>
  );
}
