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
  type ImpostosEmpresa,
  impostosDaEmpresa,
  type MesCarneLeao,
  parametrosEmpresa,
  previdenciaPorMes,
  receita12Meses,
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
  /** Recebido por mês que entra no Carnê-Leão (de pessoa física). */
  receitas: Map<string, number>;
  /** Recebido por mês de todos os pacientes (a receita da empresa, com CNPJ). */
  receitasTodas: Map<string, number>;
  livroCaixa: Map<string, number>;
  /** INSS pago por mês (previdência oficial). */
  previdencia: Map<string, number>;
  /** Com CNPJ: os impostos da empresa no mês; `null` para quem atende como pessoa física. */
  empresa: (mes: string) => ImpostosEmpresa | null;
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
  const receitasTodas = useMemo(() => receitasPorMes(pacientes), [pacientes]);
  const livroCaixa = useMemo(() => dedutivelPorMes(despesas), [despesas]);
  const previdencia = useMemo(() => previdenciaPorMes(despesas), [despesas]);
  const dependentes = config?.dependentes ?? 0;
  const carneLeao = useMemo(() => {
    const cache = new Map<string, MesCarneLeao[]>();
    return (ano: string) => {
      let r = cache.get(ano);
      if (!r) {
        r = carneLeaoDoAno(ano, receitas, livroCaixa, { previdencia, dependentes });
        cache.set(ano, r);
      }
      return r;
    };
  }, [receitas, livroCaixa, previdencia, dependentes]);
  const pf = !config || config.regime === 'pf';
  const darfPorMes = useCallback(
    (anos: readonly string[]) => {
      const m = new Map<string, number>();
      if (pf) for (const a of anos) for (const x of carneLeao(a)) m.set(x.mes, x.darf);
      return m;
    },
    [carneLeao, pf],
  );
  const empresa = useCallback(
    (mes: string) =>
      !config || config.regime === 'pf'
        ? null
        : impostosDaEmpresa(
            config.regime,
            mes,
            receitasTodas.get(mes) ?? 0,
            receita12Meses(receitasTodas, mes),
            parametrosEmpresa(config),
          ),
    [config, receitasTodas],
  );

  return {
    carregado,
    despesas,
    config,
    receitas,
    receitasTodas,
    livroCaixa,
    previdencia,
    carneLeao,
    empresa,
    darfPorMes,
    recarregar,
  };
}
