// A Agenda do Psixia copiada para o Google Agenda ou o Outlook (redesign, 2026-10-23). O app cria
// na conta da psicóloga uma agenda própria, "Psixia", e mantém lá um evento por sessão com
// horário: cria, muda e apaga para ficar igual à Agenda. Cada evento leva o id da sessão numa
// propriedade escondida; a cada rodada o app lista os eventos e compara. Assim dois aparelhos
// sincronizando ao mesmo tempo não duplicam nada (o que sobrar some na rodada seguinte).
//
// A agenda de fora NÃO é cifrada: o evento sai como "Sessão" e, se ela quiser, as iniciais do
// paciente. Nome, evolução e valor nunca saem do aparelho.
import { DURACAO_PADRAO } from '../app/agenda';
import { somarDias } from '../app/analises';
import type { AgendaExterna, TituloEvento } from '../banco/agendaExterna';
import type { PacienteLista } from '../banco/consultas';
import type { Provedor } from '../banco/protocolo';

/** A janela copiada: do último mês até seis meses à frente. */
export const DIAS_ANTES = 30;
export const DIAS_DEPOIS = 180;

/** Um horário local do consultório, `AAAA-MM-DDTHH:MM`. */
export type Local = string;

export type EventoDesejado = { sessaoId: string; inicio: Local; fim: Local; titulo: string };
export type EventoExterno = {
  id: string;
  sessaoId: string | null;
  inicio: Local;
  fim: Local;
  titulo: string;
};

/** Um compromisso das outras agendas da conta, só para ver na Agenda (nunca é gravado). */
export type CompromissoExterno = {
  id: string;
  titulo: string;
  inicio: Local;
  /** Fim exclusivo; no dia inteiro, a meia-noite do dia seguinte ao último. */
  fim: Local;
  diaInteiro: boolean;
  /** O nome da agenda de onde veio ("Trabalho", "Família"). */
  agenda: string;
  /** Marcado como "livre": não impede marcar sessão. */
  livre: boolean;
};

export type Plano = {
  criar: EventoDesejado[];
  atualizar: { id: string; evento: EventoDesejado }[];
  apagar: string[];
};

/**
 * O que fazer na agenda de fora para ela ficar igual à do Psixia. Eventos sem o id de sessão
 * (criados à mão na agenda "Psixia") ficam como estão.
 */
export function planejar(
  desejados: readonly EventoDesejado[],
  existentes: readonly EventoExterno[],
): Plano {
  const porSessao = new Map<string, EventoExterno[]>();
  for (const e of existentes) {
    if (!e.sessaoId) continue;
    const l = porSessao.get(e.sessaoId);
    if (l) l.push(e);
    else porSessao.set(e.sessaoId, [e]);
  }
  const plano: Plano = { criar: [], atualizar: [], apagar: [] };
  const vistos = new Set<string>();
  for (const d of desejados) {
    vistos.add(d.sessaoId);
    const [primeiro, ...repetidos] = porSessao.get(d.sessaoId) ?? [];
    plano.apagar.push(...repetidos.map((e) => e.id));
    if (!primeiro) plano.criar.push(d);
    else if (primeiro.inicio !== d.inicio || primeiro.fim !== d.fim || primeiro.titulo !== d.titulo)
      plano.atualizar.push({ id: primeiro.id, evento: d });
  }
  for (const [sessaoId, es] of porSessao)
    if (!vistos.has(sessaoId)) plano.apagar.push(...es.map((e) => e.id));
  return plano;
}

const doisDigitos = (n: number) => String(n).padStart(2, '0');
const paraLocal = (d: Date): Local =>
  `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
const deLocal = (l: Local) =>
  new Date(
    Number(l.slice(0, 4)),
    Number(l.slice(5, 7)) - 1,
    Number(l.slice(8, 10)),
    Number(l.slice(11, 13)),
    Number(l.slice(14, 16)),
  );

/** Soma minutos a um horário local (a sessão das 23:30 de 50 min acaba no dia seguinte). */
export const somarMinutos = (l: Local, min: number) =>
  paraLocal(new Date(deLocal(l).getTime() + min * 60_000));

/** "Ana Beatriz da Silva Lopes" → "A. B. S. L." */
export const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter((p) => p && !/^(da|de|do|das|dos|e)$/i.test(p))
    .map((p) => `${p[0]?.toUpperCase()}.`)
    .join(' ');

export const tituloDoEvento = (nome: string, titulo: TituloEvento) =>
  titulo === 'iniciais' ? `Sessão · ${iniciais(nome)}` : 'Sessão';

/** As sessões com horário dentro da janela, como eventos. */
export function eventosDesejados(
  pacientes: readonly PacienteLista[],
  config: Pick<AgendaExterna, 'titulo'>,
  hoje: string,
): EventoDesejado[] {
  const de = somarDias(hoje, -DIAS_ANTES);
  const ate = somarDias(hoje, DIAS_DEPOIS);
  const r: EventoDesejado[] = [];
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data || !s.hora_inicio || s.data < de || s.data > ate) continue;
      const inicio = `${s.data}T${s.hora_inicio}`;
      r.push({
        sessaoId: s.id,
        inicio,
        fim: somarMinutos(inicio, s.duracao_min ?? DURACAO_PADRAO),
        titulo: tituloDoEvento(p.nome, config.titulo),
      });
    }
  return r;
}

// ─── Os dois provedores ─────────────────────────────────────────────────────────────────────

const NOME_AGENDA = 'Psixia';
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

export class ErroAgenda extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
  }
}

async function chamar(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  if (!r.ok && r.status !== 404 && r.status !== 410) {
    let detalhe = '';
    try {
      const j = (await r.json()) as { error?: { message?: string } };
      detalhe = j.error?.message ?? '';
    } catch {}
    throw new ErroAgenda(detalhe || `A agenda respondeu ${r.status}.`, r.status);
  }
  return r;
}

export type Calendario = {
  /** A agenda "Psixia": a guardada, se ainda existir, ou uma nova. */
  garantir(id: string | null): Promise<string>;
  listar(id: string, de: Local, ate: Local): Promise<EventoExterno[]>;
  criar(id: string, e: EventoDesejado): Promise<void>;
  atualizar(id: string, eventoId: string, e: EventoDesejado): Promise<void>;
  apagar(id: string, eventoId: string): Promise<void>;
  /** Os compromissos de todas as outras agendas da conta (menos a "Psixia"), e quais foram lidas. */
  compromissos(
    de: Local,
    ate: Local,
    psixiaId: string | null,
  ): Promise<{ agendas: string[]; itens: CompromissoExterno[] }>;
};

const GOOGLE = 'https://www.googleapis.com/calendar/v3';

/** O nome que a pessoa vê na lista de agendas do Google ou do Outlook. */
const NOME_DA_AGENDA = (a: {
  id: string;
  summary?: string;
  summaryOverride?: string;
  name?: string;
}) => a.summaryOverride ?? a.summary ?? a.name ?? a.id;

function google(token: string): Calendario {
  const corpo = (e: EventoDesejado) =>
    JSON.stringify({
      summary: e.titulo,
      start: { dateTime: `${e.inicio}:00`, timeZone: fuso() },
      end: { dateTime: `${e.fim}:00`, timeZone: fuso() },
      visibility: 'private',
      extendedProperties: { private: { psixia: '1', psixiaSessao: e.sessaoId } },
    });
  return {
    async garantir(id) {
      if (id) {
        const r = await chamar(token, `${GOOGLE}/calendars/${encodeURIComponent(id)}`);
        if (r.ok) return id;
      }
      const r = await chamar(token, `${GOOGLE}/calendars`, {
        method: 'POST',
        body: JSON.stringify({ summary: NOME_AGENDA, timeZone: fuso() }),
      });
      return ((await r.json()) as { id: string }).id;
    },
    async listar(id, de, ate) {
      const r: EventoExterno[] = [];
      let pagina: string | undefined;
      do {
        const u = new URL(`${GOOGLE}/calendars/${encodeURIComponent(id)}/events`);
        u.searchParams.set('timeMin', deLocal(de).toISOString());
        u.searchParams.set('timeMax', deLocal(ate).toISOString());
        u.searchParams.set('singleEvents', 'true');
        u.searchParams.set('maxResults', '2500');
        u.searchParams.set('privateExtendedProperty', 'psixia=1');
        if (pagina) u.searchParams.set('pageToken', pagina);
        const j = (await (await chamar(token, u.toString())).json()) as {
          items?: {
            id: string;
            status?: string;
            summary?: string;
            start?: { dateTime?: string };
            end?: { dateTime?: string };
            extendedProperties?: { private?: Record<string, string> };
          }[];
          nextPageToken?: string;
        };
        for (const it of j.items ?? []) {
          if (it.status === 'cancelled' || !it.start?.dateTime || !it.end?.dateTime) continue;
          r.push({
            id: it.id,
            sessaoId: it.extendedProperties?.private?.psixiaSessao ?? null,
            inicio: paraLocal(new Date(it.start.dateTime)),
            fim: paraLocal(new Date(it.end.dateTime)),
            titulo: it.summary ?? '',
          });
        }
        pagina = j.nextPageToken;
      } while (pagina);
      return r;
    },
    async criar(id, e) {
      await chamar(token, `${GOOGLE}/calendars/${encodeURIComponent(id)}/events`, {
        method: 'POST',
        body: corpo(e),
      });
    },
    async atualizar(id, eventoId, e) {
      await chamar(
        token,
        `${GOOGLE}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventoId)}`,
        { method: 'PATCH', body: corpo(e) },
      );
    },
    async apagar(id, eventoId) {
      await chamar(
        token,
        `${GOOGLE}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventoId)}`,
        { method: 'DELETE' },
      );
    },
    async compromissos(de, ate, psixiaId) {
      const lista = (await (
        await chamar(token, `${GOOGLE}/users/me/calendarList?minAccessRole=reader`)
      ).json()) as {
        items?: { id: string; summary?: string; summaryOverride?: string; hidden?: boolean }[];
      };
      const agendas = (lista.items ?? []).filter((a) => a.id !== psixiaId && !a.hidden);
      const porAgenda = await Promise.all(
        agendas.map(async (a) => {
          const r: CompromissoExterno[] = [];
          let pagina: string | undefined;
          do {
            const u = new URL(`${GOOGLE}/calendars/${encodeURIComponent(a.id)}/events`);
            u.searchParams.set('timeMin', deLocal(de).toISOString());
            u.searchParams.set('timeMax', deLocal(ate).toISOString());
            u.searchParams.set('singleEvents', 'true');
            u.searchParams.set('maxResults', '2500');
            if (pagina) u.searchParams.set('pageToken', pagina);
            const resp = await chamar(token, u.toString());
            if (!resp.ok) break;
            const j = (await resp.json()) as {
              items?: {
                id: string;
                status?: string;
                summary?: string;
                transparency?: string;
                start?: { dateTime?: string; date?: string };
                end?: { dateTime?: string; date?: string };
                attendees?: { self?: boolean; responseStatus?: string }[];
                extendedProperties?: { private?: Record<string, string> };
              }[];
              nextPageToken?: string;
            };
            for (const it of j.items ?? []) {
              if (it.status === 'cancelled' || it.extendedProperties?.private?.psixia) continue;
              if (it.attendees?.some((x) => x.self && x.responseStatus === 'declined')) continue;
              const diaInteiro = !it.start?.dateTime;
              const ini = it.start?.dateTime ?? it.start?.date;
              const fim = it.end?.dateTime ?? it.end?.date;
              if (!ini || !fim) continue;
              r.push({
                id: `${a.id}/${it.id}`,
                titulo: it.summary ?? 'Ocupado',
                inicio: diaInteiro ? `${ini}T00:00` : paraLocal(new Date(ini)),
                fim: diaInteiro ? `${fim}T00:00` : paraLocal(new Date(fim)),
                diaInteiro,
                agenda: a.summaryOverride ?? a.summary ?? 'Google Agenda',
                livre: it.transparency === 'transparent',
              });
            }
            pagina = j.nextPageToken;
          } while (pagina);
          return r;
        }),
      );
      return { agendas: agendas.map((a) => NOME_DA_AGENDA(a)), itens: porAgenda.flat() };
    },
  };
}

const GRAPH = 'https://graph.microsoft.com/v1.0';
/** Propriedade escondida do Outlook com o id da sessão (o GUID é só do Psixia). */
const PROPRIEDADE = 'String {7d0b6f5e-2c1a-4f3b-9e8d-5a6c4b3e2f10} Name psixiaSessao';

function microsoft(token: string): Calendario {
  const corpo = (e: EventoDesejado) =>
    JSON.stringify({
      subject: e.titulo,
      start: { dateTime: `${e.inicio}:00`, timeZone: fuso() },
      end: { dateTime: `${e.fim}:00`, timeZone: fuso() },
      sensitivity: 'private',
      showAs: 'busy',
      singleValueExtendedProperties: [{ id: PROPRIEDADE, value: e.sessaoId }],
    });
  // O Outlook devolve os horários em UTC, sem o "Z".
  const deUtc = (s: string) => paraLocal(new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`));
  return {
    async garantir(id) {
      if (id) {
        const r = await chamar(token, `${GRAPH}/me/calendars/${encodeURIComponent(id)}`);
        if (r.ok) return id;
      }
      const r = await chamar(token, `${GRAPH}/me/calendars`, {
        method: 'POST',
        body: JSON.stringify({ name: NOME_AGENDA }),
      });
      return ((await r.json()) as { id: string }).id;
    },
    async listar(id, de, ate) {
      const r: EventoExterno[] = [];
      const u = new URL(`${GRAPH}/me/calendars/${encodeURIComponent(id)}/calendarView`);
      u.searchParams.set('startDateTime', deLocal(de).toISOString());
      u.searchParams.set('endDateTime', deLocal(ate).toISOString());
      u.searchParams.set('$top', '500');
      u.searchParams.set('$select', 'id,subject,start,end');
      u.searchParams.set(
        '$expand',
        `singleValueExtendedProperties($filter=id eq '${PROPRIEDADE}')`,
      );
      let proxima: string | undefined = u.toString();
      while (proxima) {
        const j = (await (await chamar(token, proxima)).json()) as {
          value?: {
            id: string;
            subject?: string;
            start?: { dateTime?: string };
            end?: { dateTime?: string };
            singleValueExtendedProperties?: { id: string; value: string }[];
          }[];
          '@odata.nextLink'?: string;
        };
        for (const it of j.value ?? []) {
          if (!it.start?.dateTime || !it.end?.dateTime) continue;
          r.push({
            id: it.id,
            sessaoId: it.singleValueExtendedProperties?.[0]?.value ?? null,
            inicio: deUtc(it.start.dateTime),
            fim: deUtc(it.end.dateTime),
            titulo: it.subject ?? '',
          });
        }
        proxima = j['@odata.nextLink'];
      }
      return r;
    },
    async criar(id, e) {
      await chamar(token, `${GRAPH}/me/calendars/${encodeURIComponent(id)}/events`, {
        method: 'POST',
        body: corpo(e),
      });
    },
    async atualizar(_id, eventoId, e) {
      await chamar(token, `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`, {
        method: 'PATCH',
        body: corpo(e),
      });
    },
    async apagar(_id, eventoId) {
      await chamar(token, `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`, {
        method: 'DELETE',
      });
    },
    async compromissos(de, ate, psixiaId) {
      const lista = (await (
        await chamar(token, `${GRAPH}/me/calendars?$select=id,name&$top=100`)
      ).json()) as { value?: { id: string; name?: string }[] };
      const agendas = (lista.value ?? []).filter((a) => a.id !== psixiaId);
      const porAgenda = await Promise.all(
        agendas.map(async (a) => {
          const r: CompromissoExterno[] = [];
          const u = new URL(`${GRAPH}/me/calendars/${encodeURIComponent(a.id)}/calendarView`);
          u.searchParams.set('startDateTime', deLocal(de).toISOString());
          u.searchParams.set('endDateTime', deLocal(ate).toISOString());
          u.searchParams.set('$top', '500');
          u.searchParams.set('$select', 'id,subject,start,end,isAllDay,showAs,isCancelled');
          let proxima: string | undefined = u.toString();
          while (proxima) {
            const resp = await chamar(token, proxima);
            if (!resp.ok) break;
            const j = (await resp.json()) as {
              value?: {
                id: string;
                subject?: string;
                isAllDay?: boolean;
                isCancelled?: boolean;
                showAs?: string;
                start?: { dateTime?: string };
                end?: { dateTime?: string };
              }[];
              '@odata.nextLink'?: string;
            };
            for (const it of j.value ?? []) {
              if (it.isCancelled || !it.start?.dateTime || !it.end?.dateTime) continue;
              // O dia inteiro vem como meia-noite a meia-noite: vale a data, sem fuso.
              const diaInteiro = !!it.isAllDay;
              r.push({
                id: `${a.id}/${it.id}`,
                titulo: it.subject || 'Ocupado',
                inicio: diaInteiro
                  ? `${it.start.dateTime.slice(0, 10)}T00:00`
                  : deUtc(it.start.dateTime),
                fim: diaInteiro ? `${it.end.dateTime.slice(0, 10)}T00:00` : deUtc(it.end.dateTime),
                diaInteiro,
                agenda: a.name ?? 'Outlook',
                livre: it.showAs === 'free',
              });
            }
            proxima = j['@odata.nextLink'];
          }
          return r;
        }),
      );
      return { agendas: agendas.map((a) => NOME_DA_AGENDA(a)), itens: porAgenda.flat() };
    },
  };
}

export const calendario = (provedor: Provedor, token: string): Calendario =>
  provedor === 'google' ? google(token) : microsoft(token);

export const NOME_AGENDA_EXTERNA: Record<Provedor, string> = {
  google: 'Google Agenda',
  microsoft: 'Outlook',
};

/** Faz as mudanças do plano, poucas por vez (as agendas limitam pedidos por segundo). */
export async function aplicar(
  cal: Calendario,
  id: string,
  plano: Plano,
  aoAndar?: (feitos: number, total: number) => void,
): Promise<void> {
  const tarefas: (() => Promise<void>)[] = [
    ...plano.apagar.map((e) => () => cal.apagar(id, e)),
    ...plano.atualizar.map((a) => () => cal.atualizar(id, a.id, a.evento)),
    ...plano.criar.map((e) => () => cal.criar(id, e)),
  ];
  let feitos = 0;
  let proxima = 0;
  const trabalhador = async () => {
    while (proxima < tarefas.length) {
      const t = tarefas[proxima++];
      await t?.();
      feitos++;
      aoAndar?.(feitos, tarefas.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, tarefas.length) }, trabalhador));
}
