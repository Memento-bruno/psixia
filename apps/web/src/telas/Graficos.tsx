// Gráficos do painel, em SVG puro (nada de biblioteca a baixar, funciona offline). Uma medida por
// gráfico: o app antigo misturava sessões e reais em dois eixos, o que engana a leitura.
import { type CSSProperties, useState } from 'react';
import { useAnimarAoVer } from './animarAoVer';

const L = 360;
const A = 150;
const ESQ = 44;
const BASE = A - 20;
const TOPO = 12;

/** Números redondos para o eixo (0, 1 mil, 2 mil…). */
function escala(maximo: number): number[] {
  if (maximo <= 0) return [0];
  const bruto = maximo / 3;
  const ordem = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * ordem).find((p) => p >= bruto) ?? bruto;
  return [0, passo, passo * 2, passo * 3].filter((v, i) => i === 0 || v - passo < maximo);
}

export type PontoColuna = {
  /** Na base da coluna ("J", "2025"). */
  curto: string;
  /** Na dica e para o leitor de tela ("janeiro de 2026"). */
  longo: string;
  valor: number | null;
  destaque?: boolean;
};

/** Colunas de uma medida só (meses de um ano, ou anos). `formatar` escreve o valor. */
export function Colunas({
  titulo,
  pontos,
  formatar,
  formatarEixo = formatar,
}: {
  titulo: string;
  pontos: readonly PontoColuna[];
  formatar: (v: number) => string;
  formatarEixo?: (v: number) => string;
}) {
  const valores = pontos.map((p) => p.valor);
  const n = Math.max(1, pontos.length);
  const algumDestaque = pontos.some((p) => p.destaque);
  const [foco, setFoco] = useState<number>();
  // Folga no alto para o rótulo de dados da coluna mais alta.
  const marcas = escala(Math.max(0, ...valores.map((v) => v ?? 0)) * 1.15);
  const topo = marcas.at(-1) || 1;
  const largura = (L - ESQ) / n;
  const barra = Math.min(24, largura - 6);
  const y = (v: number) => BASE - (v / topo) * (BASE - TOPO);
  const focado = foco === undefined ? undefined : valores[foco];
  const animar = useAnimarAoVer<HTMLElement>();

  return (
    <figure ref={animar} className="m-0 flex flex-col gap-1">
      <figcaption className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{titulo}</span>
        <span className="text-xs text-texto-suave tabular-nums" aria-live="polite">
          {foco !== undefined
            ? `${pontos[foco]?.longo}: ${focado === null || focado === undefined ? 'sem dados' : formatar(focado)}`
            : ' '}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${titulo}: ${pontos
          .map((p) => `${p.longo} ${p.valor === null ? 'sem dados' : formatar(p.valor)}`)
          .join(', ')}`}
        onMouseLeave={() => setFoco(undefined)}
      >
        {marcas.map((m) => (
          <g key={m}>
            <line x1={ESQ} x2={L} y1={y(m)} y2={y(m)} stroke="var(--borda)" strokeWidth={1} />
            <text
              x={ESQ - 6}
              y={y(m)}
              dy="0.32em"
              textAnchor="end"
              fontSize={10}
              fill="var(--texto-suave)"
            >
              {formatarEixo(m)}
            </text>
          </g>
        ))}
        {pontos.map((p, i) => {
          const v = p.valor;
          const destaque = !!p.destaque;
          const cx = ESQ + largura * i + largura / 2;
          const h = v ? Math.max(BASE - y(v), 2) : 0;
          const r = Math.min(4, h);
          const x0 = cx - barra / 2;
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: a dica também está no aria-label do gráfico.
            <g
              key={p.longo}
              onMouseEnter={() => setFoco(i)}
              onClick={() => setFoco(i)}
              style={{ cursor: 'default' }}
            >
              <rect
                x={cx - largura / 2}
                y={TOPO}
                width={largura}
                height={BASE - TOPO + 18}
                fill="transparent"
              />
              {h > 0 && (
                <path
                  d={`M${x0},${BASE} V${BASE - h + r} Q${x0},${BASE - h} ${x0 + r},${BASE - h} H${x0 + barra - r} Q${x0 + barra},${BASE - h} ${x0 + barra},${BASE - h + r} V${BASE} Z`}
                  className="anim-barra"
                  style={{ '--i': i } as CSSProperties}
                  fill="var(--primaria)"
                  opacity={
                    foco === undefined || foco === i
                      ? destaque || !algumDestaque
                        ? 1
                        : 0.75
                      : 0.35
                  }
                />
              )}
              {v !== null && v > 0 && (
                <text
                  x={cx}
                  y={BASE - h - 4}
                  textAnchor="middle"
                  fontSize={n > 12 ? 8 : 10}
                  fontWeight={600}
                  fill="var(--texto-suave)"
                  aria-hidden
                  className="anim-surgir pointer-events-none tabular-nums"
                  style={{ '--i': i } as CSSProperties}
                >
                  {formatarEixo(v)}
                </text>
              )}
              <text
                x={cx}
                y={A - 5}
                textAnchor="middle"
                fontSize={n > 12 ? 8 : 10}
                fontWeight={destaque ? 700 : 400}
                fill={destaque ? 'var(--texto)' : 'var(--texto-suave)'}
              >
                {n > 12 ? p.curto.slice(-2) : p.curto}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Palavras mais frequentes, do maior para o menor, com o tamanho pelo número de sessões. */
export function NuvemPalavras({
  palavras,
}: {
  palavras: readonly { palavra: string; sessoes: number }[];
}) {
  const animar = useAnimarAoVer<HTMLUListElement>();
  if (palavras.length === 0)
    return <p className="m-0 text-sm text-texto-suave">Sem evoluções escritas neste período.</p>;
  const max = palavras[0]?.sessoes ?? 1;
  const min = palavras.at(-1)?.sessoes ?? 1;
  return (
    <ul
      ref={animar}
      className="m-0 flex list-none flex-wrap items-baseline gap-x-3 gap-y-1 p-0"
      aria-label="Palavras mais frequentes"
    >
      {palavras.map((p, i) => {
        const t = max === min ? 1 : (p.sessoes - min) / (max - min);
        return (
          <li
            key={p.palavra}
            title={`${p.palavra}: em ${p.sessoes} ${p.sessoes === 1 ? 'sessão' : 'sessões'}`}
            className="anim-palavra max-w-full leading-tight [overflow-wrap:anywhere]"
            style={
              {
                '--i': i,
                fontSize: `${0.8 + t * 1.1}rem`,
                fontWeight: t > 0.6 ? 700 : t > 0.25 ? 600 : 400,
                color: t > 0.4 ? 'var(--primaria)' : 'var(--texto-suave)',
              } as CSSProperties
            }
          >
            {p.palavra}
            <span className="sr-only"> ({p.sessoes})</span>
          </li>
        );
      })}
    </ul>
  );
}
