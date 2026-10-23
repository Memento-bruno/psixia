// Mantém a agenda "Psixia" do Google Agenda ou do Outlook igual à Agenda do app (redesign,
// 2026-10-23). Roda sozinha quando as sessões mudam e a cada 10 minutos, enquanto houver acesso
// nesta aba; o acesso do Google dura 1 hora, então de vez em quando é preciso entrar de novo.
import { hojeLocal } from '@psieasy/core';
import { useEffect, useSyncExternalStore } from 'react';
import type { AgendaExterna } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import {
  aplicar,
  calendario,
  DIAS_ANTES,
  DIAS_DEPOIS,
  ErroAgenda,
  eventosDesejados,
  planejar,
} from '../nuvem/calendario';
import { acessoValido, esquecerAcesso } from '../nuvem/conta';
import { somarDias } from './analises';
import { useSessao } from './sessao';

const INTERVALO_MS = 10 * 60_000;
const ESPERA_MS = 4_000;

export type SituacaoAgenda =
  | { tipo: 'desligada' }
  | { tipo: 'entrar'; config: AgendaExterna }
  | { tipo: 'sincronizando'; config: AgendaExterna; feitos: number; total: number }
  | { tipo: 'ok'; config: AgendaExterna; quando: number; mudancas: number }
  | { tipo: 'erro'; config: AgendaExterna; mensagem: string };

let situacao: SituacaoAgenda = { tipo: 'desligada' };
const ouvintes = new Set<() => void>();
function mudar(s: SituacaoAgenda) {
  situacao = s;
  for (const o of ouvintes) o();
}
export const useSituacaoAgenda = () =>
  useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    () => situacao,
  );

let rodando: Promise<void> | null = null;
/** Sessões que mudaram durante uma rodada: roda de novo logo depois, com elas. */
let pendente: readonly PacienteLista[] | null = null;

/** Uma rodada. Sem acesso nesta aba, só avisa que é preciso entrar. */
export function sincronizarAgenda(pacientes: readonly PacienteLista[]): Promise<void> {
  if (rodando) {
    pendente = pacientes;
    return rodando;
  }
  rodando = (async () => {
    const config = await pedir('obterAgendaExterna', {});
    if (!config) return mudar({ tipo: 'desligada' });
    const acesso = await acessoValido('agenda');
    if (!acesso || acesso.provedor !== config.provedor) return mudar({ tipo: 'entrar', config });
    const hoje = hojeLocal();
    try {
      const cal = calendario(config.provedor, acesso.token);
      const id = await cal.garantir(config.calendarioId);
      let atual = config;
      if (id !== config.calendarioId) {
        atual = { ...config, calendarioId: id };
        await pedir('salvarAgendaExterna', { agenda: atual });
      }
      const existentes = await cal.listar(
        id,
        `${somarDias(hoje, -DIAS_ANTES)}T00:00`,
        `${somarDias(hoje, DIAS_DEPOIS + 1)}T00:00`,
      );
      const plano = planejar(eventosDesejados(pacientes, atual, hoje), existentes);
      const total = plano.criar.length + plano.atualizar.length + plano.apagar.length;
      if (total) mudar({ tipo: 'sincronizando', config: atual, feitos: 0, total });
      await aplicar(cal, id, plano, (feitos, t) =>
        mudar({ tipo: 'sincronizando', config: atual, feitos, total: t }),
      );
      mudar({ tipo: 'ok', config: atual, quando: Date.now(), mudancas: total });
    } catch (e) {
      if (e instanceof ErroAgenda && e.status === 401) {
        esquecerAcesso('agenda');
        return mudar({ tipo: 'entrar', config });
      }
      const m = (e as Error).message;
      mudar({
        tipo: 'erro',
        config,
        mensagem: /has not been used|is disabled|accessNotConfigured/i.test(m)
          ? 'A Google Calendar API ainda não está ativada no projeto do Psixia no Google Cloud.'
          : /Failed to fetch|NetworkError/i.test(m)
            ? 'Sem internet agora. Tenta de novo sozinho daqui a pouco.'
            : m,
      });
    }
  })().finally(() => {
    rodando = null;
    const proximos = pendente;
    pendente = null;
    if (proximos) void sincronizarAgenda(proximos);
  });
  return rodando;
}

/** Fica no app aberto: sincroniza quando as sessões mudam (com uma pequena espera) e de tempos em tempos. */
export function useAgendaExternaAutomatica() {
  const { pacientes, carregado } = useSessao();
  useEffect(() => {
    if (!carregado) return;
    const t = window.setTimeout(() => void sincronizarAgenda(pacientes), ESPERA_MS);
    const i = window.setInterval(() => void sincronizarAgenda(pacientes), INTERVALO_MS);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(i);
    };
  }, [pacientes, carregado]);
}
