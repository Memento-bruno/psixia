// Rubrica desenhada com o dedo, a caneta ou o mouse. Guarda os traços (pontos), não uma imagem:
// fica pequena para caber no link e o app a desenha igual em qualquer tamanho.
import { caminhoRubrica, LIMITES_ENVELOPE, type Rubrica as Tracos } from '@psixia/core';
import { Botao } from '@psixia/ui';
import { Eraser } from 'lucide-react';
import { useRef, useState } from 'react';

const L = LIMITES_ENVELOPE.rubricaLargura;
const A = LIMITES_ENVELOPE.rubricaAltura;

export function Rubrica({ valor, aoMudar }: { valor: Tracos; aoMudar: (r: Tracos) => void }) {
  const area = useRef<SVGSVGElement>(null);
  const [atual, setAtual] = useState<number[] | null>(null);

  const ponto = (e: React.PointerEvent) => {
    const r = area.current?.getBoundingClientRect();
    if (!r) return [0, 0];
    return [
      Math.round(((e.clientX - r.left) / r.width) * L),
      Math.round(((e.clientY - r.top) / r.height) * A),
    ];
  };
  const total = valor.reduce((n, t) => n + t.length / 2, 0) + (atual?.length ?? 0) / 2;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span id="rubrica-rotulo" className="text-sm font-medium">
          Sua rubrica
        </span>
        <Botao
          variante="fantasma"
          tamanho="pequeno"
          onClick={() => aoMudar([])}
          disabled={valor.length === 0}
        >
          <Eraser size={14} aria-hidden /> Limpar
        </Botao>
      </div>
      <svg
        ref={area}
        role="img"
        aria-label="Quadro para desenhar a rubrica"
        data-testid="rubrica"
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full touch-none rounded-ui border border-dashed border-texto-fraco bg-superficie-elevada"
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setAtual(ponto(e));
        }}
        onPointerMove={(e) => {
          if (!atual || total >= LIMITES_ENVELOPE.rubricaPontos) return;
          const [x, y] = ponto(e);
          const ux = atual.at(-2) ?? 0;
          const uy = atual.at(-1) ?? 0;
          // Só guarda quando o dedo andou um pouco: menos pontos, mesmo desenho.
          if (Math.abs((x ?? 0) - ux) + Math.abs((y ?? 0) - uy) < 3) return;
          setAtual([...atual, x ?? 0, y ?? 0]);
        }}
        onPointerUp={() => {
          if (atual) aoMudar([...valor, atual]);
          setAtual(null);
        }}
        onPointerCancel={() => setAtual(null)}
      >
        <line x1={20} x2={L - 20} y1={A - 40} y2={A - 40} stroke="var(--borda)" strokeWidth={2} />
        <path
          d={caminhoRubrica(atual ? [...valor, atual] : valor)}
          fill="none"
          stroke="var(--texto)"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <p className="m-0 text-xs text-texto-suave">Desenhe com o dedo ou o mouse no quadro.</p>
    </div>
  );
}

/** A rubrica guardada, para o app mostrar no pedido e no documento. */
export function RubricaDesenhada({
  rubrica,
  className = '',
}: {
  rubrica: Tracos;
  className?: string;
}) {
  return (
    <svg
      viewBox={`0 0 ${L} ${A}`}
      role="img"
      aria-label="Rubrica do paciente"
      className={`h-auto w-full max-w-xs ${className}`}
    >
      <path
        d={caminhoRubrica(rubrica)}
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
