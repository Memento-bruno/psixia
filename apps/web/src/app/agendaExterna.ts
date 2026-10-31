// Mantém a agenda "Psixia" do Google Agenda e do Outlook iguais à Agenda do app (redesign,
// 2026-10-23; as duas contas ao mesmo tempo desde 28/10). Roda sozinha quando as sessões mudam e a
// cada 10 minutos, enquanto houver acesso nesta aba. O acesso dura 1 hora; a renovação fica no
// banco cifrado e o app renova sozinho, nesta aba, nas outras e nos outros aparelhos.
import { hojeLocal } from '@psieasy/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AgendaExterna } from '../banco/agendaExterna';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import type { Provedor } from '../banco/protocolo';
import {
  aplicar,
  type CompromissoExterno,
  calendario,
  DIAS_ANTES,
  DIAS_DEPOIS,
  ErroAgenda,
  eventosDesejados,
  NOME_AGENDA_EXTERNA,
  planejar,
} from '../nuvem/calendario';
import {
  type Acesso,
  acessoValido,
  deuAgenda,
  EDITAR_EVENTOS,
  esquecerAcesso,
  guardarAcesso,
  renovarGoogle,
  renovarMicrosoft,
} from '../nuvem/conta';
import { somarDias } from './analises';
import { acessoDaConta } from './conta';
import { useSessao } from './sessao';

const INTERVALO_MS = 10 * 60_000;
const ESPERA_MS = 4_000;
export const PROVEDORES_AGENDA: readonly Provedor[] = ['google', 'microsoft'];

export type SituacaoAgenda =
  | { tipo: 'desligada' }
  | { tipo: 'entrar'; config: AgendaExterna }
  | { tipo: 'sincronizando'; config: AgendaExterna; feitos: number; total: number }
  | { tipo: 'ok'; config: AgendaExterna; quando: number; mudancas: number }
  | { tipo: 'erro'; config: AgendaExterna; mensagem: string };

const DESLIGADA: SituacaoAgenda = { tipo: 'desligada' };
type Situacoes = Readonly<Record<Provedor, SituacaoAgenda>>;
let situacoes: Situacoes = { google: DESLIGADA, microsoft: DESLIGADA };
const ouvintes = new Set<() => void>();
function mudar(p: Provedor, s: SituacaoAgenda) {
  situacoes = { ...situacoes, [p]: s };
  for (const o of ouvintes) o();
}
/** A situação da agenda de cada conta. */
export const useSituacoesAgenda = () =>
  useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    () => situacoes,
  );
export const useSituacaoAgenda = (p: Provedor) => useSituacoesAgenda()[p];

/** Salva a renovação no banco e na própria config (quem salvar a config depois não volta a velha). */
async function guardarRenovacao(config: AgendaExterna, renovacao: string | null) {
  await pedir('salvarAgendaExterna', { agenda: { ...config, renovacao } });
  if (renovacao) config.renovacao = renovacao;
  else delete config.renovacao;
}

/**
 * O acesso à agenda de uma conta: o desta aba ou, sem ele, o renovado com a renovação guardada no
 * banco. Guarda no banco a renovação nova que vier do login (assim outro aparelho também não precisa
 * entrar).
 */
async function acessoDaAgenda(config: AgendaExterna): Promise<Acesso | null> {
  let acesso = await acessoValido('agenda', config.provedor);
  if (!acesso && config.renovacao) {
    try {
      acesso =
        config.provedor === 'google'
          ? await renovarGoogle(config.renovacao)
          : await renovarMicrosoft(config.renovacao, 'agenda');
    } catch {
      return null; // Sem internet: tenta na próxima rodada.
    }
    if (acesso) guardarAcesso(acesso, 'agenda');
    // A conta recusou (permissão tirada ou renovação vencida): esquece e pede para entrar.
    else await guardarRenovacao(config, null);
  }
  // A mesma conta por onde o Psixia entra (ADR 0018): o acesso dela já vale para a agenda.
  if (!acesso) {
    const daConta = await acessoDaConta();
    if (daConta?.provedor === config.provedor && deuAgenda(daConta)) return daConta;
  }
  if (acesso?.renovacao && acesso.renovacao !== config.renovacao)
    await guardarRenovacao(config, acesso.renovacao);
  return acesso;
}

/** Copia as sessões para a agenda "Psixia" de uma conta. */
async function rodadaDe(config: AgendaExterna, pacientes: readonly PacienteLista[]) {
  const p = config.provedor;
  const acesso = await acessoDaAgenda(config);
  if (!acesso) return mudar(p, { tipo: 'entrar', config });
  if (!config.sessoes) return mudar(p, { tipo: 'ok', config, quando: Date.now(), mudancas: 0 });
  const hoje = hojeLocal();
  try {
    const cal = calendario(p, acesso.token);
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
    if (total) mudar(p, { tipo: 'sincronizando', config: atual, feitos: 0, total });
    const links = await aplicar(cal, id, plano, (feitos, t) =>
      mudar(p, { tipo: 'sincronizando', config: atual, feitos, total: t }),
    );
    // O link do Meet volta para a sessão (a tela e o aviso pelo WhatsApp usam).
    if (links.length && (await pedir('guardarLinksReuniao', { links }))) aoGuardarLinks?.();
    mudar(p, { tipo: 'ok', config: atual, quando: Date.now(), mudancas: total });
  } catch (e) {
    if (e instanceof ErroAgenda && e.status === 401) {
      esquecerAcesso('agenda', p);
      return mudar(p, { tipo: 'entrar', config });
    }
    const m = (e as Error).message;
    mudar(p, {
      tipo: 'erro',
      config,
      mensagem: /has not been used|is disabled|accessNotConfigured/i.test(m)
        ? 'A Google Calendar API ainda não está ativada no projeto do Psixia no Google Cloud.'
        : /Failed to fetch|NetworkError/i.test(m)
          ? 'Sem internet agora. Tenta de novo sozinho daqui a pouco.'
          : m,
    });
  }
}

/** Recarrega as sessões quando um link do Meet chega do Google (o app aberto define). */
let aoGuardarLinks: (() => void) | null = null;

let rodando: Promise<void> | null = null;
/** Sessões que mudaram durante uma rodada: roda de novo logo depois, com elas. */
let pendente: readonly PacienteLista[] | null = null;

/** Uma rodada em cada conta ligada. Sem acesso nesta aba, só avisa que é preciso entrar. */
export function sincronizarAgenda(pacientes: readonly PacienteLista[]): Promise<void> {
  if (rodando) {
    pendente = pacientes;
    return rodando;
  }
  rodando = (async () => {
    const configs = await pedir('obterAgendasExternas', {});
    for (const p of PROVEDORES_AGENDA) {
      if (!configs.some((c) => c.provedor === p)) mudar(p, DESLIGADA);
    }
    await Promise.all(configs.map((c) => rodadaDe(c, pacientes)));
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
  const { pacientes, carregado, recarregar } = useSessao();
  useEffect(() => {
    aoGuardarLinks = () => void recarregar();
    return () => {
      aoGuardarLinks = null;
    };
  }, [recarregar]);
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

/** Os compromissos de uma conta. `null`: não deu para ler agora (a situação já diz o porquê). */
async function compromissosDe(
  config: AgendaExterna,
  de: string,
  ate: string,
): Promise<CompromissoExterno[] | null> {
  const p = config.provedor;
  const chave = `${p}|${de}|${ate}`;
  const g = guardados.get(chave);
  if (g && Date.now() - g.quando < VALIDADE_MS) return g.itens;
  const acesso = await acessoDaAgenda(config);
  // Sem acesso (o do Google sem ponte dura 1 hora): avisa na Agenda, em vez de sumir com os eventos.
  if (!acesso) {
    if (situacoes[p].tipo !== 'entrar') mudar(p, { tipo: 'entrar', config });
    return g?.itens ?? null;
  }
  try {
    const { agendas, itens } = await calendario(p, acesso.token).compromissos(
      `${de}T00:00`,
      `${somarDias(ate, 1)}T00:00`,
      config.calendarioId,
    );
    // Os ids de uma conta podem repetir na outra.
    const lista = itens.map((c) => ({ ...c, id: `${p}:${c.id}` }));
    guardados.set(chave, { quando: Date.now(), itens: lista });
    mudarLeitura(p, { quando: Date.now(), de, ate, agendas, total: lista.length });
    return lista;
  } catch (e) {
    // Sem internet: tenta de novo daqui a pouco.
    if (/Failed to fetch|NetworkError|Load failed/i.test((e as Error).message)) return null;
    if (!(e instanceof ErroAgenda)) {
      mudar(p, {
        tipo: 'erro',
        config,
        mensagem: `Seus compromissos não vieram: ${(e as Error).message}`,
      });
      return null;
    }
    if (e.status === 401) {
      esquecerAcesso('agenda', p);
      mudar(p, { tipo: 'entrar', config });
      return null;
    }
    // Acesso sem a permissão de ler as agendas (de antes, ou a caixa ficou desmarcada no login):
    // esquece também a renovação, senão ela devolve o mesmo acesso sem permissão.
    if (e.status === 403 && /insufficient|scope/i.test(e.message)) {
      esquecerAcesso('agenda', p);
      await guardarRenovacao(config, null);
      mudar(p, { tipo: 'entrar', config });
      return null;
    }
    // Qualquer outro erro aparece na Agenda, em vez de os compromissos sumirem calados.
    mudar(p, { tipo: 'erro', config, mensagem: `Seus compromissos não vieram: ${e.message}` });
    return null;
  }
}

const juntarGuardados = (de: string, ate: string) =>
  PROVEDORES_AGENDA.flatMap((p) => guardados.get(`${p}|${de}|${ate}`)?.itens ?? []);

/**
 * Os compromissos do Google Agenda e do Outlook entre duas datas (inclusive), juntos, para a
 * psicóloga saber quando não pode marcar sessão. Só leitura e só na memória desta aba: nada vai
 * para o banco. Sem acesso nesta aba, vazio (o aviso de entrar de novo já aparece na Agenda).
 */
export function useCompromissosExternos(de: string, ate: string): CompromissoExterno[] {
  const chave = `${de}|${ate}`;
  const [itens, setItens] = useState<CompromissoExterno[]>(() => juntarGuardados(de, ate));
  const s = useSituacoesAgenda();
  const conectadas = PROVEDORES_AGENDA.filter((p) => s[p].tipo === 'ok').join(',');
  // biome-ignore lint/correctness/useExhaustiveDependencies: ao entrar de novo (situação "ok"), busca outra vez
  useEffect(() => {
    let vivo = true;
    const buscar = async () => {
      const configs = (await pedir('obterAgendasExternas', {})).filter((c) => c.compromissos);
      const listas = await Promise.all(configs.map((c) => compromissosDe(c, de, ate)));
      if (!vivo) return;
      // Uma conta que não respondeu agora fica com o que já tinha vindo dela.
      setItens(
        listas.flatMap(
          (l, i) => l ?? guardados.get(`${configs[i]?.provedor}|${chave}`)?.itens ?? [],
        ),
      );
    };
    setItens(juntarGuardados(de, ate));
    void buscar();
    const i = window.setInterval(() => void buscar(), VALIDADE_MS);
    // Voltou para o app (talvez depois de marcar algo no Google): busca de novo na hora.
    const aoVoltar = () => {
      if (document.visibilityState !== 'visible') return;
      for (const p of PROVEDORES_AGENDA) guardados.delete(`${p}|${chave}`);
      void buscar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    const aoCancelar = (id: string) => setItens((l) => l.filter((x) => x.id !== id));
    ouvintesCancelados.add(aoCancelar);
    return () => {
      vivo = false;
      ouvintesCancelados.delete(aoCancelar);
      window.clearInterval(i);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [chave, de, ate, conectadas]);
  return itens;
}

/** A última leitura das outras agendas de cada conta, para a psicóloga conferir o que o app enxerga. */
export type LeituraAgendas = {
  quando: number;
  de: string;
  ate: string;
  agendas: string[];
  total: number;
};
let leituras: Readonly<Partial<Record<Provedor, LeituraAgendas>>> = {};
const ouvintesLeitura = new Set<() => void>();
function mudarLeitura(p: Provedor, l: LeituraAgendas) {
  leituras = { ...leituras, [p]: l };
  for (const o of ouvintesLeitura) o();
}
export const useLeituraAgendas = (p: Provedor) =>
  useSyncExternalStore(
    (o) => {
      ouvintesLeitura.add(o);
      return () => ouvintesLeitura.delete(o);
    },
    () => leituras[p] ?? null,
  );

// ─── Cancelar um compromisso do Google Agenda ou do Outlook (pedido do Bruno, 31/10) ──────────

/** O Google ainda não deu ao Psixia a permissão de editar eventos: é preciso entrar de novo. */
export class SemPermissaoDeEditar extends Error {
  constructor() {
    super(
      'O Google ainda não deu ao Psixia a permissão de editar seus eventos. Entre de novo no Google e marque a caixa de ver e editar eventos.',
    );
  }
}

const ouvintesCancelados = new Set<(id: string) => void>();

/**
 * Cancela o compromisso na conta de onde veio (no repetido, só esta vez) e tira da Agenda na hora.
 * Quem a psicóloga convidou recebe o aviso de cancelamento do próprio Google ou Outlook.
 */
export async function cancelarCompromisso(c: CompromissoExterno): Promise<void> {
  const p: Provedor = c.conta === 'Google' ? 'google' : 'microsoft';
  const config = (await pedir('obterAgendasExternas', {})).find((x) => x.provedor === p);
  if (!config) throw new Error(`O ${NOME_AGENDA_EXTERNA[p]} não está mais ligado ao Psixia.`);
  const acesso = await acessoDaAgenda(config);
  if (!acesso)
    throw new Error(
      `Entre de novo no ${NOME_AGENDA_EXTERNA[p]} (Configurações › Google Agenda e Outlook) e tente outra vez.`,
    );
  if (p === 'google' && acesso.escopos !== undefined && !acesso.escopos.includes(EDITAR_EVENTOS))
    throw new SemPermissaoDeEditar();
  try {
    await calendario(p, acesso.token).cancelarCompromisso(c.agendaId, c.eventoId);
  } catch (e) {
    if (e instanceof ErroAgenda && e.status === 403 && p === 'google')
      throw /insufficient|scope/i.test(e.message)
        ? new SemPermissaoDeEditar()
        : new Error('O Google não deixou cancelar este evento (a agenda é só de leitura).');
    if (e instanceof ErroAgenda && e.status === 401) {
      esquecerAcesso('agenda', p);
      mudar(p, { tipo: 'entrar', config });
      throw new Error(`Entre de novo no ${NOME_AGENDA_EXTERNA[p]} e tente outra vez.`);
    }
    if (/Failed to fetch|NetworkError|Load failed/i.test((e as Error).message))
      throw new Error('Sem internet agora. Tente de novo daqui a pouco.');
    throw e;
  }
  for (const [chave, g] of guardados)
    guardados.set(chave, { ...g, itens: g.itens.filter((i) => i.id !== c.id) });
  for (const o of ouvintesCancelados) o(c.id);
}

/** Esquece os compromissos guardados (ao desligar ou mudar uma conta). */
export function esquecerCompromissos() {
  guardados.clear();
}
