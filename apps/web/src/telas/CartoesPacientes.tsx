// Pacientes em cartões (redesign, 2026-10-23): no computador, cada paciente é um cartão clicável
// com o resumo dele (idade, desde quando vem, sessões, presença, última sessão) e os sinais que
// pedem atenção (devendo, aniversário, risco de abandono, alertas da ficha).
import { formatarReais, hojeLocal, idade } from '@psieasy/core';
import { Etiqueta } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { memo, useMemo } from 'react';
import { riscoDeAbandono } from '../app/analises';
import { MESES } from '../app/painel';
import { useSessao } from '../app/sessao';
import type { StatusPaciente } from '../banco/consultas';
import { IconeAlerta } from './comum';
import type { LinhaPaciente } from './Pacientes';

const STATUS: Record<StatusPaciente, { texto: string; tom: 'sucesso' | 'neutro' | 'info' }> = {
  ativo: { texto: 'Ativo', tom: 'sucesso' },
  inativo: { texto: 'Inativo', tom: 'neutro' },
  alta: { texto: 'Alta', tom: 'info' },
};

/** "Ana Beatriz Lima" → "AL". */
const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/);
  return `${p[0]?.[0] ?? ''}${p.length > 1 ? (p.at(-1)?.[0] ?? '') : ''}`.toUpperCase();
};

export function CartoesPacientes({ linhas }: { linhas: readonly LinhaPaciente[] }) {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  // Só os que precisam de atenção (risco alto ou médio): "baixo" seria ruído em todo cartão.
  const emRisco = useMemo(
    () =>
      new Set(
        riscoDeAbandono(pacientes, hoje)
          .filter((r) => r.nivel === 'alto' || r.nivel === 'medio')
          .map((r) => r.id),
      ),
    [pacientes, hoje],
  );
  return (
    <ul
      aria-label="Lista de pacientes"
      className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(16.5rem,1fr))] gap-3 px-4 pt-1 pb-8 lg:px-6"
    >
      {linhas.map((p) => (
        <CartaoPaciente key={p.id} p={p} hoje={hoje} risco={emRisco.has(p.id)} />
      ))}
    </ul>
  );
}

const CartaoPaciente = memo(function CartaoPaciente({
  p,
  hoje,
  risco,
}: {
  p: LinhaPaciente;
  hoje: string;
  risco: boolean;
}) {
  let primeira: string | undefined;
  let ultima: string | undefined;
  let feitas = 0;
  let presentes = 0;
  let marcadas = 0;
  for (const s of p.sessoes) {
    if (!s.data || s.data > hoje) continue;
    feitas++;
    if (!primeira || s.data < primeira) primeira = s.data;
    if (!ultima || s.data > ultima) ultima = s.data;
    if (s.presenca) {
      marcadas++;
      if (s.presenca === 'presente') presentes++;
    }
  }
  const anos = p.nascimento ? idade(p.nascimento, hoje) : null;
  const desde = primeira
    ? `desde ${MESES[Number(primeira.slice(5, 7)) - 1]?.slice(0, 3)}/${primeira.slice(0, 4)}`
    : 'sem sessões ainda';
  return (
    // content-visibility: com 750 pacientes, o navegador só desenha os cartões que estão na tela.
    <li className="[contain-intrinsic-size:auto_168px] [content-visibility:auto]">
      <Link
        to="/pacientes/$id"
        params={{ id: p.id }}
        className="flex h-full flex-col gap-3 rounded-2xl border border-borda bg-superficie-elevada p-4 text-texto no-underline transition-shadow hover:border-primaria/40 hover:shadow-ui"
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-info-fundo text-[15px] font-semibold text-primaria"
          >
            {iniciais(p.nome)}
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-[15px] font-semibold">{p.nome}</span>
            <span className="truncate text-xs text-texto-suave">
              {anos !== null ? `${anos} anos · ` : ''}
              {desde}
            </span>
          </div>
        </div>
        <div className="flex min-h-5 flex-wrap gap-1">
          <Etiqueta tom={STATUS[p.status].tom}>{STATUS[p.status].texto}</Etiqueta>
          {p.aReceber > 0 && (
            <Etiqueta tom="perigo" titulo="Valor a receber">
              Devendo {formatarReais(p.aReceber).replace(',00', '')}
            </Etiqueta>
          )}
          {p.aniversario && <Etiqueta tom="aviso">Aniversário hoje</Etiqueta>}
          {risco && (
            <Etiqueta tom="aviso" titulo="Sinais de que pode parar: veja no Início">
              Risco de abandono
            </Etiqueta>
          )}
          {p.alertas.slice(0, 2).map((a) => (
            <Etiqueta key={a.campoId} tom="info" titulo={a.rotulo}>
              <IconeAlerta alerta={a.alerta} />
              {a.curto}
            </Etiqueta>
          ))}
        </div>
        <dl className="m-0 mt-auto grid grid-cols-3 gap-2 border-t border-borda-suave pt-3">
          <div>
            <dt className="text-xs text-texto-suave">sessões</dt>
            <dd className="m-0 font-bold tabular-nums">{feitas}</dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">presença</dt>
            <dd className="m-0 font-bold tabular-nums">
              {marcadas ? `${Math.round((presentes / marcadas) * 100)}%` : '–'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-texto-suave">última</dt>
            <dd className="m-0 font-bold tabular-nums">
              {ultima ? `${ultima.slice(8, 10)}/${ultima.slice(5, 7)}` : '–'}
            </dd>
          </div>
        </dl>
      </Link>
    </li>
  );
});
