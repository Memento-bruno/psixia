// Botões da IA do Chrome (ADR 0017): no registro da sessão (organizar, corrigir) e na ficha
// (resumir as últimas sessões, revisar o plano). A resposta aparece como sugestão, com aviso de
// conferir; no registro só entra se a psicóloga tocar em "Usar este texto".
import { Botao } from '@psieasy/ui';
import { Check, Copy, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import { pedirIA, type TarefaIA, useSituacaoIA } from '../app/ia';

type Estado =
  | { tipo: 'parado' }
  | { tipo: 'pensando'; tarefa: TarefaIA; baixado: number | null }
  | { tipo: 'pronto'; tarefa: TarefaIA; texto: string }
  | { tipo: 'erro'; texto: string };

function useTarefaIA() {
  const [situacao, setSituacao] = useSituacaoIA();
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
      setEstado({ tipo: 'erro', texto: `A IA do Chrome não conseguiu: ${(e as Error).message}` });
    }
  }
  return { situacao, estado, rodar, limpar: () => setEstado({ tipo: 'parado' }) };
}

const PENSANDO: Record<TarefaIA, string> = {
  organizar: 'Organizando o registro…',
  corrigir: 'Corrigindo o português…',
  resumir: 'Resumindo as últimas sessões…',
  plano: 'Revendo o plano com os registros…',
};

function Andamento({ estado }: { estado: Extract<Estado, { tipo: 'pensando' }> }) {
  return (
    <p className="m-0 flex items-center gap-2 text-xs text-texto-suave" role="status">
      <Sparkles size={14} aria-hidden className="animate-pulse text-primaria" />
      {estado.baixado !== null && estado.baixado < 1
        ? `Baixando a IA do Chrome (${Math.round(estado.baixado * 100)}%). Só na primeira vez; pode levar alguns minutos.`
        : PENSANDO[estado.tarefa]}
    </p>
  );
}

/** Explica, em uma linha que abre, por que não há IA aqui e como ligar no computador. */
function SemIA() {
  return (
    <details className="text-xs text-texto-fraco">
      <summary className="cursor-pointer">IA do Chrome: não disponível neste navegador</summary>
      <p className="m-0 mt-1 leading-relaxed">
        A IA do Psixia roda dentro do Google Chrome do computador, sem mandar o texto para a
        internet. Ela não existe no celular. No computador, use o Chrome atualizado; se ainda não
        aparecer, abra <code>chrome://flags</code>, ligue “Prompt API for Gemini Nano” e “Enables
        optimization guide on device” e reinicie o Chrome.
      </p>
    </details>
  );
}

/** No registro da sessão: organizar as anotações e corrigir o português. */
export function IANoRegistro({ texto, aoUsar }: { texto: string; aoUsar: (t: string) => void }) {
  const { situacao, estado, rodar, limpar } = useTarefaIA();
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
      {estado.tipo === 'pensando' && <Andamento estado={estado} />}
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
  const { situacao, estado, rodar, limpar } = useTarefaIA();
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
      {estado.tipo === 'pensando' && <Andamento estado={estado} />}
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
