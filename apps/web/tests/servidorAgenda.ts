// O servidor da agenda pública (servidor/agenda) de verdade, para os testes de ponta a ponta: o
// SQLite do Node no lugar do Durable Object, e as rotas do Worker atrás do `route` do Playwright.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { type Banco, executar, preparar } from '../../../servidor/agenda/agendas';
import { apiPaciente, areaPaciente, login, pagina, rotear } from '../../../servidor/agenda/worker';
import { nav } from './apoio';

export const AGENDA = 'https://agenda.psixia.com.br';
/** Os arquivos estáticos da página pública (no Cloudflare, servidos sem o Worker). */
const PUBLICO = fileURLToPath(new URL('../../../servidor/agenda/publico', import.meta.url));
const TIPOS: Record<string, string> = {
  css: 'text/css; charset=utf-8',
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  woff2: 'font/woff2',
};

type Pedido = { metodo: string; caminho: string; corpo: string };

/** O servidor da agenda de verdade, num banco em memória por apelido. */
export function servidorDaAgenda(page: Page, extra: Record<string, unknown> = {}) {
  const bancos = new Map<string, { b: Banco; db: DatabaseSync }>();
  const pedidos: Pedido[] = [];
  const env = {
    // Mais o endereço deste teste, para rodar numa cópia da configuração em outra porta.
    APP_ORIGENS: [
      'http://localhost:4177',
      'http://localhost:4178',
      'http://localhost:4179',
      new URL(test.info().project.use.baseURL ?? 'http://localhost:4177').origin,
    ].join(','),
    AGENDAS: {
      idFromName: (n: string) => n,
      get: (n: unknown) => ({
        fetch: async (r: Request) => {
          let x = bancos.get(String(n));
          if (!x) {
            const db = new DatabaseSync(':memory:');
            const b: Banco = {
              exec: (q, ...p) => db.prepare(q).all(...p) as Record<string, unknown>[],
            };
            preparar(b);
            x = { b, db };
            bancos.set(String(n), x);
          }
          const { acao, ...d } = (await r.json()) as { acao: string } & Record<string, unknown>;
          try {
            return Response.json(await executar(x.b, acao, d, Date.now()));
          } catch (e) {
            const err = e as { codigo?: string; message: string; status?: number };
            return Response.json(
              { erro: err.codigo ?? 'falha', mensagem: err.message },
              { status: err.status ?? 500 },
            );
          }
        },
      }),
    },
    ...extra,
  };
  return {
    pedidos,
    bancos,
    env,
    async ligar(contexto: BrowserContext = page.context()) {
      await contexto.route(`${AGENDA}/**`, async (route) => {
        const req = route.request();
        const corpo = req.postData() ?? '';
        const url = new URL(req.url());
        const arquivo = join(PUBLICO, url.pathname);
        if (url.pathname !== '/' && arquivo.startsWith(PUBLICO) && existsSync(arquivo)) {
          await route.fulfill({
            body: readFileSync(arquivo),
            contentType: TIPOS[arquivo.split('.').pop() ?? ''] ?? 'application/octet-stream',
          });
          return;
        }
        // Área do paciente (ADR 0029).
        if (
          url.pathname === '/paciente' ||
          url.pathname === '/_/paciente/entrar' ||
          url.pathname === '/_/paciente/volta'
        ) {
          const r = await areaPaciente(
            new Request(req.url(), { headers: req.headers() }),
            env as never,
            Date.now(),
          );
          await route.fulfill(
            r.status === 302
              ? redirecionar(r)
              : { status: r.status, headers: cabecalhos(r), body: await r.text() },
          );
          return;
        }
        if (url.pathname.startsWith('/api/paciente/')) {
          const r = await apiPaciente(
            new Request(req.url(), {
              method: req.method(),
              headers: req.headers(),
              ...(corpo && req.method() !== 'GET' ? { body: corpo } : {}),
            }),
            env as never,
            Date.now(),
          );
          await route.fulfill({ status: r.status, headers: cabecalhos(r), body: await r.text() });
          return;
        }
        if (url.pathname === '/_/entrar' || url.pathname === '/_/volta') {
          const r = await login(
            new Request(req.url(), { headers: req.headers() }),
            env as never,
            Date.now(),
          );
          await route.fulfill(redirecionar(r));
          return;
        }
        if (!url.pathname.startsWith('/api/')) {
          const r = await pagina(new Request(req.url(), { headers: req.headers() }), env as never);
          await route.fulfill({
            status: r.status,
            headers: cabecalhos(r),
            body: await r.text(),
          });
          return;
        }
        if (req.method() !== 'OPTIONS')
          pedidos.push({ metodo: req.method(), caminho: url.pathname, corpo });
        const resp = await rotear(
          new Request(req.url(), {
            method: req.method(),
            headers: req.headers(),
            ...(corpo && req.method() !== 'GET' ? { body: corpo } : {}),
          }),
          env as never,
        );
        await route.fulfill({
          status: resp.status,
          headers: cabecalhos(resp),
          body: resp.status === 204 ? '' : await resp.text(),
        });
      });
    },
  };
}

/**
 * O 302 vira uma página que navega sozinha: o Chromium não passa pelo `route` o pedido seguinte a
 * um redirecionamento inventado, e ele iria para a internet de verdade.
 */
export function redirecionar(r: Response | string) {
  const destino = typeof r === 'string' ? r : (r.headers.get('Location') ?? '/');
  const h = typeof r === 'string' ? {} : cabecalhos(r);
  delete h.location;
  const url = destino.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return {
    status: 200,
    headers: { ...h, 'content-type': 'text/html; charset=utf-8' },
    body: `<!doctype html><meta http-equiv="refresh" content="0;url=${url}">`,
  };
}

/** Os cabeçalhos para o Playwright, com mais de um Set-Cookie separados por linha. */
function cabecalhos(r: Response): Record<string, string> {
  const h = Object.fromEntries(r.headers);
  const cookies = r.headers.getSetCookie();
  if (cookies.length) h['set-cookie'] = cookies.join('\n');
  return h;
}

/** O que o visitante recebe (`desligado` quando a agenda ou o link estão fora do ar). */
export async function rotearVer(
  srv: ReturnType<typeof servidorDaAgenda>,
  apelido: string,
  link?: string,
): Promise<Record<string, unknown>> {
  const b = srv.bancos.get(apelido)?.b;
  if (!b) return { desligado: true };
  return (await executar(b, 'ver', link ? { link } : {}, Date.now())) as Record<string, unknown>;
}

export async function dadosProfissionais(page: Page) {
  await nav(page).getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('link', { name: /Dados profissionais/ }).click();
  await page.getByLabel('Nome como sai nos documentos').fill('Joana Inventada Araújo');
  await page.getByLabel('CRP').fill('06/123456');
  await page.getByRole('button', { name: 'Salvar dados' }).click();
  await expect(page.getByRole('heading', { name: 'Configurações', level: 1 })).toBeVisible();
}
