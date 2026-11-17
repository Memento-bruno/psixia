// Imitação do Google Drive v3 (só os caminhos que o Psixia usa), para os testes deste pacote e o
// teste de ponta a ponta da área do paciente (apps/web/tests/area-paciente.spec.ts).

type Arquivo = {
  id: string;
  name: string;
  parents: string[];
  mimeType: string;
  corpo: Uint8Array;
  createdTime: string;
};

/** Imitação do Google Drive v3. */
export function googleFalso(token = 'tk') {
  const arquivos: Arquivo[] = [];
  const urls: string[] = [];
  let n = 0;
  let relogio = 0;
  const novo = (meta: Partial<Arquivo>, corpo: Uint8Array) => {
    const a: Arquivo = {
      id: `g${++n}`,
      name: meta.name ?? '',
      parents: meta.parents ?? ['root'],
      mimeType: meta.mimeType ?? 'application/octet-stream',
      corpo,
      createdTime: new Date(Date.UTC(2026, 10, 15, 12, 0, relogio++)).toISOString(),
    };
    arquivos.push(a);
    return a;
  };
  async function lerMultipart(corpo: Blob, tipo: string) {
    const limite = /boundary=(.+)$/.exec(tipo)?.[1] as string;
    const bytes = new Uint8Array(await corpo.arrayBuffer());
    const texto = Array.from(bytes, (c) => String.fromCharCode(c)).join('');
    const partes = texto.split(`--${limite}`);
    const meta = JSON.parse(
      new TextDecoder().decode(
        Uint8Array.from((partes[1] ?? '').split('\r\n\r\n')[1] ?? '', (c) => c.charCodeAt(0)),
      ),
    );
    const conteudo = (partes[2] ?? '')
      .split('\r\n\r\n')
      .slice(1)
      .join('\r\n\r\n')
      .replace(/\r\n$/, '');
    return { meta, corpo: Uint8Array.from(conteudo, (c) => c.charCodeAt(0)) };
  }
  const buscar = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    urls.push(url.origin);
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth !== `Bearer ${token}`) return new Response('{}', { status: 401 });
    const metodo = init?.method ?? 'GET';
    const tipo = new Headers(init?.headers).get('Content-Type') ?? '';
    const caminho = url.pathname;
    if (caminho === '/drive/v3/files' && metodo === 'GET') {
      const q = url.searchParams.get('q') ?? '';
      const espaco = url.searchParams.get('spaces');
      const nome = /name = '([^']*)'/.exec(q)?.[1];
      const pai = /'([^']*)' in parents/.exec(q)?.[1];
      const mime = /mimeType = '([^']*)'/.exec(q)?.[1];
      let lista = arquivos.filter((a) =>
        espaco === 'appDataFolder'
          ? a.parents.includes('appDataFolder')
          : !a.parents.includes('appDataFolder'),
      );
      if (nome !== undefined) lista = lista.filter((a) => a.name === nome);
      if (pai) lista = lista.filter((a) => a.parents.includes(pai));
      if (mime) lista = lista.filter((a) => a.mimeType === mime);
      if (url.searchParams.get('orderBy')?.startsWith('createdTime desc'))
        lista = [...lista].sort((a, b) => b.createdTime.localeCompare(a.createdTime));
      return Response.json({
        files: lista.map((a) => ({ id: a.id, name: a.name, createdTime: a.createdTime })),
      });
    }
    if (caminho === '/drive/v3/files' && metodo === 'POST') {
      const a = novo(JSON.parse(String(init?.body)), new Uint8Array());
      return Response.json({ id: a.id });
    }
    const id = /\/files\/([^/]+)$/.exec(caminho)?.[1];
    if (caminho.startsWith('/drive/v3/files/') && url.searchParams.get('alt') === 'media') {
      const a = arquivos.find((x) => x.id === id);
      return a ? new Response(a.corpo as BodyInit) : new Response('', { status: 404 });
    }
    if (caminho === '/upload/drive/v3/files' && metodo === 'POST') {
      const { meta, corpo } = await lerMultipart(init?.body as Blob, tipo);
      return Response.json({ id: novo(meta, corpo).id });
    }
    if (caminho.startsWith('/upload/drive/v3/files/') && metodo === 'PATCH') {
      const a = arquivos.find((x) => x.id === id);
      if (!a) return new Response('', { status: 404 });
      a.corpo = new TextEncoder().encode(String(init?.body));
      return Response.json({ id: a.id });
    }
    return new Response('', { status: 400 });
  }) as typeof fetch;
  return { buscar, arquivos, urls };
}
