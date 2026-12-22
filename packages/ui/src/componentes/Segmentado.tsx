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
  const indice = opcoes.findIndex((o) => o.valor === valor);
  return (
    <div
      role="radiogroup"
      aria-label={rotulo}
      className="relative grid rounded-full border border-borda bg-superficie-elevada p-[3px]"
      style={{ gridTemplateColumns: `repeat(${opcoes.length}, minmax(0, 1fr))` }}
    >
      {/* A marca escura desliza até a opção escolhida (layout novo, 21/12). */}
      {indice >= 0 && (
        <span
          aria-hidden
          className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-full bg-primaria transition-transform duration-[400ms] ease-curva"
          style={{
            width: `calc((100% - 6px) / ${opcoes.length})`,
            transform: `translateX(${indice * 100}%)`,
          }}
        />
      )}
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
            className={`relative h-[34px] cursor-pointer rounded-full px-2 text-[13px] transition-colors duration-300 ${
              ativo ? 'font-semibold text-sobre-primaria' : 'text-texto-suave hover:text-texto'
            }`}
          >
            {o.rotulo}
            {o.contagem !== undefined && (
              <span className="ml-1 font-normal tabular-nums opacity-70">{o.contagem}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
