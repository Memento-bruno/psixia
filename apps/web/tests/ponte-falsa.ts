// O Worker de verdade (servidor/ponte.ts) com os Durable Objects do recado em memória: serve aos
// testes de unidade e ao Playwright (como rota interceptada), sem Cloudflare.
import type { BrowserContext } from '@playwright/test';
import ponte, { Recado } from '../../../servidor/ponte';

/** O armazenamento de um Durable Object, em memória; o alarme fica anotado para o teste disparar. */
class ArmazemFalso {
  readonly dados = new Map<string, unknown>();
  alarme: number | null = null;
  async get<T>(chave: string) {
    return this.dados.get(chave) as T | undefined;
  }
  async put(chave: string, valor: unknown) {
    this.dados.set(chave, structuredClone(valor));
  }
  async deleteAll() {
    this.dados.clear();
  }
  async setAlarm(quando: number) {
    this.alarme = quando;
  }
}

export class PonteFalsa {
  readonly caixas = new Map<string, { recado: Recado; armazem: ArmazemFalso }>();
  private readonly env = {
    ASSETS: { fetch: async () => new Response('não encontrado', { status: 404 }) },
    RECADOS: {
      idFromName: (nome: string) => nome,
      get: (id: unknown) => {
        const nome = String(id);
        let c = this.caixas.get(nome);
        if (!c) {
          const armazem = new ArmazemFalso();
          c = { recado: new Recado({ storage: armazem }), armazem };
          this.caixas.set(nome, c);
        }
        const { recado } = c;
        return { fetch: (r: Request) => recado.fetch(r) };
      },
    },
  };

  fetch = (req: Request): Promise<Response> => ponte.fetch(req, this.env);

  /** Playwright: o /api/recado deste navegador vai para esta ponte (a mesma para todos). */
  async rotear(contexto: BrowserContext) {
    await contexto.route('**/api/recado**', async (route) => {
      const req = route.request();
      const cabecalhos: Record<string, string> = {};
      for (const nome of ['origin', 'sec-fetch-site', 'content-type']) {
        const v = await req.headerValue(nome);
        if (v !== null) cabecalhos[nome] = v;
      }
      // O Chromium põe o Sec-Fetch-Site depois da interceptação (o Playwright não o mostra). Os
      // pedidos daqui são do próprio app, da mesma origem; o teste de outro site fica com a unidade.
      cabecalhos['sec-fetch-site'] ??= 'same-origin';
      const r = await this.fetch(
        new Request(req.url(), {
          method: req.method(),
          headers: cabecalhos,
          ...(req.method() === 'POST' ? { body: req.postData() ?? '' } : {}),
        }),
      );
      await route.fulfill({
        status: r.status,
        headers: Object.fromEntries(r.headers),
        body: await r.text(),
      });
    });
  }

  /** Os 10 minutos passaram para o recado de `estado`. */
  async vencer(estado: string) {
    await this.caixas.get(estado)?.recado.alarm();
  }
}
