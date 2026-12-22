// Os números do topo de Pacientes como cards grandes e centralizados (pedido do Bruno, 02/11):
// sessões de hoje, a receber, aniversariantes e pacientes com risco de evadir. O card de risco abre
// a lista de quem está em risco, com os motivos, usando a mesma análise do Início (riscoDeAbandono).
import { formatarReais, hojeLocal, situacaoFinanceira } from '@psixia/core';
import { Link } from '@tanstack/react-router';
import { Cake, CalendarCheck, ChevronDown, TriangleAlert, Wallet } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { riscoDeAbandono } from '../app/analises';
import { useSessao } from '../app/sessao';
import { ValorLeve } from './Blocos';
import type { LinhaPaciente } from './Pacientes';

type Tom = 'normal' | 'perigo' | 'aviso';

const COR_VALOR: Record<Tom, string> = {
  normal: 'text-texto',
  perigo: 'text-perigo',
  aviso: 'text-aviso',
};
const COR_ICONE: Record<Tom, string> = {
  normal: 'bg-info-fundo text-primaria',
  perigo: 'bg-perigo-fundo text-perigo',
  aviso: 'bg-aviso-fundo text-aviso',
};

function Card({
  icone,
  rotulo,
  valor,
  detalhe,
  tom = 'normal',
}: {
  icone: ReactNode;
  rotulo: string;
  valor: ReactNode;
  detalhe: string;
  tom?: Tom;
}) {
  // Layout novo (21/12): o ícone num quadrado à esquerda, o número grande e leve, e uma frase.
  return (
    <>
      {/* <i>, não <span>: o teste dos cards lê o número como o segundo <span> do card. */}
      <i
        aria-hidden
        className={`flex size-11 shrink-0 items-center justify-center rounded-[14px] not-italic max-[479px]:hidden ${COR_ICONE[tom]}`}
      >
        {icone}
      </i>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span
          className={`numero-leve truncate text-[clamp(24px,2.4vw,32px)] tabular-nums ${COR_VALOR[tom]}`}
        >
          {typeof valor === 'string' || typeof valor === 'number' ? (
            <ValorLeve valor={valor} />
          ) : (
            valor
          )}
        </span>
        <span className="text-[13px] leading-snug text-texto-suave">
          <span>{rotulo}</span> · <b className="font-semibold text-texto">{detalhe}</b>
        </span>
      </span>
    </>
  );
}

const CAIXA =
  'flex min-w-0 items-center gap-3 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3.5 text-left shadow-ui';

const NOME_NIVEL = { alto: 'Alto', medio: 'Médio' } as const;

export function NumerosPacientes({ linhas }: { linhas: readonly LinhaPaciente[] }) {
  const { pacientes } = useSessao();
  const hoje = hojeLocal();
  const [abertoRisco, setAbertoRisco] = useState(false);

  const { sessoesHoje, aReceber, devedores } = useMemo(() => {
    let sessoesHoje = 0;
    let aReceber = 0;
    let devedores = 0;
    for (const p of linhas) {
      let deve = false;
      for (const s of p.sessoes) {
        if (s.data === hoje) sessoesHoje++;
        if (situacaoFinanceira(s) === 'a_receber') {
          aReceber += s.valor_centavos ?? 0;
          deve = true;
        }
      }
      if (deve) devedores++;
    }
    return { sessoesHoje, aReceber, devedores };
  }, [linhas, hoje]);
  const aniversariantes = linhas.filter((p) => p.aniversario);

  // Só risco alto ou médio, como no Início; quem já parou de vir fica no aviso dos 90 dias.
  const riscos = useMemo(
    () => riscoDeAbandono(pacientes, hoje).filter((r) => r.nivel === 'alto' || r.nivel === 'medio'),
    [pacientes, hoje],
  );
  const emJogo = riscos.reduce((t, r) => t + r.mensalCentavos, 0);
  const altos = riscos.filter((r) => r.nivel === 'alto').length;
  const medios = riscos.length - altos;
  const resumoRisco = [
    altos ? `${altos} ${altos === 1 ? 'alto' : 'altos'}` : null,
    medios ? `${medios} ${medios === 1 ? 'médio' : 'médios'}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <section aria-label="Resumo dos pacientes" className="px-4 pt-2 pb-1 lg:px-6">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <div className={CAIXA}>
          <Card
            icone={<CalendarCheck size={18} />}
            rotulo={sessoesHoje === 1 ? 'Sessão hoje' : 'Sessões hoje'}
            valor={sessoesHoje}
            detalhe={sessoesHoje ? 'na agenda de hoje' : 'agenda livre hoje'}
          />
        </div>
        <div className={CAIXA}>
          <Card
            icone={<Wallet size={18} />}
            rotulo="A receber"
            valor={formatarReais(aReceber)}
            detalhe={
              devedores
                ? `de ${devedores} ${devedores === 1 ? 'paciente' : 'pacientes'}`
                : 'nada em aberto'
            }
            tom={aReceber ? 'perigo' : 'normal'}
          />
        </div>
        <div className={CAIXA}>
          <Card
            icone={<Cake size={18} />}
            rotulo={aniversariantes.length === 1 ? 'Aniversariante hoje' : 'Aniversariantes hoje'}
            valor={aniversariantes.length}
            detalhe={
              aniversariantes.length
                ? aniversariantes
                    .map((p) => p.nome.split(' ')[0])
                    .slice(0, 3)
                    .join(', ') + (aniversariantes.length > 3 ? '…' : '')
                : 'ninguém hoje'
            }
            tom={aniversariantes.length ? 'aviso' : 'normal'}
          />
        </div>
        <button
          type="button"
          aria-expanded={abertoRisco}
          aria-controls="lista-risco-evadir"
          disabled={riscos.length === 0}
          onClick={() => setAbertoRisco((a) => !a)}
          className={`${CAIXA} relative cursor-pointer transition-[border-color,box-shadow,transform] duration-200 ease-curva enabled:hover:border-primaria/40 enabled:active:scale-[.98] disabled:cursor-default ${
            abertoRisco ? 'border-primaria/60' : ''
          }`}
        >
          <Card
            icone={<TriangleAlert size={18} />}
            rotulo="Risco de evadir"
            valor={riscos.length}
            detalhe={riscos.length ? resumoRisco : 'nenhum sinal agora'}
            tom={riscos.length ? 'perigo' : 'normal'}
          />
          {riscos.length > 0 && (
            <ChevronDown
              size={16}
              aria-hidden
              className={`ml-auto shrink-0 text-texto-fraco transition-transform duration-300 ease-curva ${abertoRisco ? 'rotate-180' : ''}`}
            />
          )}
        </button>
      </div>
      {abertoRisco && riscos.length > 0 && (
        <div
          id="lista-risco-evadir"
          className="anim-abrir mt-3 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 shadow-ui"
        >
          <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3 pb-2 text-sm font-semibold">
            Pacientes com risco de evadir
            <span className="text-xs font-normal text-texto-suave tabular-nums">
              {formatarReais(emJogo).replace(',00', '')}/mês em jogo
            </span>
          </p>
          <ul aria-label="Pacientes com risco de evadir" className="m-0 list-none p-0">
            {riscos.map((r) => (
              <li key={r.id} className="border-b border-borda-suave last:border-0">
                <Link
                  to="/pacientes/$id"
                  params={{ id: r.id }}
                  className="flex min-h-12 items-start gap-2 py-2 text-sm text-texto no-underline hover:text-primaria"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.nome}</span>
                    <span className="flex flex-wrap gap-1 pt-1">
                      {r.sinais.map((s) => (
                        <span
                          key={s}
                          className="rounded-full bg-superficie px-2 py-0.5 text-xs text-texto-suave"
                        >
                          {s}
                        </span>
                      ))}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 text-xs font-semibold ${r.nivel === 'alto' ? 'text-perigo' : 'text-aviso'}`}
                  >
                    {NOME_NIVEL[r.nivel as 'alto' | 'medio']}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="m-0 pt-2 text-xs text-texto-suave">
            Sinais: tempo sem vir maior que o ritmo do paciente, queda na frequência, faltas
            seguidas e valores em aberto. A mesma análise do Início.
          </p>
        </div>
      )}
    </section>
  );
}
