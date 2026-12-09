// Mantém a agenda "Psixia" do Google Agenda e do Outlook iguais à Agenda do app (redesign,
// 2026-10-23; as duas contas ao mesmo tempo desde 28/10). Roda sozinha só quando as sessões que vão
// para a agenda mudam (uma sessão nova, outro horário, outro dia) e ao abrir a Agenda do app; antes
// rodava também a cada 10 minutos, sem nada mudar (Bruno, 01/11: ficar no limite gratuito; ADR
// 0024). O acesso dura 1 hora; a renovação fica no banco cifrado e o app renova sozinho, nesta aba,
// nas outras e nos outros aparelhos.
import { hojeLocal } from '@psixia/core';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
  acessoGuardado,
  acessoValido,
  deuAgenda,
  EDITAR_EVENTOS,
  esquecerAcesso,
  guardarAcesso,
  marcarRenovacao,
  renovarGoogle,
  renovarMicrosoft,
} from '../nuvem/conta';
import {
  assinaturaDaAgenda,
  gravarUltima,
  lerUltima,
  type ModoAgenda,
  precisaRodar,
} from './agendaAssinatura';
import { somarDias } from './analises';
import { acessoDaConta } from './conta';
import { eventosDasObrigacoes } from './obrigacoesNaAgenda';
import { usePreferencias } from './preferencias';
import { useSessao } from './sessao';
import { emTutorial } from './tutorial';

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
  // Primeiro os que já estão na aba, sem renovar: o da conta por onde o Psixia entra já vale para a
  // agenda (ADR 0018), e assim o app não renova dois acessos da mesma conta a cada hora.
  const naAba = acessoGuardado('agenda', config.provedor);
  if (naAba) {
    // Logo depois do login da agenda: a renovação vai já para o banco. Antes só ia quando o acesso
    // da aba vencia (1 hora); com o bloqueio de 10 minutos, ela se perdia com a memória da aba, e
    // na hora seguinte o app pedia o login de novo (26/11).
    if (naAba.renovacao && naAba.renovacao !== config.renovacao)
      await guardarRenovacao(config, naAba.renovacao);
    return naAba;
  }
  const contaNaAba = acessoGuardado('nuvem');
  if (contaNaAba?.provedor === config.provedor && deuAgenda(contaNaAba)) return contaNaAba;
  let acesso = await acessoValido('agenda', config.provedor);
  // Nenhuma renovação da agenda no banco: o próximo login do Google pede uma ("consent").
  if (!acesso && !config.renovacao) marcarRenovacao(config.provedor, 'agenda', false);
  if (!acesso && config.renovacao) {
    try {
      acesso =
        config.provedor === 'google'
          ? await renovarGoogle(config.renovacao, 'agenda')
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
async function rodadaDe(
  config: AgendaExterna,
  pacientes: readonly PacienteLista[],
  modo: ModoAgenda,
) {
  const p = config.provedor;
  const hoje = hojeLocal();
  // Nada mudou desde a última vez que deu certo: nem fala com a conta (nem renova o acesso).
  // Os lembretes de impostos e do CRP vão junto, se a psicóloga pediu (Despesas e impostos).
  const lembretes = config.sessoes ? await eventosDasObrigacoes(hoje) : [];
  const desejados = (c: AgendaExterna) => [...eventosDesejados(pacientes, c, hoje), ...lembretes];
  const assinatura = assinaturaDaAgenda(config, [hoje, config.sessoes ? desejados(config) : []]);
  const ultima = lerUltima(p);
  if (!precisaRodar(modo, ultima, assinatura)) {
    const s = situacoes[p];
    if (s.tipo === 'desligada' || s.tipo === 'sincronizando')
      mudar(p, { tipo: 'ok', config, quando: ultima?.quando ?? Date.now(), mudancas: 0 });
    return;
  }
  gravarUltima(p, null);
  const acesso = await acessoDaAgenda(config);
  if (!acesso) return mudar(p, { tipo: 'entrar', config });
  if (!config.sessoes) {
    gravarUltima(p, { assinatura, quando: Date.now() });
    return mudar(p, { tipo: 'ok', config, quando: Date.now(), mudancas: 0 });
  }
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
    const plano = planejar(desejados(atual), existentes);
    const total = plano.criar.length + plano.atualizar.length + plano.apagar.length;
    if (total) mudar(p, { tipo: 'sincronizando', config: atual, feitos: 0, total });
    const links = await aplicar(cal, id, plano, (feitos, t) =>
      mudar(p, { tipo: 'sincronizando', config: atual, feitos, total: t }),
    );
    // O link do Meet volta para a sessão (a tela e o aviso pelo WhatsApp usam).
    if (links.length && (await pedir('guardarLinksReuniao', { links }))) aoGuardarLinks?.();
    // Com a agenda nova criada agora, o id mudou: a assinatura vale para o id novo.
    gravarUltima(p, {
      assinatura:
        id === config.calendarioId
          ? assinatura
          : assinaturaDaAgenda(atual, [hoje, desejados(atual)]),
      quando: Date.now(),
    });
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
let pendente: { pacientes: readonly PacienteLista[]; modo: ModoAgenda } | null = null;
const PESO: Record<ModoAgenda, number> = { seMudou: 0, conferir: 1, agora: 2 };

/**
 * Uma rodada em cada conta ligada. Sem acesso nesta aba, só avisa que é preciso entrar. Sem modo,
 * fala com a conta agora (o botão "Sincronizar agora" e as mudanças na configuração).
 */
export function sincronizarAgenda(
  pacientes: readonly PacienteLista[],
  modo: ModoAgenda = 'agora',
): Promise<void> {
  // Pacientes inventados do tutorial nunca vão para a agenda do Google ou do Outlook.
  if (emTutorial()) return Promise.resolve();
  if (rodando) {
    const antes = pendente?.modo;
    pendente = { pacientes, modo: antes && PESO[antes] > PESO[modo] ? antes : modo };
    return rodando;
  }
  rodando = (async () => {
    const configs = await pedir('obterAgendasExternas', {});
    for (const p of PROVEDORES_AGENDA) {
      if (!configs.some((c) => c.provedor === p)) {
        mudar(p, DESLIGADA);
        gravarUltima(p, null);
      }
    }
    await Promise.all(configs.map((c) => rodadaDe(c, pacientes, modo)));
  })().finally(() => {
    rodando = null;
    const proximos = pendente;
    pendente = null;
    if (proximos) void sincronizarAgenda(proximos.pacientes, proximos.modo);
  });
  return rodando;
}

/**
 * Fica no app aberto: sincroniza quando as sessões que vão para a agenda mudam (com uma pequena
 * espera). Sem mudança, não fala com a conta.
 */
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
    const t = window.setTimeout(() => void sincronizarAgenda(pacientes, 'seMudou'), ESPERA_MS);
    return () => window.clearTimeout(t);
  }, [pacientes, carregado]);
}

/** Na tela da Agenda: ao abrir, confere a agenda da conta (no máximo uma vez a cada 10 minutos). */
export function useConferirAgendaAoAbrir() {
  const { pacientes, carregado } = useSessao();
  const atuais = useRef(pacientes);
  atuais.current = pacientes;
  useEffect(() => {
    if (carregado) void sincronizarAgenda(atuais.current, 'conferir');
  }, [carregado]);
}

// ─── Os compromissos das outras agendas, para ver na Agenda (pedido do Bruno, 2026-10-23) ────

// Lidos ao abrir a tela e ao voltar para o app (se a última leitura tem mais de 1 minuto); com a
// tela parada, de novo a cada 15 minutos. Antes era a cada minuto: cada leitura custa uma chamada
// por agenda da conta, e isso estourava a cota do Google com muitos psicólogos (01/11).
const VALIDADE_MS = 60_000;
export const RELER_MS = 15 * 60_000;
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

/**
 * Os compromissos de todas as contas ligadas entre duas datas, fora da tela (a agenda pública, ADR
 * 0028, só usa começo, fim e se ocupa). Uma conta que não respondeu fica com o que já tinha vindo.
 */
export async function compromissosEntre(de: string, ate: string): Promise<CompromissoExterno[]> {
  const configs = (await pedir('obterAgendasExternas', {})).filter((c) => c.compromissos);
  const listas = await Promise.all(configs.map((c) => compromissosDe(c, de, ate)));
  return listas.flatMap(
    (l, i) => l ?? guardados.get(`${configs[i]?.provedor}|${de}|${ate}`)?.itens ?? [],
  );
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
    // A tela parada, com o app à vista: lê de novo de tempos em tempos.
    const i = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      for (const p of PROVEDORES_AGENDA) guardados.delete(`${p}|${chave}`);
      void buscar();
    }, RELER_MS);
    // Voltou para o app (talvez depois de marcar algo no Google): lê de novo, se a última leitura
    // não foi agora há pouco (no computador, cada clique de volta na janela é uma volta).
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void buscar();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    const aoMudar = (id: string, novo: CompromissoExterno | null) =>
      setItens((l) =>
        novo ? l.map((x) => (x.id === id ? novo : x)) : l.filter((x) => x.id !== id),
      );
    ouvintesMudados.add(aoMudar);
    return () => {
      vivo = false;
      ouvintesMudados.delete(aoMudar);
      window.clearInterval(i);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [chave, de, ate, conectadas]);
  // Grupo F (06/11): o compromisso que virou sessão sai da Agenda (a sessão já ocupa o horário).
  const { convertidos } = usePreferencias();
  return convertidos.length ? itens.filter((e) => !convertidos.includes(e.id)) : itens;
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

/** Avisa as Agendas abertas: `null` = saiu (cancelado); senão, o compromisso com o novo horário. */
const ouvintesMudados = new Set<(id: string, novo: CompromissoExterno | null) => void>();

function trocarNaMemoria(id: string, novo: CompromissoExterno | null) {
  for (const [chave, g] of guardados)
    guardados.set(chave, {
      // Mudou de horário: talvez para outra semana, que lê de novo da conta ao abrir.
      quando: novo ? 0 : g.quando,
      itens: novo
        ? g.itens.map((i) => (i.id === id ? novo : i))
        : g.itens.filter((i) => i.id !== id),
    });
  for (const o of ouvintesMudados) o(id, novo);
}

/** Abre o acesso da conta do compromisso e traduz os erros para a psicóloga. */
async function editarNaConta(
  c: CompromissoExterno,
  acao: (cal: ReturnType<typeof calendario>) => Promise<void>,
  naoDeixou: string,
): Promise<void> {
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
    await acao(calendario(p, acesso.token));
  } catch (e) {
    if (e instanceof ErroAgenda && e.status === 403 && p === 'google')
      throw /insufficient|scope/i.test(e.message)
        ? new SemPermissaoDeEditar()
        : new Error(naoDeixou);
    if (e instanceof ErroAgenda && e.status === 401) {
      esquecerAcesso('agenda', p);
      mudar(p, { tipo: 'entrar', config });
      throw new Error(`Entre de novo no ${NOME_AGENDA_EXTERNA[p]} e tente outra vez.`);
    }
    if (/Failed to fetch|NetworkError|Load failed/i.test((e as Error).message))
      throw new Error('Sem internet agora. Tente de novo daqui a pouco.');
    throw e;
  }
}

/**
 * Cancela o compromisso na conta de onde veio (no repetido, só esta vez) e tira da Agenda na hora.
 * Quem a psicóloga convidou recebe o aviso de cancelamento do próprio Google ou Outlook.
 */
export async function cancelarCompromisso(c: CompromissoExterno): Promise<void> {
  await editarNaConta(
    c,
    (cal) => cal.cancelarCompromisso(c.agendaId, c.eventoId),
    'O Google não deixou cancelar este evento (a agenda é só de leitura).',
  );
  trocarNaMemoria(c.id, null);
}

/**
 * Muda o horário do compromisso na conta de onde veio (arrastado na Agenda, pedido do Bruno,
 * 02/11) e já mostra no lugar novo. No repetido, só esta vez.
 */
export async function moverCompromisso(
  c: CompromissoExterno,
  inicio: string,
  fim: string,
): Promise<void> {
  await editarNaConta(
    c,
    (cal) => cal.moverCompromisso(c.agendaId, c.eventoId, inicio, fim),
    'O Google não deixou mudar este evento (a agenda é só de leitura).',
  );
  trocarNaMemoria(c.id, { ...c, inicio, fim });
}

/** Esquece os compromissos guardados (ao desligar ou mudar uma conta). */
export function esquecerCompromissos() {
  guardados.clear();
}
