// Agenda do Psixia copiada para o Google Agenda (redesign, 2026-10-23), contra uma imitação em
// memória da API do Google Calendar: cria a agenda "Psixia", um evento por sessão com horário,
// sem o nome do paciente, e acompanha as mudanças. E o caminho contrário: os compromissos das
// outras agendas da conta aparecem na Agenda do Psixia.
import { expect, type Page, test } from '@playwright/test';
import { nav, usarExemplo } from './apoio';

type Evento = {
  id: string;
  summary: string;
  start: { dateTime: string };
  end: { dateTime: string };
  transparency?: string;
  extendedProperties?: { private?: Record<string, string> };
};

// O "hoje" do navegador dos testes (fuso de São Paulo), não o da máquina que roda o teste.
const HOJE = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

class GoogleAgendaFalsa {
  agendas = new Map<string, Map<string, Evento>>([
    [
      'pessoal@gmail.com',
      new Map([
        [
          'dentista',
          {
            id: 'dentista',
            summary: 'Dentista',
            start: { dateTime: `${HOJE}T08:00:00` },
            end: { dateTime: `${HOJE}T09:00:00` },
          },
        ],
        [
          'lembrete',
          {
            id: 'lembrete',
            summary: 'Lembrete livre',
            start: { dateTime: `${HOJE}T12:00:00` },
            end: { dateTime: `${HOJE}T12:30:00` },
            transparency: 'transparent',
          },
        ],
      ]),
    ],
  ]);
  private n = 1;
  atender(metodo: string, url: URL, corpo: string): { status: number; json?: unknown } {
    const p = url.pathname.replace('/calendar/v3', '');
    if (metodo === 'GET' && p === '/users/me/calendarList')
      return {
        status: 200,
        json: {
          items: [...this.agendas.keys()].map((id) => ({
            id,
            summary: id === 'pessoal@gmail.com' ? 'Pessoal' : 'Psixia',
          })),
        },
      };
    if (metodo === 'POST' && p === '/calendars') {
      const id = `agenda${this.n++}@group.calendar.google.com`;
      this.agendas.set(id, new Map());
      return { status: 200, json: { id, summary: JSON.parse(corpo).summary } };
    }
    const m = p.match(/^\/calendars\/([^/]+)(?:\/events(?:\/([^/]+))?)?$/);
    const agenda = m ? this.agendas.get(decodeURIComponent(m[1] ?? '')) : undefined;
    if (!m || !agenda) return { status: 404, json: { error: { message: 'Not Found' } } };
    const eventoId = m[2] ? decodeURIComponent(m[2]) : undefined;
    if (!p.includes('/events')) return { status: 200, json: { id: m[1] } };
    if (metodo === 'GET')
      return {
        status: 200,
        json: {
          items: [...agenda.values()].filter(
            (e) =>
              !url.searchParams.has('privateExtendedProperty') ||
              e.extendedProperties?.private?.psixia === '1',
          ),
        },
      };
    if (metodo === 'POST') {
      const e = { ...JSON.parse(corpo), id: `ev${this.n++}` } as Evento;
      agenda.set(e.id, e);
      return { status: 200, json: e };
    }
    if (!eventoId || !agenda.has(eventoId)) return { status: 404 };
    if (metodo === 'PATCH') {
      agenda.set(eventoId, { ...(agenda.get(eventoId) as Evento), ...JSON.parse(corpo) });
      return { status: 200, json: agenda.get(eventoId) };
    }
    if (metodo === 'DELETE') {
      agenda.delete(eventoId);
      return { status: 204 };
    }
    return { status: 400 };
  }
  eventos() {
    return [...this.agendas.values()].flatMap((a) => [...a.values()]);
  }
}

async function simular(page: Page, falsa: GoogleAgendaFalsa) {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  await page.context().route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly',
    );
    const volta = `${u.searchParams.get('redirect_uri')}#access_token=token-agenda&token_type=Bearer&expires_in=3599&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await page.context().route('https://www.googleapis.com/calendar/**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    expect(req.headers().authorization).toBe('Bearer token-agenda');
    const r = falsa.atender(req.method(), new URL(req.url()), req.postData() ?? '');
    return route.fulfill({
      status: r.status,
      headers: { ...cors, 'Content-Type': 'application/json' },
      ...(r.json === undefined ? {} : { body: JSON.stringify(r.json) }),
    });
  });
}

test('agenda no Google: cria a agenda Psixia, copia as sessões sem o nome e acompanha mudanças', async ({
  page,
}) => {
  const falsa = new GoogleAgendaFalsa();
  await simular(page, falsa);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();

  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Ligar Google Agenda' }).click();
  await (await janela).waitForEvent('close');
  // O Outlook continua disponível para ligar junto (as duas contas ao mesmo tempo).
  await expect(page.getByRole('button', { name: /Ligar Outlook/ })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /Atualizada às/ })).toBeVisible({
    timeout: 20_000,
  });
  // A tela mostra o que o app enxerga das outras agendas.
  await expect(page.getByText(/Agenda lida: Pessoal\. \d+ compromissos? entre/)).toBeVisible();
  expect(falsa.agendas.size).toBe(2);
  const antes = falsa.eventos().filter((e) => e.extendedProperties?.private?.psixia);
  expect(antes.length).toBeGreaterThan(0);
  // Só "Sessão" e as iniciais: o nome nunca vai para a agenda de fora.
  for (const e of antes) expect(e.summary).toMatch(/^Sessão · ([A-Z]\. ?)+$/);
  expect(antes.some((e) => e.summary === 'Sessão · A. B. L.')).toBe(true);

  // Os compromissos da agenda pessoal aparecem na Agenda do Psixia; o marcado como livre também,
  // sem as listras de ocupado.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByLabel(/ocupado: Dentista \(Pessoal\)/)).toBeVisible();
  await expect(page.getByLabel(/livre: Lembrete livre \(Pessoal\)/)).toBeVisible();

  // Uma sessão nova na Agenda aparece lá sozinha.
  await page.getByRole('main').getByRole('button', { name: 'Nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Escolher o paciente' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('juliana');
  await dialogo.getByRole('button', { name: /Juliana Castro/ }).click();
  await page.getByLabel('Hora').fill('07:15');
  await page.getByRole('button', { name: 'Registrar sessão' }).click();
  await expect
    .poll(() => falsa.eventos().filter((e) => e.start.dateTime.includes('T07:15')).length, {
      timeout: 20_000,
    })
    .toBe(1);
  // A cópia da sessão não volta como compromisso de fora (a agenda Psixia fica de fora).
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByLabel(/ocupado: Sessão/)).toHaveCount(0);

  // Só "Sessão": todos os eventos mudam.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  await page.getByRole('radio', { name: 'Só “Sessão”' }).click();
  await expect
    .poll(
      () =>
        falsa
          .eventos()
          .filter((e) => e.extendedProperties?.private?.psixia)
          .every((e) => e.summary === 'Sessão'),
      { timeout: 20_000 },
    )
    .toBe(true);
  expect(falsa.eventos().filter((e) => e.extendedProperties?.private?.psixia)).toHaveLength(
    antes.length + 1,
  );
  expect(falsa.agendas.size).toBe(2);
});
