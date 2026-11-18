import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aplicar,
  type Calendario,
  calendario,
  descricaoOnline,
  eventosDesejados,
  iniciais,
  planejar,
  somarMinutos,
  tituloDoEvento,
} from './calendario';

const d = (sessaoId: string, inicio = '2026-10-23T14:00', titulo = 'Sessão') => ({
  sessaoId,
  inicio,
  fim: somarMinutos(inicio, 50),
  titulo,
});

describe('agenda de fora', () => {
  it('cria o que falta, atualiza o que mudou, apaga o que sumiu e as cópias repetidas', () => {
    const p = planejar(
      [d('a'), d('b', '2026-10-24T09:00'), d('c')],
      [
        { id: 'e1', ...d('a') },
        { id: 'e2', ...d('b', '2026-10-24T10:00') },
        { id: 'e3', ...d('b', '2026-10-24T10:00') },
        { id: 'e4', ...d('x') },
        {
          id: 'e5',
          sessaoId: null,
          inicio: '2026-10-23T08:00',
          fim: '2026-10-23T09:00',
          titulo: 'Almoço',
        },
      ],
    );
    expect(p.criar.map((e) => e.sessaoId)).toEqual(['c']);
    expect(p.atualizar).toEqual([{ id: 'e2', evento: d('b', '2026-10-24T09:00') }]);
    expect(p.apagar.sort()).toEqual(['e3', 'e4']);
  });

  it('nada a fazer quando já está igual', () => {
    const p = planejar([d('a')], [{ id: 'e1', ...d('a') }]);
    expect(p).toEqual({ criar: [], atualizar: [], apagar: [], links: [] });
  });

  it('a sessão perto da meia-noite acaba no dia seguinte', () => {
    expect(somarMinutos('2026-12-31T23:30', 50)).toBe('2027-01-01T00:20');
  });

  it('o título nunca leva o nome inteiro', () => {
    expect(iniciais('Ana Beatriz da Silva Lopes')).toBe('A. B. S. L.');
    expect(tituloDoEvento('Ana Beatriz Lopes', 'iniciais')).toBe('Sessão · A. B. L.');
    expect(tituloDoEvento('Ana Beatriz Lopes', 'sessao')).toBe('Sessão');
  });

  it('o título diz quando a sessão é online', () => {
    expect(tituloDoEvento('Ana Lopes', 'iniciais', true)).toBe('Sessão online · A. L.');
  });
});

describe('sessão online', () => {
  const online = (sessaoId: string) => ({
    ...d(sessaoId, '2026-10-23T14:00', 'Sessão online'),
    descricao: descricaoOnline(null),
    meet: true,
    convidado: 'ana@exemplo.com',
  });

  it('pede o Meet e o convite no evento que já existia sem eles', () => {
    const p = planejar([online('a')], [{ id: 'e1', ...d('a') }]);
    expect(p.atualizar).toEqual([{ id: 'e1', evento: online('a'), reuniao: true }]);
  });

  it('com o Meet e o convidado já no evento, só guarda o link', () => {
    const p = planejar(
      [online('a')],
      [
        {
          id: 'e1',
          ...online('a'),
          link: 'https://meet.google.com/abc',
          convidados: ['Ana@exemplo.com'],
        },
      ],
    );
    expect(p.atualizar).toEqual([]);
    expect(p.links).toEqual([{ sessaoId: 'a', link: 'https://meet.google.com/abc' }]);
  });

  it('a psicóloga desmarcou o convite: tira o convidado, mantém o Meet', () => {
    const sem = { ...online('a'), convidado: null };
    const p = planejar(
      [sem],
      [
        {
          id: 'e1',
          ...online('a'),
          link: 'https://meet.google.com/abc',
          convidados: ['ana@exemplo.com'],
        },
      ],
    );
    expect(p.atualizar).toEqual([{ id: 'e1', evento: sem }]);
  });

  it('voltou a ser presencial: tira o Meet', () => {
    const p = planejar([d('a')], [{ id: 'e1', ...d('a'), link: 'https://meet.google.com/abc' }]);
    expect(p.atualizar).toEqual([{ id: 'e1', evento: d('a'), reuniao: false }]);
  });

  it('cópias repetidas: fica a que já tem o Meet', () => {
    const p = planejar(
      [online('a')],
      [
        { id: 'sem', ...online('a') },
        {
          id: 'com',
          ...online('a'),
          link: 'https://meet.google.com/abc',
          convidados: ['ana@exemplo.com'],
        },
      ],
    );
    expect(p.apagar).toEqual(['sem']);
    expect(p.atualizar).toEqual([]);
  });

  it('o Meet e o convite saem só pelo Google; link colado à mão não pede outro Meet', () => {
    const pac = {
      id: 'p',
      codigo: 'P1',
      nome: 'Ana Lopes',
      cpf: null,
      status: 'ativo' as const,
      nascimento: null,
      alertas: [],
      sessoes: [
        {
          id: 's1',
          data: '2026-10-30',
          hora_inicio: '14:00',
          presenca: null,
          paga: null,
          valor_centavos: null,
          online: true,
          link_reuniao: null,
          convite_email: 'ana@exemplo.com',
        },
        {
          id: 's2',
          data: '2026-10-31',
          hora_inicio: '14:00',
          presenca: null,
          paga: null,
          valor_centavos: null,
          online: true,
          link_reuniao: 'https://zoom.us/j/1',
          convite_email: null,
        },
      ],
    };
    const [g1, g2] = eventosDesejados(
      [pac],
      { titulo: 'sessao', provedor: 'google' },
      '2026-10-29',
    );
    expect(g1).toMatchObject({ meet: true, convidado: 'ana@exemplo.com', titulo: 'Sessão online' });
    expect(g2).toMatchObject({ meet: false, convidado: null });
    expect(g2?.descricao).toContain('https://zoom.us/j/1');
    const [m1] = eventosDesejados([pac], { titulo: 'sessao', provedor: 'microsoft' }, '2026-10-29');
    expect(m1?.meet).toBeUndefined();
    expect(m1?.convidado).toBeUndefined();
  });

  it('devolve o link que o Google acabou de criar', async () => {
    const cal = {
      criar: async () => 'https://meet.google.com/novo',
      atualizar: async () => null,
      apagar: async () => {},
    } as unknown as Calendario;
    const links = await aplicar(cal, 'psixia', {
      criar: [online('a'), d('b')],
      atualizar: [],
      apagar: [],
      links: [{ sessaoId: 'c', link: 'https://meet.google.com/velho' }],
    });
    expect(links).toEqual([
      { sessaoId: 'c', link: 'https://meet.google.com/velho' },
      { sessaoId: 'a', link: 'https://meet.google.com/novo' },
    ]);
  });
});

describe('religar a agenda depois de desligar (Bruno, 30/10)', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** Uma conta que já tem a agenda "Psixia"; registra o que o app pediu. */
  function conta(lista: unknown) {
    const pedidos: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      pedidos.push(`${init?.method ?? 'GET'} ${url}`);
      return new Response(JSON.stringify(lista), { status: 200 });
    });
    return pedidos;
  }

  it('Outlook: reaproveita a "Psixia" que ficou na conta, sem criar outra', async () => {
    const pedidos = conta({
      value: [
        { id: 'trabalho', name: 'Trabalho' },
        { id: 'px', name: 'Psixia' },
      ],
    });
    expect(await calendario('microsoft', 't').garantir(null)).toBe('px');
    expect(pedidos.some((p) => p.startsWith('POST'))).toBe(false);
  });

  it('Google: também reaproveita, em vez de ficar com duas "Psixia"', async () => {
    const pedidos = conta({ items: [{ id: 'px@group', summary: 'Psixia' }] });
    expect(await calendario('google', 't').garantir(null)).toBe('px@group');
    expect(pedidos.some((p) => p.startsWith('POST'))).toBe(false);
  });
});

describe('Outlook pedindo para esperar (MailboxConcurrency)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('repete a leitura das agendas e não lê várias ao mesmo tempo', async () => {
    vi.useFakeTimers();
    let simultaneas = 0;
    let maxima = 0;
    let falhou = false;
    const resposta = (corpo: unknown, status = 200, cab: Record<string, string> = {}) =>
      new Response(JSON.stringify(corpo), { status, headers: cab });
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/calendarView')) {
        simultaneas++;
        maxima = Math.max(maxima, simultaneas);
        await Promise.resolve();
        simultaneas--;
        if (!falhou) {
          falhou = true;
          return resposta({ error: { message: 'MailboxConcurrency' } }, 429, {
            'Retry-After': '1',
          });
        }
        return resposta({ value: [] });
      }
      return resposta({
        value: [
          { id: 'a', name: 'A' },
          { id: 'b', name: 'B' },
          { id: 'c', name: 'C' },
        ],
      });
    });
    const p = calendario('microsoft', 't').compromissos(
      '2026-11-01T00:00',
      '2026-12-01T00:00',
      null,
    );
    await vi.advanceTimersByTimeAsync(2000);
    const r = await p;
    vi.useRealTimers();
    expect(r.agendas).toHaveLength(3);
    expect(maxima).toBe(1);
  });
});
