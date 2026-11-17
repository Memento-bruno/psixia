// Agenda do Psixia copiada para o Google Agenda (redesign, 2026-10-23), contra uma imitação em
// memória da API do Google Calendar: cria a agenda "Psixia", um evento por sessão com horário,
// sem o nome do paciente, e acompanha as mudanças. E o caminho contrário: os compromissos das
// outras agendas da conta aparecem na Agenda do Psixia.
import { expect, type Page, test } from '@playwright/test';
import { nav, pularDigital, simularGoogle, tocarEntrarComGoogle, usarExemplo } from './apoio';

type Evento = {
  id: string;
  summary: string;
  start: { dateTime: string };
  end: { dateTime: string };
  transparency?: string;
  description?: string;
  hangoutLink?: string;
  attendees?: { email: string }[];
  conferenceData?: unknown;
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
  /** O `sendUpdates` de cada criação, mudança e apagamento (quem recebe e-mail do Google). */
  avisos: (string | null)[] = [];
  /** O Google cria o Meet quando o evento pede (`createRequest`) e o tira com `conferenceData: null`. */
  private reuniao(e: Evento) {
    const c = e.conferenceData as { createRequest?: unknown } | null | undefined;
    if (c?.createRequest) e.hangoutLink = `https://meet.google.com/abc-defg-${this.n++}`;
    else if (c === null) delete e.hangoutLink;
    delete e.conferenceData;
    return e;
  }
  atender(metodo: string, url: URL, corpo: string): { status: number; json?: unknown } {
    const p = url.pathname.replace('/calendar/v3', '');
    if (metodo === 'GET' && p === '/users/me/calendarList')
      return {
        status: 200,
        json: {
          items: [...this.agendas.keys()].map((id) => ({
            id,
            summary: id === 'pessoal@gmail.com' ? 'Pessoal' : 'Psixia',
            accessRole: 'owner',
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
    if (metodo !== 'GET') this.avisos.push(url.searchParams.get('sendUpdates'));
    if (metodo === 'POST') {
      const e = this.reuniao({ ...JSON.parse(corpo), id: `ev${this.n++}` } as Evento);
      agenda.set(e.id, e);
      return { status: 200, json: e };
    }
    if (!eventoId || !agenda.has(eventoId)) return { status: 404 };
    if (metodo === 'PATCH') {
      agenda.set(
        eventoId,
        this.reuniao({ ...(agenda.get(eventoId) as Evento), ...JSON.parse(corpo) }),
      );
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

async function simular(page: Page, falsa: GoogleAgendaFalsa, token = 'token-agenda') {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': '*',
  };
  await page.context().route('https://accounts.google.com/**', (route) => {
    const u = new URL(route.request().url());
    expect(u.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
    );
    const volta = `${u.searchParams.get('redirect_uri')}#access_token=token-agenda&token_type=Bearer&expires_in=3599&state=${u.searchParams.get('state')}`;
    return route.fulfill({ status: 302, headers: { Location: volta } });
  });
  await page.context().route('https://www.googleapis.com/calendar/**', (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    expect(req.headers().authorization).toBe(`Bearer ${token}`);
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
  // Começa só com "Sessão" (06/11): nada do paciente vai para a agenda de fora sem ela escolher.
  for (const e of antes) expect(e.summary).toBe('Sessão');

  // Os compromissos da agenda pessoal aparecem na Agenda do Psixia; o marcado como livre também,
  // sem as listras de ocupado.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await expect(page.getByLabel(/ocupado: Dentista \(Google · Pessoal\)/)).toBeVisible();
  await expect(page.getByLabel(/livre: Lembrete livre \(Google · Pessoal\)/)).toBeVisible();

  // Uma sessão nova na Agenda aparece lá sozinha.
  await page.getByRole('main').getByRole('button', { name: 'Nova sessão', exact: true }).click();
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

  // Com as iniciais, se ela escolher: todos os eventos mudam, e o nome nunca vai.
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  await expect(page.getByRole('radio', { name: 'Só “Sessão”' })).toBeChecked();
  await page.getByRole('radio', { name: 'Sessão · iniciais' }).click();
  await expect
    .poll(
      () =>
        falsa
          .eventos()
          .filter((e) => e.extendedProperties?.private?.psixia)
          .every((e) => /^Sessão · ([A-Z]\. ?)+$/.test(e.summary)),
      { timeout: 20_000 },
    )
    .toBe(true);
  expect(falsa.eventos().some((e) => e.summary === 'Sessão · A. B. L.')).toBe(true);
  expect(falsa.eventos().filter((e) => e.extendedProperties?.private?.psixia)).toHaveLength(
    antes.length + 1,
  );
  expect(falsa.agendas.size).toBe(2);
});

// Entrar pela conta já liga a agenda (pedido do Bruno), mas só com "Sessão" e um aviso de uma vez
// dizendo onde pôr as iniciais (06/11).
test('entrar pela conta com a agenda: só "Sessão" e um aviso de uma vez só', async ({ page }) => {
  const falsa = new GoogleAgendaFalsa();
  await simular(page, falsa, 'token-de-teste');
  await simularGoogle(
    page.context(),
    undefined,
    'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
  );
  await page.goto('/');
  await tocarEntrarComGoogle(page);
  await pularDigital(page, 'Pacientes');
  const aviso = page.getByRole('status').filter({ hasText: 'sem o nome do paciente' });
  await expect(aviso).toHaveText(
    'As suas sessões vão aparecer na agenda do Google como “Sessão”, sem o nome do paciente. Para mostrar as iniciais, vá em Configurações › Google Agenda e Outlook.',
  );
  await page.getByRole('button', { name: /pacientes de exemplo/ }).click();
  await expect
    .poll(() => falsa.eventos().filter((e) => e.extendedProperties?.private?.psixia).length, {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
  for (const e of falsa.eventos().filter((e) => e.extendedProperties?.private?.psixia))
    expect(e.summary).toBe('Sessão');

  // Fechou: não volta mais.
  await aviso.getByRole('button', { name: 'Fechar o aviso' }).click();
  await expect(aviso).toHaveCount(0);
  await page.reload();
  await expect(nav(page)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('sem o nome do paciente. Para mostrar')).toHaveCount(0);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  await expect(page.getByRole('radio', { name: 'Só “Sessão”' })).toBeChecked();
});

test('sessão online: o Google cria o Meet, o convite só sai marcado e o WhatsApp abre pronto', async ({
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
  await expect(page.getByRole('status').filter({ hasText: /Atualizada às/ })).toBeVisible({
    timeout: 20_000,
  });

  // Paciente INVENTADA com e-mail e celular.
  await nav(page).getByRole('link', { name: 'Pacientes' }).click();
  await page.getByRole('link', { name: 'Novo', exact: true }).click();
  await page.getByLabel('Nome completo').fill('Teresa Inventada Silva');
  await page.getByLabel('Celular (WhatsApp)').fill('(11) 98888-7777');
  await page.getByLabel('E-mail').fill('teresa@exemplo.com');
  await page.getByLabel('CPF').fill('529.982.247-25');
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name: 'Teresa Inventada Silva' })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Nova sessão', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: 'Escolher o paciente' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('teresa');
  await dialogo.getByRole('button', { name: /Teresa Inventada/ }).click();
  await page.getByLabel('Hora').fill('10:30');
  await page.getByLabel('Sessão online (por vídeo)').check();
  // O convite começa desmarcado: a psicóloga decide.
  const convite = page.getByLabel(/Enviar convite por e-mail para teresa@exemplo\.com/);
  await expect(convite).not.toBeChecked();
  await convite.check();
  await page.getByRole('button', { name: 'Registrar sessão' }).click();

  // Fica na tela da sessão: o link do Meet chega do Google e o WhatsApp abre com a mensagem.
  const link = page.getByRole('link', { name: /^https:\/\/meet\.google\.com\// });
  await expect(link).toBeVisible({ timeout: 20_000 });
  const meet = (await link.textContent()) ?? '';
  const whats = page.getByRole('link', { name: 'Avisar pelo WhatsApp' });
  await expect(whats).toHaveAttribute('href', /^https:\/\/wa\.me\/5511988887777\?text=/);
  const texto = new URL((await whats.getAttribute('href')) ?? '').searchParams.get('text') ?? '';
  expect(texto).toContain('Olá, Teresa!');
  expect(texto).toContain('às 10:30');
  expect(texto).toContain(meet);
  await expect(
    page.getByText('Convite por e-mail: o Google envia para teresa@exemplo.com.'),
  ).toBeVisible();

  const evento = falsa.eventos().find((e) => e.start.dateTime.includes('T10:30'));
  expect(evento?.summary).toBe('Sessão online');
  expect(evento?.attendees).toEqual([{ email: 'teresa@exemplo.com' }]);
  expect(evento?.hangoutLink).toBe(meet);
  expect(falsa.avisos.every((a) => a === 'all')).toBe(true);

  // Tirou o convite: o evento fica sem o paciente, o Meet continua.
  await page.getByLabel(/Enviar convite por e-mail/).uncheck();
  await page.getByRole('button', { name: 'Salvar sessão' }).click();
  await expect
    .poll(() => falsa.eventos().find((e) => e.start.dateTime.includes('T10:30'))?.attendees, {
      timeout: 20_000,
    })
    .toEqual([]);
  expect(falsa.eventos().find((e) => e.start.dateTime.includes('T10:30'))?.hangoutLink).toBe(meet);

  // Na Agenda, a sessão online tem o botão de entrar na chamada.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('radio', { name: 'Dia', exact: true }).click();
  await expect(
    page.getByRole('link', { name: 'Teresa Inventada Silva: entrar na chamada' }),
  ).toHaveAttribute('href', meet);
});

// Cancelar (pedido do Bruno, 31/10): a sessão agendada sai do Psixia e do Google; o compromisso de
// outra agenda é cancelado no Google. Sempre pergunta antes.
test('cancelar: a sessão agendada some do Google e o compromisso de fora é cancelado lá', async ({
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
  await expect(page.getByRole('status').filter({ hasText: /Atualizada às/ })).toBeVisible({
    timeout: 20_000,
  });

  // Agenda uma sessão para hoje às 06:10 e espera a cópia no Google.
  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Agendar nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('juliana');
  await dialogo.getByRole('button', { name: /Juliana Castro/ }).click();
  await dialogo.getByLabel('Data').fill(HOJE);
  await dialogo.getByLabel('Hora').fill('06:10');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pronto' }).click();
  const naHora = () => falsa.eventos().filter((e) => e.start.dateTime.includes('T06:10')).length;
  await expect.poll(naHora, { timeout: 20_000 }).toBe(1);

  // Desistiu na pergunta: nada muda.
  await page.getByRole('radio', { name: 'Dia', exact: true }).click();
  page.once('dialog', (d) => void d.dismiss());
  await page.getByRole('button', { name: 'Juliana Castro: cancelar sessão' }).first().click();
  await expect(page.getByRole('link', { name: /Juliana Castro/ }).first()).toBeVisible();

  // Confirmou: a sessão sai da Agenda e o evento sai do Google.
  let pergunta = '';
  page.once('dialog', (d) => {
    pergunta = d.message();
    void d.accept();
  });
  await page.getByRole('button', { name: 'Juliana Castro: cancelar sessão' }).first().click();
  await expect.poll(() => pergunta).toContain('O horário fica livre');
  await expect.poll(naHora, { timeout: 20_000 }).toBe(0);

  // O compromisso da agenda pessoal: abre os detalhes e cancela no Google.
  await page.getByLabel(/ocupado: Dentista \(Google · Pessoal\)/).click();
  const detalhe = page.getByRole('dialog', { name: 'Compromisso' });
  await expect(detalhe).toContainText('Dentista');
  page.once('dialog', (d) => void d.accept());
  await detalhe.getByRole('button', { name: 'Cancelar compromisso' }).click();
  await expect(detalhe).toHaveCount(0);
  await expect(page.getByLabel(/Dentista/)).toHaveCount(0);
  expect(falsa.agendas.get('pessoal@gmail.com')?.has('dentista')).toBe(false);
  expect(falsa.agendas.get('pessoal@gmail.com')?.has('lembrete')).toBe(true);
});

// Arrastar (pedido do Bruno, 02/11): a sessão muda de horário também no Google; o compromisso de
// outra agenda muda lá na conta, com aviso aos convidados.
test('arrastar: a sessão e o compromisso de fora mudam de horário no Google', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'celular-chromium', 'a grade de horários é do computador');
  const falsa = new GoogleAgendaFalsa();
  await simular(page, falsa);
  await usarExemplo(page);
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Google Agenda e Outlook/ }).click();
  const janela = page.context().waitForEvent('page');
  await page.getByRole('button', { name: 'Ligar Google Agenda' }).click();
  await (await janela).waitForEvent('close');
  await expect(page.getByRole('status').filter({ hasText: /Atualizada às/ })).toBeVisible({
    timeout: 20_000,
  });

  await nav(page).getByRole('link', { name: 'Agenda' }).click();
  await page.getByRole('main').getByRole('button', { name: 'Agendar nova sessão' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Agendar nova sessão' });
  await dialogo.getByRole('searchbox', { name: 'Buscar paciente' }).fill('juliana');
  await dialogo.getByRole('button', { name: /Juliana Castro/ }).click();
  await dialogo.getByLabel('Data').fill(HOJE);
  await dialogo.getByLabel('Hora').fill('06:10');
  await dialogo.getByRole('button', { name: 'Agendar', exact: true }).click();
  await dialogo.getByRole('button', { name: 'Pronto' }).click();
  const naHora = (h: string) =>
    falsa.eventos().filter((e) => e.start.dateTime.includes(`${HOJE}T${h}`)).length;
  await expect.poll(() => naHora('06:10'), { timeout: 20_000 }).toBe(1);
  await page.getByRole('radio', { name: 'Semana' }).click();

  const arrastar = async (alvo: ReturnType<Page['getByLabel']>, dy: number) => {
    const c = await alvo.boundingBox();
    if (!c) throw new Error('sem o bloco');
    await page.mouse.move(c.x + c.width / 2, c.y + 8);
    await page.mouse.down();
    await page.mouse.move(c.x + c.width / 2, c.y + 16);
    await page.mouse.move(c.x + c.width / 2, c.y + 8 + dy, { steps: 6 });
    await page.mouse.up();
  };

  // A sessão uma hora para baixo: 06:10 vira 07:15 (de 15 em 15 minutos) e o Google acompanha.
  await arrastar(page.getByRole('link', { name: /^06:10, Juliana Castro/ }), 52);
  await expect(page.getByRole('link', { name: /^07:15, Juliana Castro/ })).toBeVisible();
  await expect.poll(() => naHora('07:15'), { timeout: 20_000 }).toBe(1);
  expect(naHora('06:10')).toBe(0);

  // O dentista das 08:00 duas horas para baixo: muda no Google, com aviso aos convidados.
  await arrastar(page.getByLabel(/ocupado: Dentista \(Google · Pessoal\)/), 2 * 52);
  await expect(page.getByRole('status').filter({ hasText: 'movido para' })).toContainText(
    '“Dentista” movido',
  );
  const dentista = falsa.agendas.get('pessoal@gmail.com')?.get('dentista');
  expect(dentista?.start.dateTime).toBe(`${HOJE}T10:00:00`);
  expect(dentista?.end.dateTime).toBe(`${HOJE}T11:00:00`);
  expect(falsa.avisos.at(-1)).toBe('all');
  await expect(page.getByLabel(/10:00 a 11:00, ocupado: Dentista/)).toBeVisible();
});
