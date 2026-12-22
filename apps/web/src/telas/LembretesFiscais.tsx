// Lembretes de impostos e do CRP (grupo B, 06/11/2026). No Início, o que vence nos próximos 7 dias
// (cada um pode ser dispensado neste aparelho); na Agenda, o que cai nos dias à vista. Tudo é
// calculado aqui, a partir da data e da configuração em Financeiro › Despesas e impostos.
import { dataBr, hojeLocal } from '@psixia/core';
import { Link } from '@tanstack/react-router';
import { BellRing, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { diasDaSemana, type Visao } from '../app/agenda';
import { useFiscal } from '../app/fiscalDoAno';
import { diasAte, type Obrigacao, obrigacoesEntre, quandoVence } from '../app/obrigacoes';

const CHAVE_VISTOS = 'psixia.lembretes.vistos';
/** No Início: o que vence de hoje até daqui a tantos dias. */
export const DIAS_LEMBRETE = 7;

function lerVistos(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE_VISTOS) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function useObrigacoes(de: string, ate: string): { lista: Obrigacao[]; ligado: boolean } {
  const f = useFiscal();
  const lista = useMemo(() => {
    if (!f.config?.lembretes) return [];
    const anos = new Set([de.slice(0, 4), ate.slice(0, 4)]);
    // O DARF de janeiro é do dezembro anterior.
    anos.add(String(Number(de.slice(0, 4)) - 1));
    return obrigacoesEntre(de, ate, f.config.crp, f.darfPorMes([...anos]), f.config.regime);
  }, [f.config, f.darfPorMes, de, ate]);
  return { lista, ligado: !!f.config?.lembretes };
}

const somarDias = (d: string, n: number) => {
  const x = new Date(
    Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)) + n),
  );
  return x.toISOString().slice(0, 10);
};

/**
 * No Início (cartão "Pedem atenção hoje"): os vencimentos dos próximos dias, cada um com
 * "dispensar" (vale neste aparelho).
 */
export function useLembretesInicio() {
  const hoje = hojeLocal();
  const { lista } = useObrigacoes(hoje, somarDias(hoje, DIAS_LEMBRETE));
  const [vistos, setVistos] = useState(lerVistos);
  const dispensar = (id: string) => {
    // Guarda só os recentes: os ids têm o mês ou o ano, então a lista não cresce sem fim.
    const novos = [...vistos, id].slice(-40);
    setVistos(novos);
    try {
      localStorage.setItem(CHAVE_VISTOS, JSON.stringify(novos));
    } catch {}
  };
  return {
    visiveis: lista.filter((o) => !vistos.includes(o.id)),
    dispensar,
    /** "vence amanhã (23/12)". */
    quando: (data: string) => `${quandoVence(hoje, data)} (${dataBr(data)})`,
  };
}

/** Na Agenda: os vencimentos que caem nos dias à vista (dia, semana ou mês). */
export function LembretesAgenda({ dia, visao }: { dia: string; visao: Visao }) {
  const [de, ate] = useMemo((): [string, string] => {
    if (visao === 'dia') return [dia, dia];
    if (visao === 'semana') {
      const d = diasDaSemana(dia);
      return [d[0] ?? dia, d[d.length - 1] ?? dia];
    }
    // "-31" serve de fim para qualquer mês: a comparação é de texto.
    const mes = dia.slice(0, 7);
    return [`${mes}-01`, `${mes}-31`];
  }, [dia, visao]);
  const { lista } = useObrigacoes(de, ate);
  const hoje = hojeLocal();
  if (lista.length === 0) return null;
  return (
    <section
      aria-label="Vencimentos nestes dias"
      className="flex items-center gap-2 border-b border-borda px-4 py-2"
    >
      <BellRing size={14} aria-hidden className="shrink-0 text-aviso" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {lista.map((o) => (
          <Link
            key={o.id}
            to="/financeiro/despesas"
            search={{ aba: o.tipo === 'darf' ? 'carne' : 'obrigacoes' }}
            title={o.detalhe}
            className="inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-aviso/30 bg-aviso-fundo px-2.5 py-1 text-xs text-texto no-underline"
          >
            <span className="truncate">
              <span className="font-semibold tabular-nums">{dataBr(o.data).slice(0, 5)}</span>{' '}
              {o.titulo}
              {diasAte(hoje, o.data) >= 0 && diasAte(hoje, o.data) <= DIAS_LEMBRETE
                ? ` · ${quandoVence(hoje, o.data)}`
                : ''}
            </span>
            <ChevronRight size={12} aria-hidden className="shrink-0" />
          </Link>
        ))}
      </div>
    </section>
  );
}
