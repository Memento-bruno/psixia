// Monitor de uso (servidor/uso.ts e apps/web/src/nuvem/usoApi.ts).
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import {
  type Banco,
  listarUsuarios,
  preparar,
  registrarAcesso,
  resumo,
} from '../../../../servidor/licencas';
import { executar } from '../../../../servidor/rotasLicenca';
import { LIMITE_WORKERS_DIA, montarPainel, nivelDe, somarUso } from '../../../../servidor/uso';
import { apiDaUrl, contarBusca } from './usoApi';

const T0 = Date.UTC(2026, 10, 15, 14);
function novoBanco(): Banco {
  const db = new DatabaseSync(':memory:');
  const b: Banco = { exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[] };
  preparar(b);
  return b;
}

describe('níveis', () => {
  it('70% atenção, 90% perigo, sem limite fica sem limite', () => {
    expect(nivelDe(69, 100)).toBe('ok');
    expect(nivelDe(70, 100)).toBe('atencao');
    expect(nivelDe(90, 100)).toBe('perigo');
    expect(nivelDe(5, null)).toBe('sem_limite');
  });
});

describe('contagem guardada no servidor', () => {
  it('soma remessas na mesma hora e limita números absurdos', () => {
    const b = novoBanco();
    somarUso(b, { agenda: { n: 10, recusadas: 1, erros: 0 }, abertura: { n: 1 } }, T0);
    somarUso(b, { agenda: { n: 5, recusadas: 0, erros: 2 }, drive: { n: 1e12 } }, T0 + 60_000);
    somarUso(b, { invento: { n: 9 }, agenda: 'x' }, T0);
    const l = b.exec('SELECT api, n, recusadas, erros FROM uso ORDER BY api');
    expect(l).toEqual([
      { api: 'abertura', n: 1, recusadas: 0, erros: 0 },
      { api: 'agenda', n: 15, recusadas: 1, erros: 2 },
      { api: 'drive', n: 20_000, recusadas: 0, erros: 0 },
    ]);
  });

  it('a ação do Durable Object grava e rejeita lixo', async () => {
    const b = novoBanco();
    expect(await executar(b, {}, 'uso-somar', { remessa: { email: { n: 3 } } }, T0)).toEqual({
      gravadas: 1,
    });
    expect(await executar(b, {}, 'uso-somar', { remessa: 'oi' }, T0)).toEqual({ gravadas: 0 });
  });
});

describe('painel', () => {
  it('sem token do Cloudflare avisa e ainda mostra o Google', async () => {
    const b = novoBanco();
    for (let i = 0; i < 40; i++)
      somarUso(b, { agenda: { n: 20_000, recusadas: i ? 0 : 3, erros: 0 } }, T0);
    const p = await montarPainel(b, {}, T0);
    expect(p.cloudflare.ligado).toBe(false);
    const ag = p.medidores.find((m) => m.id === 'g-agenda');
    expect(ag).toMatchObject({ uso: 800_000, limite: 1_000_000, nivel: 'atencao' });
    expect(p.medidores.find((m) => m.id === 'g-limite')?.uso).toBe(3);
    expect(p.ultimaRemessa).not.toBeNull();
  });

  it('com token, soma os Workers da conta (inclusive o da agenda) e mostra o nível', async () => {
    const b = novoBanco();
    const buscar = vi.fn(async (_u: unknown, init?: RequestInit) => {
      expect(JSON.stringify(init?.headers)).toContain('Bearer tk');
      return new Response(
        JSON.stringify({
          data: {
            viewer: {
              accounts: [
                {
                  workers: [
                    {
                      sum: { requests: 60_000, errors: 5 },
                      dimensions: { scriptName: 'psieasy-provas', date: '2026-11-15' },
                    },
                    {
                      sum: { requests: 35_000, errors: 0 },
                      dimensions: { scriptName: 'psixia-agenda', date: '2026-11-15' },
                    },
                    {
                      sum: { requests: 10, errors: 0 },
                      dimensions: { scriptName: 'psieasy-provas', date: '2026-11-14' },
                    },
                  ],
                  objetos: [
                    { sum: { requests: 100 }, dimensions: { scriptName: 'x', date: '2026-11-15' } },
                  ],
                  duracao: [{ sum: { duration: 1.5 }, dimensions: { date: '2026-11-15' } }],
                  armazenamento: [
                    { max: { storedBytes: 2048 }, dimensions: { date: '2026-11-15' } },
                  ],
                },
              ],
            },
          },
          errors: null,
        }),
      );
    });
    const p = await montarPainel(
      b,
      { CF_TOKEN_LEITURA: 'tk', CF_CONTA_ID: 'c' },
      T0,
      buscar as never,
    );
    const w = p.medidores.find((m) => m.id === 'cf-workers');
    expect(w).toMatchObject({ uso: 95_000, limite: LIMITE_WORKERS_DIA, nivel: 'perigo' });
    expect(w?.dias?.at(-1)?.valor).toBe(95_000);
    expect(p.cloudflare).toMatchObject({ ligado: true });
    expect(p.cloudflare.ligado && p.cloudflare.scripts[0]).toEqual({
      nome: 'psieasy-provas',
      pedidos: 60_000,
    });
    expect(p.medidores.find((m) => m.id === 'cf-erros')?.uso).toBe(5);
  });

  it('erro do Cloudflare não derruba o painel', async () => {
    const b = novoBanco();
    const buscar = vi.fn(async () => new Response('{}', { status: 403 }));
    const p = await montarPainel(
      b,
      { CF_TOKEN_LEITURA: 'tk', CF_CONTA_ID: 'c' },
      T0,
      buscar as never,
    );
    expect(p.cloudflare).toMatchObject({ ligado: true, erro: 'O Cloudflare respondeu 403.' });
    expect(p.medidores.some((m) => m.id === 'g-agenda')).toBe(true);
  });
});

describe('contador do app', () => {
  it('reconhece as APIs e ignora o resto', () => {
    expect(apiDaUrl('https://www.googleapis.com/drive/v3/files?x=1')).toBe('drive');
    expect(apiDaUrl('https://www.googleapis.com/upload/drive/v3/files')).toBe('drive');
    expect(apiDaUrl('https://www.googleapis.com/calendar/v3/calendars/x/events')).toBe('agenda');
    expect(apiDaUrl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send')).toBe('email');
    expect(apiDaUrl('https://graph.microsoft.com/v1.0/me/drive')).toBe('msgraph');
    expect(apiDaUrl('https://oauth2.googleapis.com/token')).toBeNull();
    expect(apiDaUrl('/api/google/token')).toBeNull();
  });

  it('devolve a resposta sem mexer', async () => {
    const r = new Response('oi', { status: 429 });
    const f = contarBusca((async () => r) as never);
    expect(await f('https://www.googleapis.com/drive/v3/files')).toBe(r);
    expect(await f('https://exemplo.com/')).toBe(r);
  });
});

describe('quem usa e com que frequência', () => {
  it('conta dias de uso por pessoa e as pessoas ativas', () => {
    // listarUsuarios conta a partir de "agora": fixa o relógio em T0.
    vi.useFakeTimers({ now: T0, toFake: ['Date'] });
    const b = novoBanco();
    const DIA = 86_400_000;
    for (let i = 0; i < 10; i++) {
      registrarAcesso(b, 'ana@exemplo.com', 'google', T0 - i * DIA);
      registrarAcesso(b, 'ana@exemplo.com', 'google', T0 - i * DIA + 1000); // mesmo dia não duplica
    }
    registrarAcesso(b, 'bia@exemplo.com', 'microsoft', T0 - 20 * DIA);
    registrarAcesso(b, 'cris@exemplo.com', 'google', T0 - 90 * DIA);
    const u = listarUsuarios(b, '');
    const por = (e: string) => u.find((x) => x.email === e);
    expect(por('ana@exemplo.com')).toMatchObject({ dias30: 10, dias7: 7 });
    expect(por('bia@exemplo.com')).toMatchObject({ dias30: 1, dias7: 0 });
    expect(por('cris@exemplo.com')).toMatchObject({ dias30: 0 });
    expect(por('ana@exemplo.com')?.cadastro).toBe(T0);
    const r = resumo(b, T0);
    expect(r).toMatchObject({ usuarios: 3, ativosHoje: 1, ativos7: 1, ativos30: 2 });
    vi.useRealTimers();
  });
});
