// Mantém a agenda "Psixia" do Google Agenda ou do Outlook igual à Agenda do app (redesign,
// 2026-10-23). Roda sozinha quando as sessões mudam e a cada 10 minutos, enquanto houver acesso
// nesta aba. O acesso do Google dura 1 hora; com a ponte do Cloudflare (26/10), a renovação fica
// no banco cifrado e o app renova sozinho, nesta aba, nas outras e nos outros aparelhos.
import { hojeLocal } from '@psieasy/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AgendaExterna } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import {
  aplicar,
  type CompromissoExterno,
  calendario,
  DIAS_ANTES,
  DIAS_DEPOIS,
  ErroAgenda,
  eventosDesejados,
  planejar,
} from '../nuvem/calendario';
import {
  type Acesso,
  acessoValido,
  deuAgenda,
  esquecerAcesso,
  guardarAcesso,
  renovarGoogle,
} from '../nuvem/conta';
import { somarDias } from './analises';
import { acessoDaConta } from './conta';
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

/** Salva a renovação no banco e na própria config (quem salvar a config depois não volta a velha). */
async function guardarRenovacao(config: AgendaExterna, renovacao: string | null) {
  await pedir('salvarAgendaExterna', { agenda: { ...config, renovacao } });
  if (renovacao) config.renovacao = renovacao;
  else delete config.renovacao;
}

/**
 * O acesso à agenda: o desta aba ou, sem ele, o renovado com a renovação guardada no banco. Guarda
 * no banco a renovação nova que vier do login (assim outro aparelho também não precisa entrar).
 */
async function acessoDaAgenda(config: AgendaExterna): Promise<Acesso | null> {
  let acesso = await acessoValido('agenda');
  if (acesso && acesso.provedor !== config.provedor) acesso = null;
  if (!acesso && config.provedor === 'google' && config.renovacao) {
    try {
      acesso = await renovarGoogle(config.renovacao);
    } catch {
      return null; // Sem internet: tenta na próxima rodada.
    }
    if (acesso) guardarAcesso(acesso, 'agenda');
    // O Google recusou (permissão tirada ou renovação vencida): esquece e pede para entrar.
    else await guardarRenovacao(config, null);
  }
  // A mesma conta por onde o Psixia entra (ADR 0018): o acesso dela já vale para a agenda.
  if (!acesso) {
    const daConta = await acessoDaConta();
    if (daConta?.provedor === config.provedor && deuAgenda(daConta)) return daConta;
  }
  if (acesso?.provedor === 'google' && acesso.renovacao && acesso.renovacao !== config.renovacao)
    await guardarRenovacao(config, acesso.renovacao);
  return acesso;
}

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
    const acesso = await acessoDaAgenda(config);
    if (!acesso) return mudar({ tipo: 'entrar', config });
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

// ─── Os compromissos das outras agendas, para ver na Agenda (pedido do Bruno, 2026-10-23) ────

// Um evento novo no Google aparece em até 1 minuto (e na hora, ao voltar para o app).
const VALIDADE_MS = 60_000;
const guardados = new Map<string, { quando: number; itens: CompromissoExterno[] }>();

/**
 * Os compromissos do Google Agenda ou do Outlook entre duas datas (inclusive), para a psicóloga
 * saber quando não pode marcar sessão. Só leitura e só na memória desta aba: nada vai para o
 * banco. Sem acesso nesta aba, vazio (o aviso de entrar de novo já aparece na Agenda).
 */
export function useCompromissosExternos(de: string, ate: string): CompromissoExterno[] {
  const chave = `${de}|${ate}`;
  const [itens, setItens] = useState<CompromissoExterno[]>(() => guardados.get(chave)?.itens ?? []);
  const conectada = useSituacaoAgenda().tipo === 'ok';
  // biome-ignore lint/correctness/useExhaustiveDependencies: ao entrar de novo (situação "ok"), busca outra vez
  useEffect(() => {
    let vivo = true;
    const buscar = async () => {
      const g = guardados.get(chave);
      if (g && Date.now() - g.quando < VALIDADE_MS) return setItens(g.itens);
      const config = await pedir('obterAgendaExterna', {});
      if (!config?.compromissos) return vivo && setItens([]);
      const acesso = await acessoDaAgenda(config);
      // Sem acesso (o do Google sem ponte dura 1 hora): avisa na Agenda, em vez de sumir com os eventos.
      if (!acesso) {
        if (situacao.tipo !== 'entrar') mudar({ tipo: 'entrar', config });
        return;
      }
      try {
        const { agendas, itens: lista } = await calendario(
          config.provedor,
          acesso.token,
        ).compromissos(`${de}T00:00`, `${somarDias(ate, 1)}T00:00`, config.calendarioId);
        guardados.set(chave, { quando: Date.now(), itens: lista });
        mudarLeitura({ quando: Date.now(), de, ate, agendas, total: lista.length });
        if (vivo) setItens(lista);
      } catch (e) {
        // Sem internet: tenta de novo daqui a pouco.
        if (/Failed to fetch|NetworkError|Load failed/i.test((e as Error).message)) return;
        if (!(e instanceof ErroAgenda)) {
          return mudar({
            tipo: 'erro',
            config,
            mensagem: `Seus compromissos não vieram: ${(e as Error).message}`,
          });
        }
        if (e.status === 401) {
          esquecerAcesso('agenda');
          return mudar({ tipo: 'entrar', config });
        }
        // Acesso sem a permissão de ler as agendas (de antes, ou a caixa ficou desmarcada no
        // login): esquece também a renovação, senão ela devolve o mesmo acesso sem permissão.
        if (e.status === 403 && /insufficient|scope/i.test(e.message)) {
          esquecerAcesso('agenda');
          await guardarRenovacao(config, null);
          return mudar({ tipo: 'entrar', config });
        }
        // Qualquer outro erro aparece na Agenda, em vez de os compromissos sumirem calados.
        mudar({ tipo: 'erro', config, mensagem: `Seus compromissos não vieram: ${e.message}` });
      }
    };
    setItens(guardados.get(chave)?.itens ?? []);
    void buscar();
    const i = window.setInterval(() => void buscar(), VALIDADE_MS);
    // Voltou para o app (talvez depois de marcar algo no Google): busca de novo na hora.
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return;
      guardados.delete(chave);
      void buscar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      vivo = false;
      window.clearInterval(i);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [chave, de, ate, conectada]);
  return itens;
}

/** A última leitura das outras agendas, para a psicóloga conferir o que o app enxerga. */
export type LeituraAgendas = {
  quando: number;
  de: string;
  ate: string;
  agendas: string[];
  total: number;
};
let leitura: LeituraAgendas | null = null;
const ouvintesLeitura = new Set<() => void>();
function mudarLeitura(l: LeituraAgendas) {
  leitura = l;
  for (const o of ouvintesLeitura) o();
}
export const useLeituraAgendas = () =>
  useSyncExternalStore(
    (o) => {
      ouvintesLeitura.add(o);
      return () => ouvintesLeitura.delete(o);
    },
    () => leitura,
  );

/** Esquece os compromissos guardados (ao desligar ou mudar de conta). */
export function esquecerCompromissos() {
  guardados.clear();
}
