// Peças do painel e do financeiro (redesign, 2026-10-23): os números do alto, as caixas dos
// gráficos e a exportação de cada um em planilha.

import { formatarReais } from '@psixia/core';
import { estiloBotao, Info } from '@psixia/ui';
import { Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { montarCsv } from '../banco/exportar';
import { entregar } from '../documentos/emitir';
import type { PontoMensal } from './GraficosPainel';

export const reaisCurtos = (c: number) =>
  Math.abs(c) >= 100_000
    ? `${(c / 100_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`
    : String(Math.round(c / 100));
export const reais = (c: number) => formatarReais(Math.round(c));
export const porcento = (v: number | null) =>
  v === null ? '–' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;
export const decimal = (v: number | null, casas = 1) =>
  v === null ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: casas });

/** Números para planilha: reais e taxas como o Excel brasileiro lê (vírgula decimal). */
export const celulaReais = (c: number | null | undefined) =>
  c === null || c === undefined
    ? ''
    : (Math.round(c) / 100).toLocaleString('pt-BR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
export const celulaTaxa = (v: number | null | undefined) =>
  v === null || v === undefined ? '' : `${(Math.round(v * 1000) / 10).toLocaleString('pt-BR')}%`;

/** Baixa (computador) ou compartilha (celular) a tabela do que um gráfico mostra. */
export function baixarTabela(nome: string, cabecalho: string[], linhas: unknown[][]) {
  void entregar(
    new File([montarCsv(cabecalho, linhas)], `psixia-${nome}.csv`, { type: 'text/csv' }),
  );
}

/** A tabela de um gráfico mês a mês: realizado, pago, comparado e os três cenários. */
export function baixarMensal(
  nome: string,
  titulo: string,
  pontos: readonly PontoMensal[],
  celula: (v: number | null | undefined) => string,
) {
  const temPago = pontos.some((p) => p.pago !== undefined);
  const temComparado = pontos.some((p) => p.comparado !== undefined && p.comparado !== null);
  const temPrevisao = pontos.some((p) => p.previsao);
  baixarTabela(
    nome,
    [
      'Mês',
      titulo,
      ...(temPago ? ['Pago'] : []),
      ...(temComparado ? ['Período comparado'] : []),
      ...(temPrevisao ? ['Previsão: pior', 'Previsão: média', 'Previsão: melhor'] : []),
    ],
    pontos.map((p) => [
      p.longo,
      celula(p.valor),
      ...(temPago ? [celula(p.pago)] : []),
      ...(temComparado ? [celula(p.comparado)] : []),
      ...(temPrevisao
        ? [celula(p.previsao?.pior), celula(p.previsao?.medio), celula(p.previsao?.melhor)]
        : []),
    ]),
  );
}

export type Delta = { texto: string; bom: boolean | null; contra: string };

/**
 * Um valor em destaque no desenho novo (21/12): o número grande e leve, com o "R$" e os centavos
 * (ou as casas da porcentagem) menores e apagados. O que não é dinheiro nem taxa sai como veio.
 */
export function ValorLeve({ valor }: { valor: string | number }) {
  const texto = String(valor);
  const m = /^(-?)(R\$)?\s*([\d.]+)(,\d+)?(\s?%| p\.p\.)?$/.exec(texto);
  if (!m || (!m[2] && !m[4])) return <>{texto}</>;
  return (
    <>
      {m[1]}
      {/* O espaço fica no texto ("R$ 450,00"): quem lê a tela e os testes acham o valor inteiro. */}
      {m[2] && <small className="align-[0.5em] text-[0.42em] font-medium opacity-60">R$ </small>}
      {m[3]}
      {(m[4] || m[5]) && (
        <small className="text-[0.5em] font-normal opacity-50">
          {m[4]}
          {m[5]}
        </small>
      )}
    </>
  );
}

export function Numero({
  rotulo,
  valor,
  detalhe,
  delta,
  tom,
  baixar,
}: {
  rotulo: string;
  valor: string | number;
  detalhe?: string | undefined;
  delta?: Delta | null | undefined;
  tom?: 'perigo' | undefined;
  /** Baixa a planilha com as linhas que o card conta (como os cards do app antigo). */
  baixar?: (() => void) | undefined;
}) {
  return (
    <div className="relative flex h-full min-w-0 flex-col gap-1.5 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3.5 shadow-ui">
      {baixar && (
        <button
          type="button"
          onClick={baixar}
          aria-label={`Exportar: ${rotulo}`}
          title="Baixar a planilha destas linhas"
          className={`${estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })} absolute top-1.5 right-1.5`}
        >
          <Download size={14} aria-hidden />
        </button>
      )}
      <span
        className={`rotulo-miudo line-clamp-2 text-texto-suave ${baixar ? 'pr-7' : ''}`}
        title={rotulo}
      >
        {rotulo}
      </span>
      <span
        className={`numero-leve truncate text-[clamp(22px,2.1vw,30px)] leading-[1.1] tabular-nums ${tom === 'perigo' ? 'text-perigo' : ''}`}
        title={String(valor)}
      >
        <ValorLeve valor={valor} />
      </span>
      {delta && (
        <span
          className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs"
          title={`vs. ${delta.contra}`}
        >
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums ${
              delta.bom === null
                ? 'bg-superficie text-texto-suave'
                : delta.bom
                  ? 'bg-sucesso-fundo text-sucesso'
                  : 'bg-perigo-fundo text-perigo'
            }`}
          >
            {delta.texto}
          </span>
          <span className="min-w-0 truncate text-texto-fraco">vs. {delta.contra}</span>
        </span>
      )}
      {detalhe && !delta && <span className="truncate text-xs text-texto-fraco">{detalhe}</span>}
    </div>
  );
}

/** Caixa dos gráficos e listas. */
export function Cartao({
  titulo,
  sub,
  destaque,
  baixar,
  children,
}: {
  titulo: string;
  /** Explicação do cartão: fica no ⓘ ao lado do título. */
  sub?: ReactNode;
  destaque?: ReactNode;
  /** Baixa a tabela com o que o cartão mostra. */
  baixar?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={titulo}
      className="flex h-full min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui"
    >
      <header className="flex flex-wrap items-start gap-x-3 gap-y-1">
        {/* A explicação do cartão fica no ⓘ ao lado do título (pedido do Bruno, 31/10). */}
        <div className="flex min-w-[9rem] flex-1 items-center gap-1.5">
          <h2 className="m-0 text-[15px] font-semibold">{titulo}</h2>
          {sub && <Info rotulo={`Sobre: ${titulo}`}>{sub}</Info>}
        </div>
        {/* No celular o destaque desce para a linha de baixo, à esquerda, com o valor e a legenda
            lado a lado (pedido do Bruno, 31/10: centralizado e quebrado ficava feio). */}
        {destaque && (
          <div className="order-last flex basis-full flex-wrap items-baseline gap-x-2 sm:order-none sm:block sm:basis-auto sm:shrink-0 sm:text-right">
            {destaque}
          </div>
        )}
        {baixar && (
          <button
            type="button"
            onClick={baixar}
            aria-label={`Exportar: ${titulo}`}
            title="Baixar a tabela deste gráfico"
            className={`${estiloBotao({ variante: 'fantasma', tamanho: 'pequeno', icone: true })} -mt-1 -mr-1`}
          >
            <Download size={14} aria-hidden />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export const Destaque = ({ valor, rotulo }: { valor: string; rotulo: string }) => (
  <>
    <div className="numero-leve text-[26px] leading-[1.1] tabular-nums">
      <ValorLeve valor={valor} />
    </div>
    <div className="text-xs text-texto-suave">{rotulo}</div>
  </>
);

export function textoDelta(v: number, tipo: 'quantidade' | 'taxa'): string {
  const seta = v > 0 ? '▲' : v < 0 ? '▼' : '=';
  if (tipo === 'taxa') {
    const pp = Math.round(Math.abs(v) * 1000) / 10;
    return `${seta} ${pp.toLocaleString('pt-BR')} p.p.`;
  }
  const pc = Math.abs(v) * 100;
  return `${seta} ${pc.toLocaleString('pt-BR', { maximumFractionDigits: pc < 10 ? 1 : 0 })}%`;
}
