// O dia de trabalho: as sessões de hoje, com a presença marcada num toque, e o que ficou para trás
// sem marcar (sessão sem presença não entra nas contas de "a receber").
import { dataBr, hojeLocal, type Presenca } from '@psieasy/core';
import { Cabecalho } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useSessao } from '../app/sessao';
import { pedir } from '../banco/cliente';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import { NOME_PRESENCA } from './comum';

const DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
/** Quantas sessões antigas sem presença aparecem (as mais recentes primeiro). */
const MAX_PENDENTES = 30;

type Linha = SessaoResumo & { paciente: PacienteLista };

export function TelaHoje() {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const todas: Linha[] = pacientes.flatMap((p) => p.sessoes.map((s) => ({ ...s, paciente: p })));
  const deHoje = todas
    .filter((s) => s.data === hoje)
    .sort((a, b) => (a.hora_inicio ?? '').localeCompare(b.hora_inicio ?? ''));
  const pendentes = todas
    .filter((s) => s.presenca === null && s.data !== null && s.data < hoje)
    .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''));
  const [ano, mes, dia] = hoje.split('-').map(Number) as [number, number, number];
  const titulo = DIA.format(new Date(ano, mes - 1, dia));

  return (
    <>
      <Cabecalho titulo="Hoje">
        <p className="m-0 text-sm text-texto-suave first-letter:uppercase">{titulo}</p>
      </Cabecalho>
      {deHoje.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">
          Nenhuma sessão hoje. Para registrar uma, abra o paciente em Pacientes.
        </p>
      ) : (
        <ol className="m-0 list-none p-0" aria-label="Sessões de hoje">
          {deHoje.map((s) => (
            <LinhaSessao key={s.id} sessao={s} mostrarData={false} />
          ))}
        </ol>
      )}
      {pendentes.length > 0 && (
        <section aria-label="Presença a marcar" className="border-t border-borda">
          <h2 className="m-0 px-4 pt-4 pb-1 text-sm font-semibold">
            Presença a marcar ({pendentes.length})
          </h2>
          <p className="m-0 px-4 pb-2 text-xs text-texto-suave">
            Enquanto não marcar, a sessão não conta como recebida nem como a receber.
          </p>
          <ol className="m-0 list-none p-0">
            {pendentes.slice(0, MAX_PENDENTES).map((s) => (
              <LinhaSessao key={s.id} sessao={s} mostrarData />
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

function LinhaSessao({ sessao: s, mostrarData }: { sessao: Linha; mostrarData: boolean }) {
  const { recarregar } = useSessao();
  const [gravando, setGravando] = useState(false);

  async function marcar(presenca: Presenca) {
    setGravando(true);
    try {
      await pedir('marcarPresenca', { ids: [s.id], presenca });
      await recarregar();
    } finally {
      setGravando(false);
    }
  }

  return (
    <li className="flex items-center gap-3 border-b border-borda-suave px-4 py-2.5">
      <Link
        to="/pacientes/$id/sessoes/$sessao"
        params={{ id: s.paciente.id, sessao: s.id }}
        className="flex min-w-0 flex-1 items-center gap-3 text-texto no-underline"
      >
        <span className="w-12 shrink-0 text-base font-bold tabular-nums">
          {s.hora_inicio ?? '–'}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-semibold">{s.paciente.nome}</span>
          <span className="text-xs text-texto-suave tabular-nums">
            {mostrarData && s.data ? `${dataBr(s.data)} · ` : ''}
            {s.presenca ? NOME_PRESENCA[s.presenca] : 'Presença a marcar'}
          </span>
        </span>
      </Link>
      {s.presenca === null && (
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            disabled={gravando}
            onClick={() => void marcar('presente')}
            aria-label={`${s.paciente.nome}: presente`}
            className="h-9 rounded-ui bg-sucesso-fundo px-3 text-sm font-semibold text-sucesso disabled:opacity-50"
          >
            Veio
          </button>
          <button
            type="button"
            disabled={gravando}
            onClick={() => void marcar('falta')}
            aria-label={`${s.paciente.nome}: faltou`}
            className="h-9 rounded-ui bg-superficie px-3 text-sm font-medium text-texto-suave disabled:opacity-50"
          >
            Faltou
          </button>
        </div>
      )}
    </li>
  );
}
