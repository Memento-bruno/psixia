// Botões da IA do aparelho (ADR 0017 e 0021): no registro da sessão (organizar, corrigir) e na ficha
// (resumir as últimas sessões, revisar o plano). A resposta aparece como sugestão, com aviso de
// conferir; no registro só entra se a psicóloga tocar em "Usar este texto".
import { Botao } from '@psieasy/ui';
import { Check, Copy, RefreshCw, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { type MotorIA, pedirIA, type TarefaIA, textoDosRegistros, useSituacaoIA } from '../app/ia';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'pensando'; tarefa: TarefaIA; baixado: number | null }
  | { tipo: 'pronto'; tarefa: TarefaIA; texto: string }
  | { tipo: 'erro'; texto: string };

function useTarefaIA() {
  const [situacao, setSituacao, motor] = useSituacaoIA();
  const [estado, setEstado] = useState<Estado>({ tipo: 'parado' });
  async function rodar(tarefa: TarefaIA, entrada: string) {
    setEstado({ tipo: 'pensando', tarefa, baixado: situacao === 'pronta' ? null : 0 });
    try {
      const texto = await pedirIA(tarefa, entrada, (f) =>
        setEstado({ tipo: 'pensando', tarefa, baixado: f }),
      );
      setSituacao('pronta');
      setEstado(
        texto
          ? { tipo: 'pronto', tarefa, texto }
          : { tipo: 'erro', texto: 'A IA não devolveu nada. Tente de novo.' },
      );
    } catch (e) {
      setEstado({ tipo: 'erro', texto: `A IA não conseguiu: ${(e as Error).message}` });
    }
  }
  return { situacao, motor, estado, rodar, limpar: () => setEstado({ tipo: 'parado' }) };
}

const PENSANDO: Record<TarefaIA, string> = {
  organizar: 'Organizando o registro…',
  corrigir: 'Corrigindo o português…',
  resumir: 'Resumindo as últimas sessões…',
  plano: 'Revendo o plano com os registros…',
};

const nomeDaIA = (motor: MotorIA | null | undefined) =>
  motor?.tipo === 'local' ? `a IA ${motor.modelo.nome}` : 'a IA do navegador';

function Andamento({
  estado,
  motor,
}: {
  estado: Extract<Estado, { tipo: 'pensando' }>;
  motor: MotorIA | null | undefined;
}) {
  return (
    <p className="m-0 flex items-center gap-2 text-xs text-texto-suave" role="status">
      <Sparkles size={14} aria-hidden className="animate-pulse text-primaria" />
      {estado.baixado !== null && estado.baixado < 1
        ? `Baixando ${nomeDaIA(motor)} (${Math.round(estado.baixado * 100)}%). Só na primeira vez; pode levar alguns minutos.`
        : PENSANDO[estado.tarefa]}
    </p>
  );
}

/** Antes do primeiro uso da IA que o Psixia baixa: quanto vai baixar, para escolher o Wi-Fi. */
function AvisoDeDownload({ motor }: { motor: MotorIA | null | undefined }) {
  if (motor?.tipo !== 'local') return null;
  return (
    <p className="m-0 text-xs text-texto-fraco">
      No primeiro uso, o Psixia baixa a IA {motor.modelo.nome}, de uns {motor.modelo.tamanho}, para
      este aparelho, de preferência pelo Wi-Fi. Ela fica guardada e roda aqui: o texto não vai para
      a internet.
    </p>
  );
}

/** Explica, em uma linha que abre, por que não há IA aqui e onde ela funciona. */
function SemIA() {
  return (
    <details className="text-xs text-texto-fraco">
      <summary className="cursor-pointer">IA: não disponível neste navegador</summary>
      <p className="m-0 mt-1 leading-relaxed">
        A IA do Psixia roda no próprio aparelho, sem mandar o texto para a internet, e precisa de um
        navegador que use a placa de vídeo (WebGPU): Chrome, Edge, Safari 26 (Mac, iPhone e iPad) ou
        Firefox atualizado no Windows ou no Mac. Atualize o navegador ou abra o Psixia em um deles.
      </p>
    </details>
  );
}

/** No registro da sessão: organizar as anotações e corrigir o português. */
export function IANoRegistro({ texto, aoUsar }: { texto: string; aoUsar: (t: string) => void }) {
  const { situacao, motor, estado, rodar, limpar } = useTarefaIA();
  const [antes, setAntes] = useState<string>();
  if (situacao === undefined) return null;
  if (situacao === 'indisponivel') return <SemIA />;
  const vazio = !texto.trim();
  const ocupado = estado.tipo === 'pensando';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Botao
          type="button"
          disabled={vazio || ocupado}
          onClick={() => void rodar('organizar', texto)}
          title="Reescreve suas anotações como um registro claro, sem inventar nada"
        >
          <Sparkles size={16} aria-hidden />
          Organizar com IA
        </Botao>
        <Botao
          type="button"
          disabled={vazio || ocupado}
          onClick={() => void rodar('corrigir', texto)}
        >
          <Check size={16} aria-hidden />
          Corrigir português
        </Botao>
        {antes !== undefined && (
          <Botao
            type="button"
            variante="fantasma"
            onClick={() => {
              aoUsar(antes);
              setAntes(undefined);
            }}
          >
            Desfazer
          </Botao>
        )}
        {vazio && (
          <span className="text-xs text-texto-fraco">Escreva suas anotações e a IA organiza.</span>
        )}
      </div>
      {situacao === 'baixar' && estado.tipo === 'parado' && <AvisoDeDownload motor={motor} />}
      {estado.tipo === 'pensando' && <Andamento estado={estado} motor={motor} />}
      {estado.tipo === 'erro' && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {estado.texto}
        </p>
      )}
      {estado.tipo === 'pronto' && (
        <section
          aria-label="Sugestão da IA"
          className="flex flex-col gap-2 rounded-2xl border border-primaria/30 bg-info-fundo p-3"
        >
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria">
            <Sparkles size={14} aria-hidden />
            Sugestão da IA: confira antes de usar
          </h3>
          <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{estado.texto}</p>
          <div className="flex flex-wrap gap-2">
            <Botao
              type="button"
              variante="primaria"
              onClick={() => {
                setAntes(texto);
                aoUsar(estado.texto);
                limpar();
              }}
            >
              <Check size={16} aria-hidden />
              Usar este texto
            </Botao>
            <Botao type="button" variante="fantasma" onClick={limpar}>
              <X size={16} aria-hidden />
              Descartar
            </Botao>
          </div>
        </section>
      )}
    </div>
  );
}

/** Na ficha: um botão que pede à IA um resumo (que não fica salvo) do que já está escrito. */
export function IANaFicha({
  tarefa,
  rotulo,
  entrada,
}: {
  tarefa: Extract<TarefaIA, 'resumir' | 'plano'>;
  rotulo: string;
  entrada: string;
}) {
  const { situacao, motor, estado, rodar, limpar } = useTarefaIA();
  const [copiado, setCopiado] = useState(false);
  if (situacao === undefined || situacao === 'indisponivel' || !entrada.trim()) return null;
  return (
    <div className="flex flex-col gap-2">
      {estado.tipo !== 'pronto' && (
        <button
          type="button"
          disabled={estado.tipo === 'pensando'}
          onClick={() => void rodar(tarefa, entrada)}
          className="flex w-fit items-center gap-1.5 text-xs font-medium text-primaria disabled:opacity-50"
        >
          <Sparkles size={14} aria-hidden />
          {rotulo}
        </button>
      )}
      {estado.tipo === 'pensando' && <Andamento estado={estado} motor={motor} />}
      {estado.tipo === 'erro' && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {estado.texto}
        </p>
      )}
      {estado.tipo === 'pronto' && (
        <section
          aria-label={`IA: ${rotulo}`}
          className="flex flex-col gap-2 rounded-xl border border-primaria/30 bg-info-fundo p-3"
        >
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria">
            <Sparkles size={14} aria-hidden />
            Sugestão da IA, não fica salva
          </h3>
          <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{estado.texto}</p>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(estado.texto).then(() => setCopiado(true))
              }
              className="flex items-center gap-1 text-xs font-medium text-primaria"
            >
              <Copy size={13} aria-hidden />
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
            <button
              type="button"
              onClick={() => {
                limpar();
                setCopiado(false);
              }}
              className="flex items-center gap-1 text-xs font-medium text-texto-suave"
            >
              <X size={13} aria-hidden />
              Fechar
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

const QUANTAS = [4, 8, 12] as const;

/**
 * Antes de registrar a nova sessão: um botão discreto que, só quando a psicóloga toca, abre um
 * quadro e pede à IA um resumo das últimas 4, 8 ou 12 sessões escritas (pedido do Bruno,
 * 2026-10-24). O resumo não fica salvo.
 */
export function ResumoIA({
  sessoes,
}: {
  sessoes: readonly { data: string | null; evolucao: string | null }[];
}) {
  const { situacao, motor, estado, rodar, limpar } = useTarefaIA();
  const [quantas, setQuantas] = useState<number>();
  const [copiado, setCopiado] = useState(false);
  const escritas = sessoes.filter((s) => s.evolucao?.trim()).length;
  if (situacao === undefined || situacao === 'indisponivel' || escritas < 2) return null;
  const gerar = (n: number) => {
    setQuantas(n);
    setCopiado(false);
    void rodar('resumir', textoDosRegistros(sessoes, n));
  };
  if (quantas === undefined)
    return (
      <button
        type="button"
        onClick={() => gerar(4)}
        className="flex min-h-9 w-full flex-wrap items-center justify-center gap-x-2 rounded-ui border border-dashed border-primaria/40 bg-info-fundo/60 px-3 py-1.5 text-sm font-semibold text-primaria hover:bg-info-fundo"
      >
        <Sparkles size={15} aria-hidden />
        Resumir as últimas sessões com IA
        <span className="text-xs font-normal text-texto-suave">só gera se você tocar</span>
      </button>
    );
  return (
    <section
      aria-label="Resumo das últimas sessões"
      className="flex flex-col gap-3 rounded-2xl border border-primaria/30 bg-info-fundo/60 p-3"
    >
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="m-0 flex flex-1 items-center gap-1.5 text-sm font-semibold text-primaria">
          <Sparkles size={15} aria-hidden />
          Resumo das últimas sessões
        </h3>
        <div
          role="radiogroup"
          aria-label="Quantas sessões"
          className="flex gap-0.5 rounded-ui bg-superficie p-[3px]"
        >
          {QUANTAS.map((n) => (
            // biome-ignore lint/a11y/useSemanticElements: botões de rádio estilizados como segmento
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={quantas === n}
              disabled={estado.tipo === 'pensando'}
              onClick={() => gerar(n)}
              className={`h-7 rounded-[6px] px-2.5 text-xs ${quantas === n ? 'bg-segmento font-semibold text-texto shadow-ui' : 'text-texto-suave'}`}
            >
              Últimas {n}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Fechar o resumo"
          onClick={() => {
            limpar();
            setQuantas(undefined);
          }}
          className="flex size-7 items-center justify-center rounded-ui text-texto-suave hover:bg-superficie"
        >
          <X size={15} aria-hidden />
        </button>
      </header>
      {estado.tipo === 'pensando' && <Andamento estado={estado} motor={motor} />}
      {estado.tipo === 'erro' && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {estado.texto}
        </p>
      )}
      {estado.tipo === 'pronto' && (
        <>
          <p className="m-0 rounded-xl bg-superficie-elevada p-3 text-sm leading-relaxed whitespace-pre-wrap">
            {estado.texto}
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="flex-1 text-texto-suave">
              Feito pela IA neste aparelho, nada sai dele. Confira antes de usar; não fica salvo.
            </span>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard.writeText(estado.texto).then(() => setCopiado(true))
              }
              className="flex items-center gap-1 font-medium text-primaria"
            >
              <Copy size={13} aria-hidden />
              {copiado ? 'Copiado' : 'Copiar'}
            </button>
            <button
              type="button"
              onClick={() => quantas && gerar(quantas)}
              className="flex items-center gap-1 font-medium text-primaria"
            >
              <RefreshCw size={13} aria-hidden />
              Gerar de novo
            </button>
          </div>
        </>
      )}
    </section>
  );
}
