import { hojeLocal } from '@psieasy/core';
import { Cabecalho } from '@psieasy/ui';
import { useSessao } from '../app/sessao';

const DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

export function TelaHoje() {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const sessoes = pacientes
    .flatMap((p) => p.sessoes.filter((s) => s.data === hoje).map((s) => ({ ...s, paciente: p })))
    .sort((a, b) => (a.hora_inicio ?? '').localeCompare(b.hora_inicio ?? ''));
  const [ano, mes, dia] = hoje.split('-').map(Number) as [number, number, number];
  const titulo = DIA.format(new Date(ano, mes - 1, dia));

  return (
    <>
      <Cabecalho titulo="Hoje">
        <p className="m-0 text-sm text-texto-suave first-letter:uppercase">{titulo}</p>
      </Cabecalho>
      {sessoes.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-texto-suave">Nenhuma sessão hoje.</p>
      ) : (
        <ol className="m-0 list-none p-0" aria-label="Sessões de hoje">
          {sessoes.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-4 border-b border-borda-suave px-4 py-3"
            >
              <span className="w-12 text-lg font-bold tabular-nums">{s.hora_inicio}</span>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[15px] font-semibold">{s.paciente.nome}</span>
                <span className="text-xs text-texto-suave">
                  {s.paciente.codigo}
                  {s.presenca === null ? ' · presença a marcar' : ''}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
