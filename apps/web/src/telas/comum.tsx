// Peças pequenas repetidas entre as telas de paciente e sessão.
import type { Presenca, SituacaoFinanceira } from '@psixia/core';
import { Botao, Etiqueta, Info } from '@psixia/ui';
import { Link, type LinkProps } from '@tanstack/react-router';
import {
  Accessibility,
  BellRing,
  ChevronLeft,
  HeartPulse,
  type LucideIcon,
  Pill,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { quandoRascunho } from '../app/rascunho';

/** Os alertas do app antigo eram emojis; aqui viram ícones. Os criados pela psicóloga, um sino. */
const ICONE_ALERTA: Record<string, LucideIcon> = {
  '💊': Pill,
  '♿': Accessibility,
  '❤️‍🩹': HeartPulse,
};

export function IconeAlerta({ alerta, tamanho = 13 }: { alerta: string; tamanho?: number }) {
  const Icone = ICONE_ALERTA[alerta] ?? BellRing;
  return <Icone size={tamanho} strokeWidth={2.2} aria-hidden className="shrink-0" />;
}

export const NOME_PRESENCA: Record<Presenca, string> = {
  presente: 'Presente',
  falta: 'Faltou',
  falta_justificada: 'Falta justificada',
};

const SITUACAO: Record<
  SituacaoFinanceira,
  { texto: string; tom: 'sucesso' | 'perigo' | 'neutro' | 'aviso' }
> = {
  recebido: { texto: 'Paga', tom: 'sucesso' },
  a_receber: { texto: 'A receber', tom: 'perigo' },
  nao_cobrada: { texto: 'Não cobrada', tom: 'neutro' },
  a_marcar: { texto: 'A marcar', tom: 'aviso' },
  pacote: { texto: 'No pacote', tom: 'neutro' },
};

export function EtiquetaSituacao({ situacao }: { situacao: SituacaoFinanceira }) {
  const s = SITUACAO[situacao];
  return <Etiqueta tom={s.tom}>{s.texto}</Etiqueta>;
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** `2026-10-21` → `qua 21/10/2026`. */
export function dataComDia(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  if (!a || !m || !d) return iso;
  const dia = DIAS[new Date(a, m - 1, d).getDay()];
  return `${dia} ${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** Cabeçalho das telas internas: voltar, título e ações. */
export function CabecalhoInterno({
  voltar,
  titulo,
  subtitulo,
  info,
  acao,
  children,
}: {
  voltar: { rotulo: string; link: LinkProps };
  titulo: string;
  subtitulo?: ReactNode;
  /** Explicação da tela, no ⓘ ao lado do título (pedido do Bruno, 31/10). */
  info?: ReactNode;
  acao?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 px-4 pt-2 pb-1 lg:px-6">
      <Link
        {...voltar.link}
        className="-ml-1.5 inline-flex h-8 w-fit items-center gap-0.5 rounded-full pr-3 pl-1 text-sm text-texto-suave no-underline transition-[color,background-color,transform] duration-200 ease-curva hover:bg-superficie hover:text-texto active:scale-[.96] max-md:h-11"
      >
        <ChevronLeft size={18} aria-hidden />
        {voltar.rotulo}
      </Link>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <h1 className="titulo-tela titulo-interno m-0">{titulo}</h1>
            {info && <Info rotulo={`Sobre: ${titulo}`}>{info}</Info>}
          </div>
          {subtitulo && <p className="m-0 text-xs text-texto-suave tabular-nums">{subtitulo}</p>}
        </div>
        {acao && <div className="flex shrink-0 gap-2">{acao}</div>}
      </div>
      {children}
    </header>
  );
}

/**
 * Padrão de layout de todas as telas (pedido do Bruno, 20/11: "todos os layouts no mesmo padrão,
 * aproveitando o máximo da tela"). Margem de 16 px no celular e 24 px no computador, alinhada com
 * o título do cabeçalho; a largura máxima (1480 px, centralizada) fica no Shell; cada assunto num cartão
 * branco (SECAO). Com `colunas`, os cartões ficam lado a lado a partir de 1280 px.
 */
export function CorpoTela({
  children,
  colunas = false,
  className = '',
}: {
  children: ReactNode;
  colunas?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`${
        colunas ? 'grid grid-cols-1 items-start gap-4 xl:grid-cols-2' : 'flex flex-col gap-4'
      } px-4 pt-4 pb-8 lg:px-6 ${className}`}
    >
      {children}
    </div>
  );
}

/** O cartão de cada assunto da tela (o mesmo de Banco de dados, Prontuário e LGPD, Ficha). */
export const SECAO =
  'flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 shadow-ui md:p-5';

/** Lista de itens (modelos, formulários, contatos) dentro de um cartão, com divisórias. */
export const LISTA_CARTAO =
  'm-0 list-none overflow-hidden rounded-2xl border border-borda bg-superficie-elevada p-0 [&>li:last-child>*]:border-b-0 [&>li:last-child]:border-b-0';

/** Tela ou lista sem nada ainda: o mesmo quadro tracejado em todas. */
export function Vazio({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 rounded-2xl border border-dashed border-borda px-4 py-8 text-center text-sm text-texto-suave">
      {children}
    </p>
  );
}

export function Carregando() {
  return <p className="px-4 py-8 text-center text-sm text-texto-suave">Carregando…</p>;
}

export function NaoEncontrado() {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <p className="m-0 text-sm text-texto-suave">
        Paciente não encontrado. Pode estar na lixeira.
      </p>
      <Link to="/pacientes" className="text-sm text-primaria">
        Voltar para Pacientes
      </Link>
    </div>
  );
}

/** "Rascunho recuperado", com o botão de descartar. */
export function AvisoRascunho({
  rascunho,
}: {
  rascunho: { recuperado: string | undefined; descartar: () => Promise<void> };
}) {
  if (!rascunho.recuperado) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso"
    >
      <span className="flex-1">
        Rascunho recuperado ({quandoRascunho(rascunho.recuperado)}). Confira e salve.
      </span>
      <Botao onClick={() => void rascunho.descartar()}>Descartar rascunho</Botao>
    </div>
  );
}

/** Aviso fixo dos impostos: recurso novo, ainda em teste, e o retorno de quem usa é o que o melhora. */
export function AvisoImpostosEmTeste() {
  return (
    <aside
      aria-label="Recurso em teste"
      className="flex flex-col gap-1 rounded-lg border border-amber-500/60 bg-amber-500/10 p-3 text-sm"
    >
      <p className="m-0 font-semibold">Impostos: recurso em teste</p>
      <p className="m-0">
        Os cálculos ainda estão sendo validados e são só uma estimativa. Ajude a deixá-los certos:
        quando fechar o imposto de verdade, compare com o valor que o Psixia calculou e conte para
        nós, informando os dois valores.{' '}
        <a
          href={`/suporte?o=app&v=${encodeURIComponent(__VERSAO_APP__)}`}
          target="_blank"
          rel="noopener"
          className="font-semibold underline"
        >
          Enviar o valor real do imposto
        </a>
      </p>
    </aside>
  );
}
