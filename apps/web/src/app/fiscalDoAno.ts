// Os dados de Despesas e impostos para as telas (grupo B, 06/11/2026): as despesas, a configuração
// fiscal e as contas do Carnê-Leão. Lidos do banco local ao abrir a tela e de novo quando algo é
// salvo (o evento `psixia:fiscal`): nada fica consultando de tempos em tempos.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { ConfigFiscal } from '../banco/despesas';
import {
  carneLeaoDoAno,
  type Despesa,
  dedutivelPorMes,
  type MesCarneLeao,
  receitasPorMes,
} from './despesas';
import { useSessao } from './sessao';

const EVENTO = 'psixia:fiscal';
/** Avisa as telas abertas (Início, Agenda) que despesas ou a configuração mudaram. */
export const avisarMudancaFiscal = () => window.dispatchEvent(new Event(EVENTO));

export type DadosFiscais = {
  carregado: boolean;
  despesas: Despesa[];
  config: ConfigFiscal | null;
  receitas: Map<string, number>;
  livroCaixa: Map<string, number>;
  /** O Carnê-Leão do ano (memorizado por ano). */
  carneLeao: (ano: string) => MesCarneLeao[];
  /** DARF estimado por mês de referência, para os lembretes. */
  darfPorMes: (anos: readonly string[]) => Map<string, number>;
  recarregar: () => Promise<void>;
};

/** A última leitura, para a tela seguinte abrir já com os dados (e ler de novo por trás). */
let guardado: { despesas: Despesa[]; config: ConfigFiscal; fora: string[] } | null = null;
/** Ao trocar de consultório (sair, apagar), a leitura guardada não vale mais. */
export const esquecerFiscal = () => {
  guardado = null;
};

export function useFiscal(): DadosFiscais {
  const { pacientes } = useSessao();
  const [despesas, setDespesas] = useState<Despesa[]>(() => guardado?.despesas ?? []);
  const [config, setConfig] = useState<ConfigFiscal | null>(() => guardado?.config ?? null);
  const [fora, setFora] = useState<string[]>(() => guardado?.fora ?? []);
  const [carregado, setCarregado] = useState(() => guardado !== null);

  const recarregar = useCallback(async () => {
    const [d, c, t] = await Promise.all([
      pedir('listarDespesas', {}),
      pedir('obterFiscal', {}),
      pedir('tiposForaDoCarneLeao', {}),
    ]);
    guardado = { despesas: d, config: c, fora: t };
    setDespesas(d);
    setConfig(c);
    setFora(t);
    setCarregado(true);
  }, []);

  useEffect(() => {
    void recarregar();
    const ouvir = () => void recarregar();
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, [recarregar]);

  const receitas = useMemo(() => receitasPorMes(pacientes, new Set(fora)), [pacientes, fora]);
  const livroCaixa = useMemo(() => dedutivelPorMes(despesas), [despesas]);
  const carneLeao = useMemo(() => {
    const cache = new Map<string, MesCarneLeao[]>();
    return (ano: string) => {
      let r = cache.get(ano);
      if (!r) {
        r = carneLeaoDoAno(ano, receitas, livroCaixa);
        cache.set(ano, r);
      }
      return r;
    };
  }, [receitas, livroCaixa]);
  const darfPorMes = useCallback(
    (anos: readonly string[]) => {
      const m = new Map<string, number>();
      for (const a of anos) for (const x of carneLeao(a)) m.set(x.mes, x.darf);
      return m;
    },
    [carneLeao],
  );

  return { carregado, despesas, config, receitas, livroCaixa, carneLeao, darfPorMes, recarregar };
}
