// Gráficos do painel novo (redesign, 2026-10-23), em SVG puro como os da Fase 5: nada a baixar,
// funciona sem internet, usa os azuis da paleta (var(--grafico)) e o modo escuro.
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import type { CelulaHorario, Cenarios } from '../app/analises';
import { DIAS_SEMANA } from '../app/analises';
import {
  MAX_PALAVRAS_NUVEM,
  MAX_PALAVRAS_NUVEM_CELULAR,
  montarNuvem,
  pesoDaFonte,
} from '../app/nuvem';
import { larguraTexto, rotuloCurto } from '../app/rotulos';
import { useAnimarAoVer } from './animarAoVer';

/** Quanto dura o traço de uma linha (estilo.css, --duracao-linha); a previsão começa depois. */
const DURACAO_LINHA = 1;

/** As três linhas da previsão: além da cor, o traço diferencia (quem não distingue cores lê igual). */
export const CENARIOS = [
  { chave: 'melhor', nome: 'Melhor cenário', cor: 'var(--positivo)', traco: undefined },
  { chave: 'medio', nome: 'Cenário médio', cor: 'var(--texto-fraco)', traco: '6 4' },
  { chave: 'pior', nome: 'Pior cenário', cor: 'var(--negativo)', traco: '2 4' },
] as const;

/**
 * A largura real do gráfico em pixels: o SVG desenha 1 para 1, então as letras ficam do mesmo
 * tamanho no celular e no computador (com viewBox fixo, no celular elas encolhiam demais).
 */
function useLargura(padrao: number) {
  // Ref de função: se o elemento medido só aparece depois (ex.: a nuvem quando chegam as
  // palavras), a medida começa nessa hora.
  const [el, ref] = useState<HTMLDivElement | null>(null);
  const [largura, setLargura] = useState(padrao);
  useEffect(() => {
    if (!el) return;
    const medir = () => setLargura(Math.max(280, Math.round(el.clientWidth)));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, largura] as const;
}
const A = 250;
const ESQ = 48;
const DIR = 8;
const TOPO = 22;
const BASE = A - 28;

/** Números redondos para o eixo (0, 4 mil, 8 mil…). */
function marcas(minimo: number, maximo: number, divisoes = 4): number[] {
  if (maximo <= minimo) return [minimo];
  const bruto = (maximo - minimo) / divisoes;
  const ordem = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * ordem).find((p) => p >= bruto) ?? bruto;
  const ini = Math.floor(minimo / passo) * passo;
  const r: number[] = [];
  for (let v = ini; v < maximo + passo; v += passo) r.push(v);
  return r;
}

export type PontoMensal = {
  curto: string;
  longo: string;
  /** O realizado (faturado, ticket, presença); `null` = sem dado ou mês futuro. */
  valor: number | null;
  /** Parte paga da barra (só na receita). */
  pago?: number | null;
  /** O mesmo ponto no período comparado (cinza). */
  comparado?: number | null;
  previsao?: Cenarios | null;
  /** Mês corrente: a barra é parcial (mais clara). */
  parcial?: boolean;
  /** Com um período no filtro: `true` no que está escolhido; os outros meses ficam apagados. */
  marcado?: boolean;
};

export function Legenda({ itens }: { itens: { nome: string; marca: ReactNode }[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-texto-suave">
      {itens.map((i) => (
        <li key={i.nome} className="flex items-center gap-1.5">
          {i.marca}
          {i.nome}
        </li>
      ))}
    </ul>
  );
}

export const marcaBarra = (cor: string, opacidade = 1) => (
  <span
    aria-hidden
    className="inline-block size-3 rounded-[3px]"
    style={{ background: cor, opacity: opacidade }}
  />
);
export const marcaLinha = (cor: string, traco?: string) => (
  <svg aria-hidden width="18" height="6" className="shrink-0">
    <line
      x1="1"
      x2="17"
      y1="3"
      y2="3"
      stroke={cor}
      strokeWidth="2.5"
      strokeDasharray={traco}
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Um ano mês a mês: barras (receita: faturado claro, pago forte) ou linha (ticket, presença),
 * com a série comparada em cinza e a previsão em três linhas a partir do último mês realizado.
 */
export function GraficoMensal({
  titulo,
  pontos,
  tipo,
  formatar,
  formatarEixo = formatar,
  piso,
  teto,
  rotuloComparado,
  aoEscolher,
  formatarRotulo,
  rotuloBarra,
  pontilhado = false,
}: {
  titulo: string;
  pontos: readonly PontoMensal[];
  tipo: 'barras' | 'linha';
  formatar: (v: number) => string;
  formatarEixo?: (v: number) => string;
  /** Linha: o eixo começa aqui (ex.: presença a partir de 50%); barras sempre em 0. */
  piso?: number;
  /** Linha: o eixo nunca passa daqui (presença: 100%). */
  teto?: number;
  rotuloComparado?: string;
  /** Tocar num mês também escolhe esse mês no filtro. */
  aoEscolher?: (i: number) => void;
  /** O rótulo de dados em cima de cada barra ou ponto, curto (padrão: o mesmo do eixo). */
  formatarRotulo?: (v: number) => string;
  /** Barras: o rótulo inteiro de cada mês (ex.: "R$ 300 / R$ 600" quando só parte foi paga). */
  rotuloBarra?: (q: PontoMensal) => string;
  /** Grade e eixos X e Y em linhas pontilhadas (financeiro do paciente). */
  pontilhado?: boolean;
}) {
  const rotulo = formatarRotulo ?? formatarEixo;
  const [foco, setFoco] = useState<number>();
  const [medir, L] = useLargura(720);
  const caixa = useAnimarAoVer<HTMLDivElement>(medir);
  const algumMarcado = pontos.some((q) => q.marcado);
  /** Fora do período escolhido, mais apagado (o ano todo continua à vista para comparar). */
  const apagado = (i: number) => algumMarcado && !pontos[i]?.marcado;
  const estreito = L < 520;
  const n = Math.max(1, pontos.length);
  const todos = pontos
    .flatMap((p) => [p.valor, p.comparado, p.previsao?.melhor, p.previsao?.pior])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const maximo = Math.max(0, ...todos);
  const minimoDados = todos.length ? Math.min(...todos) : 0;
  let eixo: number[];
  if (tipo === 'barras') {
    // Barras sempre do zero, com folga no alto para o rótulo da barra mais alta.
    eixo = marcas(0, (maximo || 1) * 1.12);
  } else {
    // Linhas: o eixo abraça os dados (pedido do Bruno: antes sobrava espaço e as linhas ficavam
    // espremidas embaixo), com um respiro em cima para os rótulos; nunca abaixo de zero nem
    // acima do teto (presença não passa de 100%).
    const folga = Math.max((maximo - minimoDados) * 0.15, Math.abs(maximo) * 0.02, 1e-6);
    let baixo = minimoDados - folga;
    if (piso !== undefined) baixo = Math.min(baixo, piso);
    if (minimoDados >= 0) baixo = Math.max(0, baixo);
    let alto = maximo + folga * 1.5;
    if (teto !== undefined) alto = Math.min(alto, teto);
    eixo = marcas(baixo, alto, 6).filter((m) => teto === undefined || m <= teto + 1e-9);
  }
  const lo = eixo[0] ?? 0;
  const hi = eixo.at(-1) || 1;
  const y = (v: number) => BASE - ((v - lo) / (hi - lo || 1)) * (BASE - TOPO);
  const largura = (L - ESQ - DIR) / n;
  const x = (i: number) => ESQ + largura * i + largura / 2;
  const barra = Math.min(30, largura * 0.55);

  const reais = pontos.map((p, i) => (p.valor === null || p.parcial ? null : { i, v: p.valor }));
  const ultimoReal = [...reais].reverse().find((r) => r !== null) ?? null;
  const comPrevisao = pontos.some((p) => p.previsao);
  const caminho = (pts: { i: number; v: number }[]) =>
    pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const linhaCenario = (c: keyof Cenarios) => {
    const pts = pontos
      .map((p, i) => (p.previsao ? { i, v: p.previsao[c] } : null))
      .filter((p): p is { i: number; v: number } => p !== null);
    return ultimoReal ? [ultimoReal, ...pts] : pts;
  };
  const faixa = () => {
    const alto = linhaCenario('melhor');
    const baixo = linhaCenario('pior').reverse();
    if (alto.length < 2) return '';
    return `${caminho(alto)} ${baixo.map((p) => `L${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')} Z`;
  };
  const p = foco === undefined ? undefined : pontos[foco];

  const descricao = pontos
    .map((q) => {
      const partes = [q.longo];
      if (q.valor !== null) partes.push(`${q.parcial ? 'até hoje ' : ''}${formatar(q.valor)}`);
      if (q.pago != null) partes.push(`pago ${formatar(q.pago)}`);
      if (q.previsao)
        partes.push(
          `previsão provável ${formatar(q.previsao.medio)}, pior ${formatar(q.previsao.pior)}, melhor ${formatar(q.previsao.melhor)}`,
        );
      if (q.comparado != null)
        partes.push(`${rotuloComparado ?? 'comparado'} ${formatar(q.comparado)}`);
      return partes.join(' ');
    })
    .join('; ');

  return (
    <div ref={caixa} className="flex flex-col gap-2">
      <p className="m-0 min-h-5 text-xs text-texto-suave tabular-nums" aria-live="polite">
        {p ? (
          <>
            <strong className="text-texto">{p.longo}</strong>
            {p.valor !== null && ` · ${p.parcial ? 'até hoje ' : ''}${formatar(p.valor)}`}
            {p.pago != null && ` (pago ${formatar(p.pago)})`}
            {p.previsao &&
              ` · previsão provável ${formatar(p.previsao.medio)} (pior ${formatar(p.previsao.pior)}, melhor ${formatar(p.previsao.melhor)})`}
            {p.comparado != null &&
              ` · ${rotuloComparado ?? 'comparado'}: ${formatar(p.comparado)}`}
          </>
        ) : (
          'Passe o mouse ou toque num mês para ver os valores.'
        )}
      </p>
      <svg
        viewBox={`0 0 ${L} ${A}`}
        className="h-auto w-full"
        role="img"
        aria-label={`${titulo}: ${descricao}`}
        onMouseLeave={() => setFoco(undefined)}
      >
        {pontos.map((q, i) =>
          q.marcado ? (
            <rect
              key={`faixa-${q.longo}`}
              x={x(i) - largura / 2}
              y={TOPO - 6}
              width={largura}
              height={BASE - TOPO + 6}
              rx={6}
              fill="var(--grafico)"
              opacity={0.07}
            />
          ) : null,
        )}
        {eixo.map((m) => (
          <g key={m}>
            <line
              x1={ESQ}
              x2={L - DIR}
              y1={y(m)}
              y2={y(m)}
              stroke={pontilhado && m === lo ? 'var(--texto-fraco)' : 'var(--borda)'}
              strokeWidth={1}
              strokeDasharray={pontilhado ? '2 4' : undefined}
              strokeLinecap="round"
            />
            <text
              x={ESQ - 8}
              y={y(m)}
              dy="0.32em"
              textAnchor="end"
              fontSize={12}
              fill="var(--texto-suave)"
            >
              {formatarEixo(m)}
            </text>
          </g>
        ))}
        {pontilhado && (
          <line
            x1={ESQ}
            x2={ESQ}
            y1={TOPO}
            y2={BASE}
            stroke="var(--texto-fraco)"
            strokeWidth={1}
            strokeDasharray="2 4"
            strokeLinecap="round"
          />
        )}
        {comPrevisao && ultimoReal && (
          <g>
            <line
              x1={x(ultimoReal.i) + largura / 2}
              x2={x(ultimoReal.i) + largura / 2}
              y1={TOPO}
              y2={BASE}
              stroke="var(--texto-fraco)"
              strokeDasharray="3 3"
            />
            {/* Bem no alto, acima da folga dos rótulos: não encavala com o número da barra. */}
            <text
              x={x(ultimoReal.i) + largura / 2 + 4}
              y={TOPO - 9}
              fontSize={estreito ? 10 : 11}
              fill="var(--texto-suave)"
            >
              previsão
            </text>
          </g>
        )}
        {tipo === 'barras' &&
          pontos.map((q, i) => {
            if (q.valor === null || q.valor <= 0) return null;
            const topo = y(q.valor);
            const pago = q.pago ?? null;
            // Mês fora de foco: azul mais claro, sem transparência (o azul sobre o areia virava cinza).
            const fora = foco !== undefined && foco !== i;
            return (
              <g key={q.longo} opacity={apagado(i) ? 0.4 : 1}>
                <rect
                  x={x(i) - barra / 2}
                  y={topo}
                  width={barra}
                  height={Math.max(BASE - topo, 2)}
                  rx={5}
                  fill="var(--grafico-suave)"
                  opacity={(q.parcial ? 0.6 : 1) * (fora ? 0.55 : 1)}
                  className="anim-barra"
                  style={{ '--i': i } as CSSProperties}
                />
                {pago !== null && pago > 0 && (
                  <rect
                    x={x(i) - barra / 2}
                    y={y(pago)}
                    width={barra}
                    height={Math.max(BASE - y(pago), 2)}
                    rx={5}
                    fill={fora ? 'var(--grafico-apagado)' : 'var(--grafico)'}
                    opacity={q.parcial ? 0.6 : 1}
                    className="anim-barra"
                    style={{ '--i': i } as CSSProperties}
                  />
                )}
                <RotuloDeDados
                  x={x(i)}
                  y={topo}
                  largura={largura}
                  texto={rotuloBarra ? rotuloBarra(q) : rotulo(q.valor)}
                  ordem={i}
                />
              </g>
            );
          })}
        {tipo === 'linha' &&
          (() => {
            const pts = reais.filter((r): r is { i: number; v: number } => r !== null);
            if (pts.length < 1) return null;
            return (
              <>
                {pts.length > 1 && (
                  <path
                    d={`${caminho(pts)} L${x(pts.at(-1)?.i ?? 0)},${BASE} L${x(pts[0]?.i ?? 0)},${BASE} Z`}
                    fill="var(--grafico)"
                    opacity={0.08}
                    // A área vem junto com o traço, da esquerda para a direita.
                    className="anim-varrer"
                  />
                )}
                <path
                  d={caminho(pts)}
                  pathLength={1}
                  fill="none"
                  stroke="var(--grafico)"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  className="anim-linha"
                />
                {pts.map((q) => (
                  <circle
                    key={q.i}
                    cx={x(q.i)}
                    cy={y(q.v)}
                    r={foco === q.i ? 5 : 3.5}
                    fill="var(--grafico)"
                    opacity={apagado(q.i) ? 0.4 : 1}
                    className="anim-ponto"
                    style={{ '--t': posicaoNaLinha(q.i, pts) } as CSSProperties}
                  />
                ))}
                {pts.map((q) => (
                  <RotuloDeDados
                    key={`r-${q.i}`}
                    x={x(q.i)}
                    y={y(q.v) - 4}
                    largura={largura}
                    texto={rotulo(q.v)}
                    abaixo={y(q.v) < TOPO + 14}
                    t={posicaoNaLinha(q.i, pts)}
                  />
                ))}
              </>
            );
          })()}
        {pontos.some((q) => q.comparado != null) && (
          <g className="anim-varrer">
            <path
              d={caminho(
                pontos
                  .map((q, i) => (q.comparado != null ? { i, v: q.comparado } : null))
                  .filter((q): q is { i: number; v: number } => q !== null),
              )}
              fill="none"
              stroke="var(--texto-fraco)"
              strokeWidth={1.5}
              strokeDasharray="1 4"
              strokeLinecap="round"
            />
            {pontos.map((q, i) =>
              q.comparado != null ? (
                <circle
                  key={q.longo}
                  cx={x(i)}
                  cy={y(q.comparado)}
                  r={2.5}
                  fill="var(--texto-fraco)"
                />
              ) : null,
            )}
          </g>
        )}
        {comPrevisao && (
          // A previsão continua de onde o realizado parou: só começa quando ele termina.
          <g className="anim-varrer" style={{ '--atraso': `${DURACAO_LINHA}s` } as CSSProperties}>
            <path d={faixa()} fill="var(--grafico)" opacity={0.08} />
            {CENARIOS.map((c) => {
              const pts = linhaCenario(c.chave);
              return (
                <g key={c.chave}>
                  <path
                    d={caminho(pts)}
                    fill="none"
                    stroke={c.cor}
                    strokeWidth={2.5}
                    strokeDasharray={c.traco}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.slice(ultimoReal ? 1 : 0).map((q) => (
                    <circle
                      key={q.i}
                      cx={x(q.i)}
                      cy={y(q.v)}
                      r={3.5}
                      fill="var(--superficie-elevada)"
                      stroke={c.cor}
                      strokeWidth={2}
                    />
                  ))}
                </g>
              );
            })}
            {/* Só o cenário médio leva número, por cima das linhas; no mês em que ele cairia sobre o
                valor já escrito (o mês corrente, ainda parcial), fica só o valor. */}
            {linhaCenario('medio')
              .slice(ultimoReal ? 1 : 0)
              .filter((q) => {
                const v = pontos[q.i]?.valor;
                return v == null || Math.abs(y(v) - y(q.v)) >= 16;
              })
              .map((q) => (
                <RotuloDeDados
                  key={`r-${q.i}`}
                  x={x(q.i)}
                  y={y(q.v) - 4}
                  largura={largura}
                  texto={rotulo(q.v)}
                  abaixo={y(q.v) < TOPO + 14}
                  cor="var(--grafico-forte)"
                />
              ))}
          </g>
        )}
        {pontos.map((q, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: os valores também estão no aria-label do gráfico.
          <g
            key={`alvo-${q.longo}`}
            onMouseEnter={() => setFoco(i)}
            onClick={() => {
              setFoco(i);
              aoEscolher?.(i);
            }}
            style={aoEscolher ? { cursor: 'pointer' } : undefined}
          >
            <rect
              x={x(i) - largura / 2}
              y={TOPO}
              width={largura}
              height={A - TOPO}
              fill="transparent"
            />
            <text
              x={x(i)}
              y={A - 8}
              textAnchor="middle"
              fontSize={12}
              fontWeight={foco === i || q.marcado ? 700 : 400}
              fill={foco === i || q.marcado ? 'var(--texto)' : 'var(--texto-suave)'}
            >
              {estreito ? q.curto.charAt(0).toUpperCase() : q.curto}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Onde o ponto `i` está na linha, de 0 (primeiro) a 1 (último): o ponto surge quando o traço passa. */
function posicaoNaLinha(i: number, pts: readonly { i: number }[]): number {
  const a = pts[0]?.i ?? 0;
  const b = pts.at(-1)?.i ?? 0;
  return b > a ? (i - a) / (b - a) : 0;
}

/**
 * O valor escrito em cima da barra ou do ponto (pedido do Bruno: ler sem passar o mouse). Com
 * espaço, deitado; em coluna estreita (celular), a versão curta deitada ("1,7k"); só sem
 * espaço nem para ela, em pé.
 */
function RotuloDeDados({
  x,
  y,
  largura,
  cor = 'var(--texto-suave)',
  abaixo = false,
  ordem,
  t,
  texto: inteiro,
}: {
  x: number;
  y: number;
  largura: number;
  texto: string;
  cor?: string;
  /** Sem espaço em cima (ponto colado no topo, como presença de 100%): escreve embaixo. */
  abaixo?: boolean;
  /** Barras: o índice da coluna (o número aparece logo depois de a barra crescer). */
  ordem?: number;
  /** Linhas: a posição do ponto (0 a 1): o número aparece quando o traço chega nele. */
  t?: number;
}) {
  // Primeiro tenta o texto inteiro deitado; não cabendo, a versão curta deitada (celular);
  // só em último caso em pé.
  const curto = rotuloCurto(inteiro);
  const texto =
    larguraTexto(inteiro, 11) + 4 <= largura || larguraTexto(curto, 10) + 3 > largura
      ? inteiro
      : curto;
  const deitado = larguraTexto(texto, texto === inteiro ? 11 : 10) + 3 <= largura;
  const fonte = deitado && texto === inteiro ? 11 : 10;
  // `y` chega 4 px acima do ponto; embaixo, desce o bastante para não cobrir o ponto.
  const yy = abaixo ? y + (deitado ? 26 : 14) : y - 4;
  return (
    <text
      x={x}
      y={yy}
      textAnchor={deitado ? 'middle' : abaixo ? 'end' : 'start'}
      dominantBaseline={deitado ? 'auto' : 'central'}
      transform={deitado ? undefined : `rotate(-90 ${x} ${yy})`}
      fontSize={fonte}
      fontWeight={600}
      fill={cor}
      // Contorno da cor do fundo: o número continua legível quando passa uma linha por trás.
      stroke="var(--superficie-elevada)"
      strokeWidth={3}
      strokeLinejoin="round"
      paintOrder="stroke"
      aria-hidden
      className={`${t === undefined ? 'anim-surgir' : 'anim-ponto'} pointer-events-none tabular-nums`}
      style={
        {
          '--i': ordem ?? 0,
          '--t': t,
        } as CSSProperties
      }
    >
      {texto}
    </text>
  );
}

/** Barras deitadas (faixa etária, maiores pacientes). */
export function BarrasDeitadas({
  itens,
  formatar,
  rotulo,
}: {
  itens: readonly { nome: string; valor: number; dica?: string }[];
  formatar: (v: number) => string;
  rotulo: string;
}) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  const animar = useAnimarAoVer<HTMLUListElement>();
  return (
    <ul
      ref={animar}
      aria-label={rotulo}
      className="m-0 flex flex-1 list-none flex-col justify-between gap-2 p-0"
    >
      {itens.map((i, n) => (
        <li
          key={i.nome}
          className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)_auto] items-center gap-2 text-sm"
          title={i.dica}
        >
          <span className="truncate text-texto-suave">{i.nome}</span>
          <span className="h-2.5 rounded-full bg-superficie">
            <span
              className="anim-barra-deitada block h-2.5 rounded-full bg-grafico"
              style={{ width: `${(i.valor / max) * 100}%`, '--i': n } as CSSProperties}
            />
          </span>
          <span className="min-w-12 text-right font-semibold tabular-nums">
            {formatar(i.valor)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Pares de colunas por mês (entradas e saídas). */
export function ColunasPares({
  pontos,
  nomes,
  rotulo,
  aoEscolher,
  formatar = String,
  cores = ['var(--grafico)', 'color-mix(in oklab, var(--grafico) 40%, var(--fundo))'],
  apagarOutros = true,
}: {
  pontos: readonly { curto: string; longo: string; a: number; b: number; marcado?: boolean }[];
  /** Com um mês marcado, os outros ficam apagados (filtro do painel). No Financeiro, não. */
  apagarOutros?: boolean;
  nomes: [string, string];
  rotulo: string;
  /** Tocar num mês escolhe esse mês no filtro. */
  aoEscolher?: (i: number) => void;
  /** O número em cima de cada barra (padrão: a contagem; no Financeiro, reais curtos). */
  formatar?: (v: number) => string;
  cores?: [string, string];
}) {
  const max = Math.max(1, ...pontos.flatMap((p) => [p.a, p.b]));
  const algumMarcado = apagarOutros && pontos.some((p) => p.marcado);
  const animar = useAnimarAoVer<HTMLDivElement>();
  return (
    <div ref={animar} className="flex flex-col gap-2">
      <div
        role="img"
        aria-label={`${rotulo}: ${pontos.map((p) => `${p.longo} ${formatar(p.a)} ${nomes[0].toLowerCase()}, ${formatar(p.b)} ${nomes[1].toLowerCase()}`).join('; ')}`}
        className="flex h-36 items-end gap-1"
      >
        {pontos.map((p, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: os valores também estão no aria-label do gráfico.
          // biome-ignore lint/a11y/useKeyWithClickEvents: o mesmo mês se escolhe no filtro, pelo teclado.
          <div
            key={p.longo}
            onClick={aoEscolher ? () => aoEscolher(i) : undefined}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[6px] ${
              p.marcado ? 'bg-info-fundo' : ''
            } ${algumMarcado && !p.marcado ? 'opacity-40' : ''} ${aoEscolher ? 'cursor-pointer' : ''}`}
            title={`${p.longo}: ${formatar(p.a)} ${nomes[0].toLowerCase()}, ${formatar(p.b)} ${nomes[1].toLowerCase()}`}
          >
            <div className="flex h-28 items-end gap-1">
              {[
                { v: p.a, cor: cores[0] },
                { v: p.b, cor: cores[1] },
              ].map((b, k) => (
                // O número em cima de cada barra: lê sem passar o mouse.
                <span
                  key={k === 0 ? 'a' : 'b'}
                  className="flex h-full w-2 flex-col items-center justify-end @2xl:w-4"
                >
                  <span
                    aria-hidden
                    className={`anim-surgir text-[9px] leading-3 font-semibold text-texto-suave tabular-nums ${
                      // Duas barras finas lado a lado: número de 3+ algarismos em pé, para os
                      // dois não se encostarem ("150150"), no celular e no computador.
                      formatar(b.v).length > 2 ? '[writing-mode:vertical-rl] rotate-180 pb-0.5' : ''
                    }`}
                    style={{ '--i': i * 2 + k } as CSSProperties}
                  >
                    {b.v ? formatar(b.v) : ''}
                  </span>
                  <span
                    className="anim-barra w-full rounded-t-[3px]"
                    style={
                      {
                        height: `${(b.v / max) * 85}%`,
                        background: b.cor,
                        '--i': i * 2 + k,
                      } as CSSProperties
                    }
                  />
                </span>
              ))}
            </div>
            <span
              className={`text-[11px] ${p.marcado ? 'font-bold text-texto' : 'text-texto-suave'}`}
            >
              {p.curto}
            </span>
          </div>
        ))}
      </div>
      <Legenda
        itens={[
          { nome: nomes[0], marca: marcaBarra(cores[0]) },
          { nome: nomes[1], marca: marcaBarra(cores[1]) },
        ]}
      />
    </div>
  );
}

/** Dias da semana × hora de início, mais escuro = mais sessões. */
export function MapaDeCalor({ celulas }: { celulas: readonly CelulaHorario[] }) {
  const animar = useAnimarAoVer<HTMLDivElement>();
  if (celulas.length === 0)
    return (
      <p className="m-0 text-sm text-texto-suave">Nenhuma sessão com horário neste período.</p>
    );
  const horas = celulas.map((c) => c.hora);
  const h0 = Math.min(...horas);
  const h1 = Math.max(...horas);
  const colunas = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);
  const dias = [1, 2, 3, 4, 5, 6, 0].filter(
    (d) => (d !== 0 && d !== 6) || celulas.some((c) => c.dia === d),
  );
  const max = Math.max(...celulas.map((c) => c.sessoes));
  const achar = (d: number, h: number) => celulas.find((c) => c.dia === d && c.hora === h);
  const maisCheio = [...celulas].sort((a, b) => b.sessoes - a.sessoes)[0];
  const maisFaltas = celulas
    .filter((c) => c.sessoes >= 5)
    .sort((a, b) => b.faltas / b.sessoes - a.faltas / a.sessoes)[0];
  return (
    <div ref={animar} className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full table-fixed border-separate border-spacing-[3px] text-[10px] text-texto-suave">
          <thead>
            <tr>
              <th scope="col" className="w-7 font-normal">
                <span className="sr-only">Dia</span>
              </th>
              {colunas.map((h) => (
                <th key={h} scope="col" className="font-normal">
                  {h % 2 === 0 ? `${h}h` : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {dias.map((d, linha) => (
              <tr key={d}>
                <th scope="row" className="text-left font-normal">
                  {DIAS_SEMANA[d]}
                </th>
                {colunas.map((h) => {
                  const c = achar(d, h);
                  const t = c ? c.sessoes / max : 0;
                  return (
                    <td
                      key={h}
                      title={
                        c
                          ? `${DIAS_SEMANA[d]} ${h}h: ${c.sessoes} ${c.sessoes === 1 ? 'sessão' : 'sessões'}, ${Math.round((c.faltas / c.sessoes) * 100)}% de faltas`
                          : `${DIAS_SEMANA[d]} ${h}h: nenhuma`
                      }
                      className={`h-5 rounded-[4px] ${c ? 'anim-calor' : ''}`}
                      style={
                        {
                          background: c
                            ? `color-mix(in oklab, var(--grafico) ${Math.round(12 + t * 88)}%, transparent)`
                            : 'var(--superficie)',
                          // Esquenta da esquerda para a direita, linha por linha; as mais cheias
                          // (t perto de 1) levam mais tempo para chegar ao tom forte.
                          '--i': linha * 4 + (h - h0),
                          '--t': t,
                        } as CSSProperties
                      }
                    >
                      <span className="sr-only">
                        {c ? `${c.sessoes} ${c.sessoes === 1 ? 'sessão' : 'sessões'}` : 'nenhuma'}
                      </span>
                      {c && (
                        <span
                          aria-hidden
                          className="block text-center text-[9px] leading-5 font-semibold tabular-nums"
                          style={{ color: t > 0.5 ? 'var(--sobre-primaria)' : 'var(--texto)' }}
                        >
                          {c.sessoes}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-0 text-xs text-texto-suave">
        {maisCheio &&
          `Mais cheio: ${DIAS_SEMANA[maisCheio.dia]} às ${maisCheio.hora}h (${maisCheio.sessoes} sessões).`}
        {maisFaltas &&
          maisFaltas.faltas > 0 &&
          ` Mais faltas: ${DIAS_SEMANA[maisFaltas.dia]} às ${maisFaltas.hora}h (${Math.round((maisFaltas.faltas / maisFaltas.sessoes) * 100)}%).`}
      </p>
    </div>
  );
}

/**
 * Nuvem de palavras: as maiores no centro, tamanho pela raiz da frequência (para as pequenas
 * não sumirem), tons da cor da clínica. Ou o ranking, em barras.
 */
export function NuvemBonita({
  palavras,
}: {
  palavras: readonly { palavra: string; sessoes: number }[];
}) {
  const [modo, setModo] = useState<'nuvem' | 'ranking'>('nuvem');
  const [medir, largura] = useLargura(600);
  const ref = useAnimarAoVer<HTMLDivElement>(medir);
  const celular = largura < 520;
  const nuvem = useMemo(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const fonte = getComputedStyle(document.body).fontFamily;
    const medir = (texto: string, tamanho: number, negrito: number) => {
      if (!ctx) return texto.length * tamanho * 0.56;
      ctx.font = `${negrito} ${tamanho}px ${fonte}`;
      return ctx.measureText(texto).width;
    };
    return montarNuvem(palavras, medir, {
      maximo: celular ? MAX_PALAVRAS_NUVEM_CELULAR : MAX_PALAVRAS_NUVEM,
      ...(celular ? { menor: 12, maior: 34 } : {}),
    });
  }, [palavras, celular]);
  if (palavras.length === 0)
    return <p className="m-0 text-sm text-texto-suave">Sem evoluções escritas neste período.</p>;
  const tons = [
    'var(--grafico)',
    'var(--grafico-forte)',
    'color-mix(in oklab, var(--grafico) 70%, var(--texto-fraco))',
  ];
  const { caixa } = nuvem;
  return (
    <div ref={ref} className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label="Ver como"
        className="flex w-fit gap-0.5 rounded-ui bg-superficie p-[3px]"
      >
        {(['nuvem', 'ranking'] as const).map((m) => (
          // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={modo === m}
            onClick={() => setModo(m)}
            className={`h-7 rounded-[6px] px-3 text-xs ${modo === m ? 'bg-segmento font-semibold shadow-ui' : 'text-texto-suave'}`}
          >
            {m === 'nuvem' ? 'Nuvem' : 'Ranking'}
          </button>
        ))}
      </div>
      {modo === 'nuvem' ? (
        // A mais citada no centro e as outras em espiral, no sentido horário (app/nuvem.ts).
        <div
          className="flex h-80 items-center justify-center rounded-2xl p-3"
          style={{
            background:
              'radial-gradient(ellipse at center, color-mix(in oklab, var(--grafico) 7%, transparent) 0%, transparent 70%)',
          }}
        >
          <svg
            viewBox={`${caixa.x} ${caixa.y} ${caixa.largura} ${caixa.altura}`}
            className="block h-full max-h-full w-full"
            role="img"
            aria-label={`Nuvem com as ${nuvem.palavras.length} palavras mais citadas, a maior no centro`}
          >
            {nuvem.palavras.map((p, i) => (
              <text
                key={p.palavra}
                x={p.x}
                y={p.y}
                fontSize={p.tamanho}
                fontWeight={pesoDaFonte(p.peso)}
                textAnchor="middle"
                dominantBaseline="central"
                fill={p.peso > 0.7 ? 'var(--grafico-forte)' : tons[i % 3]}
                opacity={0.6 + p.peso * 0.4}
                // Do centro para fora: a mais citada aparece primeiro.
                className="anim-palavra"
                style={{ '--i': i } as CSSProperties}
              >
                <title>{`${p.palavra}: em ${p.sessoes} ${p.sessoes === 1 ? 'sessão' : 'sessões'}`}</title>
                {p.palavra}
              </text>
            ))}
          </svg>
        </div>
      ) : (
        // A mesma altura da nuvem: trocar para o ranking não estica o cartão (nem os vizinhos).
        <div className="h-80 overflow-y-auto pr-1">
          <BarrasDeitadas
            rotulo="Palavras mais frequentes"
            itens={palavras
              .slice(0, MAX_PALAVRAS_NUVEM)
              .map((p) => ({ nome: p.palavra, valor: p.sessoes }))}
            formatar={(v) => String(v)}
          />
        </div>
      )}
    </div>
  );
}
