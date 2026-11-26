// Imitações em memória das APIs do Google Drive e do Microsoft Graph, só com o que a prova usa.
// Servem aos testes de unidade (como fetch) e ao Playwright (como rota interceptada).
// Páginas pequenas (3 itens) para exercitar a paginação.

export interface Pedido {
  metodo: string;
  url: string;
  cabecalhos: Record<string, string>;
  corpo: Uint8Array;
}
export interface Resposta {
  status: number;
  tipo?: string;
  corpo?: Uint8Array | string;
  cabecalhos?: Record<string, string>;
}

const PAGINA = 3;
const TOKEN_VALIDO = 'token-de-teste';
const json = (status: number, valor: unknown): Resposta => ({
  status,
  tipo: 'application/json',
  corpo: JSON.stringify(valor),
});
const texto = new TextDecoder('latin1');

function indice(bytes: Uint8Array, alvo: string, desde = 0) {
  return texto.decode(bytes).indexOf(alvo, desde);
}

export class NuvemFalsa {
  readonly drive = new Map<string, { nome: string; dados: Uint8Array }>();
  readonly onedrive = new Map<string, { id: string; dados: Uint8Array }>();
  private proximoId = 1;
  /** Envios "retomáveis" (arquivos acima de 4 MB) já começados: o nome de cada um. */
  private retomaveis = new Map<string, string>();
  pedidos = 0;

  atender(p: Pedido): Resposta {
    this.pedidos++;
    const url = new URL(p.url);
    if (url.hostname === 'download.falso') {
      const item = [...this.onedrive.values()].find((i) => i.id === url.pathname.slice(1));
      return item ? { status: 200, corpo: item.dados } : { status: 404 };
    }
    // O endereço de um envio retomável já começado vale sem o acesso, como no Drive de verdade.
    const envio = url.searchParams.get('upload_id');
    if (url.hostname === 'www.googleapis.com' && envio && p.metodo === 'PUT') {
      const nome = this.retomaveis.get(envio);
      if (nome === undefined) return { status: 404 };
      this.retomaveis.delete(envio);
      const id = `g${this.proximoId++}`;
      this.drive.set(id, { nome, dados: p.corpo.slice() });
      return json(200, { id });
    }
    const auth = p.cabecalhos.authorization ?? p.cabecalhos.Authorization;
    if (auth !== `Bearer ${TOKEN_VALIDO}`) return json(401, { error: 'token inválido' });
    if (url.hostname === 'www.googleapis.com') return this.atenderDrive(p, url);
    if (url.hostname === 'graph.microsoft.com') return this.atenderGraph(p, url);
    return { status: 404 };
  }

  private atenderDrive(p: Pedido, url: URL): Resposta {
    const caminho = url.pathname;
    if (
      p.metodo === 'POST' &&
      caminho === '/upload/drive/v3/files' &&
      url.searchParams.get('uploadType') === 'resumable'
    ) {
      const meta = JSON.parse(new TextDecoder().decode(p.corpo)) as {
        name: string;
        parents: string[];
      };
      if (meta.parents?.[0] !== 'appDataFolder') return { status: 403 };
      const envio = `r${this.proximoId++}`;
      this.retomaveis.set(envio, meta.name);
      return {
        status: 200,
        cabecalhos: {
          Location: `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=${envio}`,
        },
      };
    }
    if (p.metodo === 'POST' && caminho === '/upload/drive/v3/files') {
      const tipo = p.cabecalhos['content-type'] ?? p.cabecalhos['Content-Type'] ?? '';
      const limite = tipo.split('boundary=')[1];
      if (!limite || url.searchParams.get('uploadType') !== 'multipart') return { status: 400 };
      const b = p.corpo;
      const ini1 = indice(b, '\r\n\r\n') + 4;
      const fim1 = indice(b, `\r\n--${limite}`, ini1);
      const meta = JSON.parse(texto.decode(b.subarray(ini1, fim1))) as {
        name: string;
        parents: string[];
      };
      if (meta.parents?.[0] !== 'appDataFolder') return { status: 403 };
      const ini2 = indice(b, '\r\n\r\n', fim1) + 4;
      const fim2 = indice(b, `\r\n--${limite}--`, ini2);
      const id = `g${this.proximoId++}`;
      this.drive.set(id, { nome: meta.name, dados: b.slice(ini2, fim2) });
      return json(200, { id });
    }
    if (p.metodo === 'GET' && caminho === '/drive/v3/files') {
      if (url.searchParams.get('spaces') !== 'appDataFolder') return { status: 403 };
      const todos = [...this.drive].map(([id, f]) => ({ id, name: f.nome }));
      const de = Number(url.searchParams.get('pageToken') ?? 0);
      const fatia = todos.slice(de, de + PAGINA);
      const prox = de + PAGINA < todos.length ? String(de + PAGINA) : undefined;
      return json(200, { files: fatia, ...(prox ? { nextPageToken: prox } : {}) });
    }
    const id = caminho.match(/^\/drive\/v3\/files\/([^/]+)$/)?.[1];
    if (id) {
      const f = this.drive.get(id);
      if (!f) return json(404, { error: 'não existe' });
      if (p.metodo === 'GET' && url.searchParams.get('alt') === 'media')
        return { status: 200, corpo: f.dados };
      if (p.metodo === 'DELETE') {
        this.drive.delete(id);
        return { status: 204 };
      }
    }
    return { status: 400 };
  }

  private filhosDe(pasta: string) {
    const nomes = new Map<
      string,
      { id: string; name: string; folder?: object; arquivo?: string }
    >();
    for (const [c, i] of this.onedrive) {
      if (!c.startsWith(`${pasta}/`)) continue;
      const resto = c.slice(pasta.length + 1).split('/');
      const nome = resto[0] ?? '';
      if (resto.length > 1)
        nomes.set(nome, { id: `pasta:${pasta}/${nome}`, name: nome, folder: {} });
      else nomes.set(nome, { id: i.id, name: nome });
    }
    return [...nomes.values()].map((i) =>
      i.folder ? i : { ...i, '@microsoft.graph.downloadUrl': `https://download.falso/${i.id}` },
    );
  }

  private paginar(url: URL, itens: unknown[]): Resposta {
    const de = Number(url.searchParams.get('skip') ?? 0);
    const prox = new URL(url);
    prox.searchParams.set('skip', String(de + PAGINA));
    return json(200, {
      value: itens.slice(de, de + PAGINA),
      ...(de + PAGINA < itens.length ? { '@odata.nextLink': prox.href } : {}),
    });
  }

  private atenderGraph(p: Pedido, url: URL): Resposta {
    const caminho = decodeURIComponent(url.pathname);
    const raiz = '/v1.0/me/drive/special/approot:/';
    if (caminho.startsWith(raiz) && caminho.endsWith(':/content') && p.metodo === 'PUT') {
      const arquivo = caminho.slice(raiz.length, -':/content'.length);
      const antigo = this.onedrive.get(arquivo);
      this.onedrive.set(arquivo, {
        id: antigo?.id ?? `m${this.proximoId++}`,
        dados: p.corpo.slice(),
      });
      return json(201, { id: this.onedrive.get(arquivo)?.id });
    }
    if (caminho.startsWith(raiz) && caminho.endsWith(':/children') && p.metodo === 'GET') {
      const pasta = caminho.slice(raiz.length, -':/children'.length);
      const itens = this.filhosDe(pasta);
      return itens.length ? this.paginar(url, itens) : json(404, { error: 'itemNotFound' });
    }
    const filhos = caminho.match(/^\/v1\.0\/me\/drive\/items\/pasta:(.+)\/children$/)?.[1];
    if (filhos && p.metodo === 'GET') return this.paginar(url, this.filhosDe(filhos));
    const id = caminho.match(/^\/v1\.0\/me\/drive\/items\/([^/]+)$/)?.[1];
    if (id && p.metodo === 'DELETE') {
      const achado = [...this.onedrive].find(([, i]) => i.id === id);
      if (!achado) return json(404, {});
      this.onedrive.delete(achado[0]);
      return { status: 204 };
    }
    return { status: 400 };
  }

  /** Um fetch que fala com esta nuvem falsa (para os testes de unidade). */
  fetch = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = new Request(entrada, init);
    const cabecalhos: Record<string, string> = {};
    req.headers.forEach((v, k) => {
      cabecalhos[k] = v;
    });
    const r = this.atender({
      metodo: req.method,
      url: req.url,
      cabecalhos,
      corpo: new Uint8Array(await req.arrayBuffer()),
    });
    return new Response(r.status === 204 ? null : (r.corpo as BodyInit | undefined), {
      status: r.status,
      headers: { ...(r.tipo ? { 'Content-Type': r.tipo } : {}), ...r.cabecalhos },
    });
  };
}

export { TOKEN_VALIDO };
