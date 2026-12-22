// Cartão "Antes da sessão" (06/11): na ficha, na sessão agendada e na Agenda. Pendências e
// combinados saem sem IA; o resumo das últimas evoluções e das metas é feito pela IA do aparelho só
// quando a psicóloga toca, e fica guardado neste aparelho até ela gerar de novo. Regras:
// app/antesDaSessao.ts.
import { dataBr, hojeLocal } from '@psixia/core';
import { Info } from '@psixia/ui';
import { AlertCircle, ClipboardCheck, RefreshCw, Sparkles, Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  baseDoResumo,
  combinadosDoUltimo,
  entradaAntes,
  INSTRUCAO_ANTES,
  pendencias,
  type ResumoGuardado,
  rascunhoAntes,
} from '../app/antesDaSessao';
import { pedir } from '../banco/cliente';
import type { Meta } from '../banco/clinico';
import type { FichaPaciente } from '../banco/pacientes';
import { fmtNota } from './Acompanhamento';
import { AndamentoLivre, SEM_IA, useIALivre } from './IA';

const hora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

/** O cartão. Sem `ficha`, carrega o paciente (na Agenda). */
export function AntesDaSessao({
  pacienteId,
  ficha: daTela,
  className = '',
  titulo = 'Antes da sessão',
  empilhado = false,
}: {
  pacienteId: string;
  ficha?: FichaPaciente;
  className?: string;
  titulo?: string;
  /** Na ficha, o cartão é estreito: as três partes ficam uma embaixo da outra. */
  empilhado?: boolean;
}) {
  const [carregada, setCarregada] = useState<FichaPaciente | null>();
  const [metas, setMetas] = useState<Meta[]>();
  const [guardado, setGuardado] = useState<ResumoGuardado | null>();
  const ia = useIALivre();
  const ficha = daTela ?? carregada;
  const quantas = daTela?.sessoes.length;

  useEffect(() => {
    let vivo = true;
    if (!daTela) pedir('obterPaciente', { id: pacienteId }).then((f) => vivo && setCarregada(f));
    pedir('lerRascunho', { nome: rascunhoAntes(pacienteId) })
      .then((r) => vivo && setGuardado((r?.dados as ResumoGuardado | undefined) ?? null))
      .catch(() => vivo && setGuardado(null));
    return () => {
      vivo = false;
    };
  }, [pacienteId, daTela]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando entra sessão nova.
  useEffect(() => {
    let vivo = true;
    pedir('listarMetas', { pacienteId })
      .then((m) => vivo && setMetas(m))
      .catch(() => vivo && setMetas([]));
    return () => {
      vivo = false;
    };
  }, [pacienteId, quantas]);

  if (!ficha || !metas || guardado === undefined) return null;
  const hoje = hojeLocal();
  const pend = pendencias(ficha.sessoes, metas, hoje);
  const combinados = combinadosDoUltimo(ficha.sessoes);
  const ativas = metas.filter((m) => m.status === 'ativa');
  const entrada = entradaAntes(ficha.sessoes, metas, ficha.planoTerapeutico);
  const base = baseDoResumo(ficha.sessoes, metas);
  const antigo = guardado && guardado.base !== base;

  async function resumir() {
    const texto = await ia.rodar(INSTRUCAO_ANTES, entrada, 'Lendo as últimas sessões e as metas…');
    if (texto === null) return;
    const novo: ResumoGuardado = { texto, base, feitoEm: new Date().toISOString() };
    setGuardado(novo);
    await pedir('salvarRascunho', { nome: rascunhoAntes(pacienteId), dados: novo });
  }

  return (
    <section
      aria-label={titulo}
      className={`flex min-w-0 flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 md:p-5 ${className}`}
    >
      <header className="flex min-h-7 items-center gap-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-aviso" />
        <h2 className="m-0 flex min-w-0 flex-1 items-center gap-1.5 text-[15px] font-bold">
          {titulo}
          <Info rotulo={`Sobre: ${titulo}`}>
            O que relembrar antes de atender: pendências, o que ficou combinado e as metas. O resumo
            é feito pela IA deste aparelho só quando você toca, e fica guardado aqui até você gerar
            de novo. Nada sai do aparelho.
          </Info>
        </h2>
      </header>
      <div className={`grid gap-3 ${empilhado ? '' : 'md:grid-cols-3'}`}>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-texto-suave">
            <AlertCircle size={13} aria-hidden />
            Pendências
          </h3>
          {pend.length ? (
            <ul className="m-0 flex flex-col gap-1 pl-4 text-sm leading-snug">
              {pend.map((p) => (
                <li key={p.texto} className={p.tom === 'aviso' ? 'text-aviso' : ''}>
                  {p.texto}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-sm text-texto-suave">Nada pendente.</p>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-texto-suave">
            <ClipboardCheck size={13} aria-hidden />
            Combinado na última sessão
          </h3>
          <p className="m-0 line-clamp-5 text-sm leading-snug whitespace-pre-wrap">
            {combinados ?? (
              <span className="text-texto-suave">Nada registrado como combinado.</span>
            )}
          </p>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-texto-suave">
            <Target size={13} aria-hidden />
            Metas em andamento
          </h3>
          {ativas.length ? (
            <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm">
              {ativas.slice(0, 4).map((m) => (
                <li key={m.id} className="flex gap-2">
                  <span className="min-w-0 flex-1 truncate" title={m.texto}>
                    {m.texto}
                  </span>
                  {m.progresso.length > 0 && (
                    <span className="text-xs text-texto-suave tabular-nums">
                      {fmtNota(m.progresso.at(-1)?.nota ?? 0)}/10
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="m-0 text-sm text-texto-suave">Sem metas no plano.</p>
          )}
        </div>
      </div>
      {guardado && (
        <div className="flex flex-col gap-2 rounded-xl border border-primaria/30 bg-info-fundo/60 p-3">
          <h3 className="m-0 flex items-center gap-1.5 text-xs font-semibold text-primaria">
            <Sparkles size={13} aria-hidden />
            Resumo da IA · {hora(guardado.feitoEm)}
          </h3>
          <p className="m-0 text-sm leading-relaxed whitespace-pre-wrap">{guardado.texto}</p>
          {antigo && (
            <p className="m-0 text-xs text-aviso">Há registros ou notas novos desde este resumo.</p>
          )}
        </div>
      )}
      {ia.situacao === 'indisponivel' ? (
        <p className="m-0 flex items-center gap-1.5 text-xs text-texto-suave">
          Resumo com IA: não disponível neste aparelho.
          <Info rotulo="Por que não há IA">{SEM_IA}</Info>
        </p>
      ) : (
        ia.situacao !== undefined &&
        entrada && (
          <button
            type="button"
            disabled={!!ia.pensando}
            onClick={() => void resumir()}
            className="flex w-fit items-center gap-1.5 text-sm font-semibold text-primaria disabled:opacity-50"
          >
            {guardado ? <RefreshCw size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />}
            {guardado ? 'Gerar o resumo de novo' : 'Resumir com IA'}
          </button>
        )
      )}
      <AndamentoLivre pensando={ia.pensando} />
      {ia.erro && (
        <p className="m-0 text-xs text-perigo" role="alert">
          {ia.erro}
        </p>
      )}
      {!entrada && (
        <p className="m-0 text-xs text-texto-fraco">
          {ficha.sessoes.some((s) => s.data && s.data < hoje)
            ? 'Sem registros escritos nem metas para resumir ainda.'
            : `Primeira sessão${ficha.sessoes[0]?.data ? ` em ${dataBr(ficha.sessoes[0].data)}` : ''}: ainda não há o que resumir.`}
        </p>
      )}
    </section>
  );
}
