// A Agenda do Psixia copiada para o Google Agenda ou o Outlook (redesign, 2026-10-23). O app cria
// na conta da psicóloga uma agenda própria, "Psixia", e mantém lá um evento por sessão com
// horário: cria, muda e apaga para ficar igual à Agenda. Cada evento leva o id da sessão numa
// propriedade escondida; a cada rodada o app lista os eventos e compara. Assim dois aparelhos
// sincronizando ao mesmo tempo não duplicam nada (o que sobrar some na rodada seguinte).
//
// A agenda de fora NÃO é cifrada: o evento sai como "Sessão" e, se ela quiser, as iniciais do
// paciente. Nome, evolução e valor nunca saem do aparelho.
//
// Sessão online (pedido do Bruno, 2026-10-29): no Google, o evento pede um link do Meet e, se a
// psicóloga marcar o convite, leva o e-mail do paciente como convidado. Quem manda o e-mail com o
// link é o próprio Google, da conta dela, de graça. O Outlook continua só com a cópia ("Sessão").
import { DURACAO_PADRAO } from '../app/agenda';
import { somarDias } from '../app/analises';
import type { AgendaExterna, TituloEvento } from '../banco/agendaExterna';
import type { PacienteLista } from '../banco/consultas';
import type { Provedor } from '../banco/protocolo';
import { contarBusca } from './usoApi';

/** A janela copiada: do último mês até seis meses à frente. */
export const DIAS_ANTES = 30;
export const DIAS_DEPOIS = 180;

/** Um horário local do consultório, `AAAA-MM-DDTHH:MM`. */
export type Local = string;

export type EventoDesejado = {
  sessaoId: string;
  inicio: Local;
  fim: Local;
  titulo: string;
  /** O texto do evento (o paciente convidado lê). Vazio na sessão presencial. */
  descricao?: string;
  /** Pede ao Google um link do Meet (só no Google). */
  meet?: boolean;
  /** O e-mail do paciente convidado (só no Google). */
  convidado?: string | null;
};
export type EventoExterno = {
  id: string;
  sessaoId: string | null;
  inicio: Local;
  fim: Local;
  titulo: string;
  descricao?: string;
  /** O link do Meet do evento, quando tem. */
  link?: string | null;
  convidados?: string[];
};

/** Um compromisso das outras agendas da conta, só para ver na Agenda (nunca é gravado). */
export type CompromissoExterno = {
  id: string;
  titulo: string;
  inicio: Local;
  /** Fim exclusivo; no dia inteiro, a meia-noite do dia seguinte ao último. */
  fim: Local;
  diaInteiro: boolean;
  /** A conta de onde veio, à vista na Agenda (pedido do Bruno, 30/10). */
  conta: 'Google' | 'Outlook';
  /** O nome da agenda de onde veio ("Trabalho", "Família"). */
  agenda: string;
  /** Marcado como "livre": não impede marcar sessão. */
  livre: boolean;
  /** A agenda e o evento lá dentro, para cancelar (pedido do Bruno, 31/10). */
  agendaId: string;
  eventoId: string;
  /** A agenda deixa a psicóloga mudar (não é feriados, aniversários ou agenda só de leitura). */
  podeCancelar: boolean;
  /**
   * Grupo F (06/11): os convidados (sem a própria psicóloga), para "Transformar em sessão" achar o
   * paciente pelo e-mail. Quem marca pela página de agendamento entra como convidado.
   */
  convidados?: { email: string; nome: string | null }[];
};

/** Os convidados de um evento, sem a dona da agenda nem o organizador. */
export function convidadosDe(
  lista: readonly {
    email?: string;
    displayName?: string;
    self?: boolean;
    organizer?: boolean;
    emailAddress?: { address?: string; name?: string };
  }[] = [],
): { email: string; nome: string | null }[] {
  return lista
    .filter((x) => !x.self && !x.organizer)
    .map((x) => ({
      email: (x.email ?? x.emailAddress?.address ?? '').trim().toLowerCase(),
      nome: (x.displayName ?? x.emailAddress?.name ?? '').trim() || null,
    }))
    .filter((x) => x.email.includes('@'));
}

export type Plano = {
  criar: EventoDesejado[];
  /** `reuniao`: o Meet precisa ser criado (`true`) ou tirado (`false`); sem ele, fica como está. */
  atualizar: { id: string; evento: EventoDesejado; reuniao?: boolean }[];
  apagar: string[];
  /** Os links do Meet que já existem, para o app guardar na sessão. */
  links: { sessaoId: string; link: string }[];
};

const convidadosIguais = (d: EventoDesejado, e: EventoExterno) =>
  (e.convidados ?? []).map((c) => c.toLowerCase()).join(',') ===
  (d.convidado ? d.convidado.toLowerCase() : '');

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
  const plano: Plano = { criar: [], atualizar: [], apagar: [], links: [] };
  const vistos = new Set<string>();
  for (const d of desejados) {
    vistos.add(d.sessaoId);
    // Repetido (dois aparelhos ao mesmo tempo): fica o que já tem o Meet.
    const [primeiro, ...repetidos] = [...(porSessao.get(d.sessaoId) ?? [])].sort(
      (a, b) => Number(!!b.link) - Number(!!a.link),
    );
    plano.apagar.push(...repetidos.map((e) => e.id));
    if (!primeiro) {
      plano.criar.push(d);
      continue;
    }
    const reuniao = !!d.meet !== !!primeiro.link ? !!d.meet : undefined;
    if (d.meet && primeiro.link) plano.links.push({ sessaoId: d.sessaoId, link: primeiro.link });
    if (
      primeiro.inicio !== d.inicio ||
      primeiro.fim !== d.fim ||
      primeiro.titulo !== d.titulo ||
      (primeiro.descricao ?? '') !== (d.descricao ?? '') ||
      !convidadosIguais(d, primeiro) ||
      reuniao !== undefined
    )
      plano.atualizar.push({
        id: primeiro.id,
        evento: d,
        ...(reuniao !== undefined ? { reuniao } : {}),
      });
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

export const tituloDoEvento = (nome: string, titulo: TituloEvento, online = false) => {
  const base = online ? 'Sessão online' : 'Sessão';
  return titulo === 'iniciais' ? `${base} · ${iniciais(nome)}` : base;
};

const MEET = /^https:\/\/meet\.google\.com\//;

/** O texto do evento de uma sessão online, que o paciente convidado lê no convite. */
export function descricaoOnline(link: string | null | undefined): string {
  return link && !MEET.test(link)
    ? `Sessão online. Link da chamada: ${link}`
    : 'Sessão online. Entre pelo link do Google Meet deste convite no horário marcado.';
}

/** As sessões com horário dentro da janela, como eventos. */
export function eventosDesejados(
  pacientes: readonly PacienteLista[],
  config: Pick<AgendaExterna, 'titulo'> & { provedor?: Provedor },
  hoje: string,
): EventoDesejado[] {
  // O Meet e o convite saem só pelo Google (com as duas contas ligadas, o paciente não recebe dois).
  const google = config.provedor === 'google';
  const de = somarDias(hoje, -DIAS_ANTES);
  const ate = somarDias(hoje, DIAS_DEPOIS);
  const r: EventoDesejado[] = [];
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data || !s.hora_inicio || s.data < de || s.data > ate) continue;
      const inicio = `${s.data}T${s.hora_inicio}`;
      const online = !!s.online;
      const e: EventoDesejado = {
        sessaoId: s.id,
        inicio,
        fim: somarMinutos(inicio, s.duracao_min ?? DURACAO_PADRAO),
        titulo: tituloDoEvento(p.nome, config.titulo, online),
      };
      if (online && google) {
        // Link colado à mão (Zoom, a sala fixa dela): o Google não cria outro.
        e.meet = !s.link_reuniao || MEET.test(s.link_reuniao);
        e.descricao = descricaoOnline(s.link_reuniao);
        e.convidado = s.convite_email ?? null;
      }
      r.push(e);
    }
  return r;
}

// ─── Os dois provedores ─────────────────────────────────────────────────────────────────────

const NOME_AGENDA = 'Psixia';
/** Nomes que a agenda teve por pouco tempo (o app se chamou Solaf em 17/11/2026): renomeada ao achar. */
const NOMES_ANTIGOS_AGENDA = ['Solaf'];
const fuso = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

export class ErroAgenda extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
  }
}

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Tentativas extras quando o Google/Outlook pede para esperar (429 ou 503, ex.: MailboxConcurrency). */
const TENTATIVAS_EXTRAS = 3;

async function chamar(
  token: string,
  url: string,
  init: RequestInit = {},
  tentativa = 0,
): Promise<Response> {
  const r = await contarBusca()(url, {
    // As respostas trazem iniciais de pacientes, convidados e links do Meet: nada disso pode ficar
    // no cache do navegador, que vai para o disco e o "Sair e limpar" não alcança.
    cache: 'no-store',
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  if ((r.status === 429 || r.status === 503) && tentativa < TENTATIVAS_EXTRAS) {
    const pedido = Number(r.headers.get('Retry-After'));
    const ms = Number.isFinite(pedido) && pedido > 0 ? pedido * 1000 : 1000 * 2 ** tentativa;
    await espera(Math.min(ms, 10_000));
    return chamar(token, url, init, tentativa + 1);
  }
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
  /** Devolve o link do Meet, quando o Google já criou. */
  criar(id: string, e: EventoDesejado): Promise<string | null>;
  atualizar(
    id: string,
    eventoId: string,
    e: EventoDesejado,
    reuniao?: boolean,
  ): Promise<string | null>;
  apagar(id: string, eventoId: string): Promise<void>;
  /** Os compromissos de todas as outras agendas da conta (menos a "Psixia"), e quais foram lidas. */
  compromissos(
    de: Local,
    ate: Local,
    psixiaId: string | null,
  ): Promise<{ agendas: string[]; itens: CompromissoExterno[] }>;
  /**
   * Cancela um compromisso das outras agendas (pedido do Bruno, 31/10). No repetido, só esta vez.
   * Quem foi convidado pela psicóloga recebe o aviso de cancelamento.
   */
  cancelarCompromisso(agendaId: string, eventoId: string): Promise<void>;
  /**
   * Muda o horário de um compromisso das outras agendas, arrastado na Agenda (pedido do Bruno,
   * 02/11). No repetido, só esta vez. Quem foi convidado recebe o aviso do novo horário.
   */
  moverCompromisso(agendaId: string, eventoId: string, inicio: Local, fim: Local): Promise<void>;
};

const GOOGLE = 'https://www.googleapis.com/calendar/v3';

/** O nome que a pessoa vê na lista de agendas do Google ou do Outlook. */
const NOME_DA_AGENDA = (a: {
  id: string;
  summary?: string;
  summaryOverride?: string;
  name?: string;
}) => a.summaryOverride ?? a.summary ?? a.name ?? a.id;

type EventoGoogle = { hangoutLink?: string };

function google(token: string): Calendario {
  const corpo = (e: EventoDesejado, reuniao?: boolean) =>
    JSON.stringify({
      summary: e.titulo,
      description: e.descricao ?? '',
      start: { dateTime: `${e.inicio}:00`, timeZone: fuso() },
      end: { dateTime: `${e.fim}:00`, timeZone: fuso() },
      visibility: 'private',
      attendees: e.convidado ? [{ email: e.convidado }] : [],
      // O paciente convidado não pode chamar outras pessoas nem ver quem mais foi chamado.
      guestsCanInviteOthers: false,
      guestsCanSeeOtherGuests: false,
      ...(reuniao === true
        ? {
            conferenceData: {
              createRequest: {
                requestId: `psixia-${e.sessaoId}-${Date.now()}`,
                conferenceSolutionKey: { type: 'hangoutsMeet' },
              },
            },
          }
        : reuniao === false
          ? { conferenceData: null }
          : {}),
      extendedProperties: { private: { psixia: '1', psixiaSessao: e.sessaoId } },
    });
  // conferenceDataVersion: o Google só cria o Meet com ela. sendUpdates: o convidado recebe o
  // convite, a mudança de horário e o cancelamento por e-mail (sem convidado, nada é enviado).
  const comAvisos = (url: string) => `${url}?conferenceDataVersion=1&sendUpdates=all`;
  const link = async (r: Response) =>
    r.ok ? (((await r.json()) as EventoGoogle).hangoutLink ?? null) : null;
  return {
    async garantir(id) {
      // Agenda com o nome de 17/11 (Solaf): volta a se chamar Psixia. Se falhar, segue como está.
      const renomear = async (achada: string) => {
        await chamar(token, `${GOOGLE}/calendars/${encodeURIComponent(achada)}`, {
          method: 'PATCH',
          body: JSON.stringify({ summary: NOME_AGENDA }),
        }).catch(() => undefined);
      };
      if (id) {
        const r = await chamar(token, `${GOOGLE}/calendars/${encodeURIComponent(id)}`);
        if (r.ok) {
          const atual = (await r.json().catch(() => ({}))) as { summary?: string };
          if (atual.summary && NOMES_ANTIGOS_AGENDA.includes(atual.summary)) await renomear(id);
          return id;
        }
      }
      // Religada depois de desligar: reaproveita a "Psixia" (ou a "Solaf" de 17/11) que ficou na
      // conta, em vez de outra.
      const lista = (await (
        await chamar(token, `${GOOGLE}/users/me/calendarList?minAccessRole=owner`)
      ).json()) as { items?: { id: string; summary?: string }[] };
      const existente =
        lista.items?.find((a) => a.summary === NOME_AGENDA) ??
        lista.items?.find((a) => a.summary && NOMES_ANTIGOS_AGENDA.includes(a.summary));
      if (existente) {
        if (existente.summary !== NOME_AGENDA) await renomear(existente.id);
        return existente.id;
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
            description?: string;
            hangoutLink?: string;
            attendees?: { email?: string; organizer?: boolean; self?: boolean }[];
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
            descricao: it.description ?? '',
            link: it.hangoutLink ?? null,
            convidados: (it.attendees ?? [])
              .filter((a) => a.email && !a.organizer && !a.self)
              .map((a) => a.email as string),
          });
        }
        pagina = j.nextPageToken;
      } while (pagina);
      return r;
    },
    async criar(id, e) {
      return link(
        await chamar(token, comAvisos(`${GOOGLE}/calendars/${encodeURIComponent(id)}/events`), {
          method: 'POST',
          body: corpo(e, e.meet || undefined),
        }),
      );
    },
    async atualizar(id, eventoId, e, reuniao) {
      return link(
        await chamar(
          token,
          comAvisos(
            `${GOOGLE}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventoId)}`,
          ),
          { method: 'PATCH', body: corpo(e, reuniao) },
        ),
      );
    },
    async apagar(id, eventoId) {
      await chamar(
        token,
        comAvisos(
          `${GOOGLE}/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventoId)}`,
        ),
        { method: 'DELETE' },
      );
    },
    async compromissos(de, ate, psixiaId) {
      const lista = (await (
        await chamar(
          token,
          `${GOOGLE}/users/me/calendarList?minAccessRole=reader&fields=items(id,summary,summaryOverride,hidden,accessRole)`,
        )
      ).json()) as {
        items?: {
          id: string;
          summary?: string;
          summaryOverride?: string;
          hidden?: boolean;
          accessRole?: string;
        }[];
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
            // Só os campos que a Agenda usa: a resposta fica bem menor (menos dados trafegando).
            u.searchParams.set(
              'fields',
              'items(id,status,summary,transparency,start,end,attendees(email,displayName,self,organizer,responseStatus),extendedProperties/private),nextPageToken',
            );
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
                attendees?: {
                  email?: string;
                  displayName?: string;
                  self?: boolean;
                  organizer?: boolean;
                  responseStatus?: string;
                }[];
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
                conta: 'Google',
                agenda: a.summaryOverride ?? a.summary ?? 'Google Agenda',
                livre: it.transparency === 'transparent',
                agendaId: a.id,
                eventoId: it.id,
                podeCancelar: a.accessRole === 'owner' || a.accessRole === 'writer',
                convidados: convidadosDe(it.attendees),
              });
            }
            pagina = j.nextPageToken;
          } while (pagina);
          return r;
        }),
      );
      return { agendas: agendas.map((a) => NOME_DA_AGENDA(a)), itens: porAgenda.flat() };
    },
    async cancelarCompromisso(agendaId, eventoId) {
      // Precisa da permissão de editar eventos (calendar.events); sem ela, o Google responde 403.
      await chamar(
        token,
        `${GOOGLE}/calendars/${encodeURIComponent(agendaId)}/events/${encodeURIComponent(eventoId)}?sendUpdates=all`,
        { method: 'DELETE' },
      );
    },
    async moverCompromisso(agendaId, eventoId, inicio, fim) {
      await chamar(
        token,
        `${GOOGLE}/calendars/${encodeURIComponent(agendaId)}/events/${encodeURIComponent(eventoId)}?sendUpdates=all`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            start: { dateTime: `${inicio}:00`, timeZone: fuso() },
            end: { dateTime: `${fim}:00`, timeZone: fuso() },
          }),
        },
      );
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
      // Agenda com o nome de 17/11 (Solaf): volta a se chamar Psixia. Se falhar, segue como está.
      const renomear = async (achada: string) => {
        await chamar(token, `${GRAPH}/me/calendars/${encodeURIComponent(achada)}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: NOME_AGENDA }),
        }).catch(() => undefined);
      };
      if (id) {
        const r = await chamar(token, `${GRAPH}/me/calendars/${encodeURIComponent(id)}`);
        if (r.ok) {
          const atual = (await r.json().catch(() => ({}))) as { name?: string };
          if (atual.name && NOMES_ANTIGOS_AGENDA.includes(atual.name)) await renomear(id);
          return id;
        }
      }
      // Religada depois de desligar: o Outlook não aceita outra agenda com o mesmo nome (Bruno,
      // 30/10), então reaproveita a "Psixia" (ou a "Solaf" de 17/11) que ficou na conta.
      const lista = (await (
        await chamar(token, `${GRAPH}/me/calendars?$select=id,name&$top=100`)
      ).json()) as { value?: { id: string; name?: string }[] };
      const existente =
        lista.value?.find((a) => a.name === NOME_AGENDA) ??
        lista.value?.find((a) => a.name && NOMES_ANTIGOS_AGENDA.includes(a.name));
      if (existente) {
        if (existente.name !== NOME_AGENDA) await renomear(existente.id);
        return existente.id;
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
      return null;
    },
    async atualizar(_id, eventoId, e) {
      await chamar(token, `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`, {
        method: 'PATCH',
        body: corpo(e),
      });
      return null;
    },
    async apagar(_id, eventoId) {
      await chamar(token, `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`, {
        method: 'DELETE',
      });
    },
    async compromissos(de, ate, psixiaId) {
      const lista = (await (
        await chamar(token, `${GRAPH}/me/calendars?$select=id,name,canEdit&$top=100`)
      ).json()) as { value?: { id: string; name?: string; canEdit?: boolean }[] };
      const agendas = (lista.value ?? []).filter((a) => a.id !== psixiaId);
      // Uma agenda por vez: o Outlook recusa muitas leituras juntas (MailboxConcurrency, limite 4).
      const porAgenda: CompromissoExterno[][] = [];
      for (const a of agendas) {
        porAgenda.push(
          await (async () => {
            const r: CompromissoExterno[] = [];
            const u = new URL(`${GRAPH}/me/calendars/${encodeURIComponent(a.id)}/calendarView`);
            u.searchParams.set('startDateTime', deLocal(de).toISOString());
            u.searchParams.set('endDateTime', deLocal(ate).toISOString());
            u.searchParams.set('$top', '500');
            u.searchParams.set(
              '$select',
              'id,subject,start,end,isAllDay,showAs,isCancelled,attendees',
            );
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
                  attendees?: { emailAddress?: { address?: string; name?: string } }[];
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
                  fim: diaInteiro
                    ? `${it.end.dateTime.slice(0, 10)}T00:00`
                    : deUtc(it.end.dateTime),
                  diaInteiro,
                  conta: 'Outlook',
                  agenda: a.name ?? 'Outlook',
                  livre: it.showAs === 'free',
                  agendaId: a.id,
                  eventoId: it.id,
                  podeCancelar: a.canEdit !== false,
                  convidados: convidadosDe(it.attendees),
                });
              }
              proxima = j['@odata.nextLink'];
            }
            return r;
          })(),
        );
      }
      return { agendas: agendas.map((a) => NOME_DA_AGENDA(a)), itens: porAgenda.flat() };
    },
    async cancelarCompromisso(_agendaId, eventoId) {
      const url = `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`;
      const ev = await chamar(token, `${url}?$select=isOrganizer,attendees`);
      if (!ev.ok) return; // Já não existe.
      const j = (await ev.json()) as { isOrganizer?: boolean; attendees?: unknown[] };
      // Reunião que ela marcou com convidados: "cancel" avisa os convidados; o resto só sai da agenda.
      if (j.isOrganizer && j.attendees?.length)
        await chamar(token, `${url}/cancel`, { method: 'POST', body: JSON.stringify({}) });
      else await chamar(token, url, { method: 'DELETE' });
    },
    async moverCompromisso(_agendaId, eventoId, inicio, fim) {
      await chamar(token, `${GRAPH}/me/events/${encodeURIComponent(eventoId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          start: { dateTime: `${inicio}:00`, timeZone: fuso() },
          end: { dateTime: `${fim}:00`, timeZone: fuso() },
        }),
      });
    },
  };
}

export const calendario = (provedor: Provedor, token: string): Calendario =>
  provedor === 'google' ? google(token) : microsoft(token);

export const NOME_AGENDA_EXTERNA: Record<Provedor, string> = {
  google: 'Google Agenda',
  microsoft: 'Outlook',
};

/**
 * Faz as mudanças do plano, poucas por vez (as agendas limitam pedidos por segundo). Devolve os
 * links do Meet das sessões online: os que já existiam e os que o Google acabou de criar.
 */
export async function aplicar(
  cal: Calendario,
  id: string,
  plano: Plano,
  aoAndar?: (feitos: number, total: number) => void,
): Promise<{ sessaoId: string; link: string }[]> {
  const links = new Map(plano.links.map((l) => [l.sessaoId, l.link]));
  const guardar = (e: EventoDesejado) => (link: string | null) => {
    if (link && e.meet) links.set(e.sessaoId, link);
  };
  const tarefas: (() => Promise<void>)[] = [
    ...plano.apagar.map((e) => () => cal.apagar(id, e)),
    ...plano.atualizar.map(
      (a) => () => cal.atualizar(id, a.id, a.evento, a.reuniao).then(guardar(a.evento)),
    ),
    ...plano.criar.map((e) => () => cal.criar(id, e).then(guardar(e))),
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
  return [...links].map(([sessaoId, link]) => ({ sessaoId, link }));
}
