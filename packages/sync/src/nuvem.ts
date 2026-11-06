// As duas pastas de nuvem que o Psixia usa (provadas na prova 2), cada uma na "pasta do app":
// - Google Drive: appDataFolder, uma pasta oculta que só este app enxerga (escopo drive.appdata).
// - OneDrive: Apps/PsiEasy (special/approot), que só este app pode ler e gravar
//   (permissão Files.ReadWrite.AppFolder).
// Nenhuma das duas dá ao app acesso aos outros arquivos do psicólogo.
// Tudo o que passa por aqui já está cifrado: a nuvem só guarda bytes ilegíveis.

export interface ArquivoRemoto {
  caminho: string;
  id: string;
  /** OneDrive devolve um endereço de download já autorizado; o Drive não. */
  urlDownload?: string | undefined;
}

export interface PastaRemota {
  readonly provedor: 'google' | 'microsoft';
  gravar(caminho: string, dados: Uint8Array): Promise<void>;
  /** Todos os arquivos cujo caminho começa com o prefixo, em ordem de caminho. */
  listar(prefixo: string): Promise<ArquivoRemoto[]>;
  ler(arquivo: ArquivoRemoto): Promise<Uint8Array<ArrayBuffer>>;
  apagar(arquivo: ArquivoRemoto): Promise<void>;
}

type Buscar = typeof fetch;

/** O acesso à nuvem venceu ou foi retirado: é preciso entrar de novo na conta. */
export class NuvemSemAcesso extends Error {
  constructor(oQue: string) {
    super(`${oQue}: o acesso à nuvem venceu. Entre de novo na conta.`);
    this.name = 'NuvemSemAcesso';
  }
}

/** A conta entrou, mas não tem onde guardar: conta Microsoft de empresa sem OneDrive. */
export class NuvemSemEspaco extends Error {
  constructor() {
    super(
      'Esta conta Microsoft é de empresa e não tem OneDrive. Entre com uma conta pessoal (Outlook, Hotmail ou Live).',
    );
    this.name = 'NuvemSemEspaco';
  }
}

async function conferir(r: Response, oQue: string): Promise<Response> {
  if (r.status === 401) throw new NuvemSemAcesso(oQue);
  if (!r.ok) {
    const texto = (await r.text()).slice(0, 300);
    if (/SPO license|mysite not found/i.test(texto)) throw new NuvemSemEspaco();
    // Ocupada (pedidos demais) ou fora do ar: passageiro, e o JSON da nuvem não diz nada à psicóloga.
    if (r.status === 429 || r.status >= 500) {
      const servico = oQue.startsWith('OneDrive') ? 'O OneDrive' : 'O Google Drive';
      throw new Error(
        `${servico} está ocupado ou fora do ar agora (código ${r.status}). Nada se perdeu: tente de novo daqui a pouco.`,
      );
    }
    throw new Error(
      `A nuvem recusou o pedido (${oQue}, código ${r.status}). Tente de novo daqui a pouco. Detalhe: ${texto}`,
    );
  }
  return r;
}

const ordenar = (a: ArquivoRemoto[]) => a.sort((x, y) => x.caminho.localeCompare(y.caminho));

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

// No Drive a appDataFolder fica plana: o caminho inteiro vira o nome do arquivo.
export class GoogleDrive implements PastaRemota {
  readonly provedor = 'google';
  constructor(
    private readonly token: string,
    private readonly buscar: Buscar = fetch.bind(globalThis),
  ) {}

  private cabecalhos(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.token}`, ...extra };
  }

  async gravar(caminho: string, dados: Uint8Array) {
    // O envio "multipart" do Drive aceita até 5 MB; acima disso (o retrato do banco), o envio
    // "retomável": primeiro pede um endereço, depois manda os bytes.
    if (dados.byteLength > 4 * 1024 * 1024) return this.gravarGrande(caminho, dados);
    const limite = `psixia${crypto.randomUUID()}`;
    const metadados = JSON.stringify({ name: caminho, parents: ['appDataFolder'] });
    const corpo = new Blob([
      `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadados}\r\n`,
      `--${limite}\r\nContent-Type: application/octet-stream\r\n\r\n`,
      dados as Uint8Array<ArrayBuffer>,
      `\r\n--${limite}--`,
    ]);
    await conferir(
      await this.buscar(`${DRIVE_UPLOAD}?uploadType=multipart&fields=id`, {
        method: 'POST',
        headers: this.cabecalhos({ 'Content-Type': `multipart/related; boundary=${limite}` }),
        body: corpo,
      }),
      `Drive: gravar ${caminho}`,
    );
  }

  private async gravarGrande(caminho: string, dados: Uint8Array) {
    const inicio = await conferir(
      await this.buscar(`${DRIVE_UPLOAD}?uploadType=resumable&fields=id`, {
        method: 'POST',
        headers: this.cabecalhos({
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'application/octet-stream',
        }),
        body: JSON.stringify({ name: caminho, parents: ['appDataFolder'] }),
      }),
      `Drive: começar a gravar ${caminho}`,
    );
    const endereco = inicio.headers.get('Location');
    if (!endereco) throw new Error(`Drive: gravar ${caminho}: sem endereço de envio`);
    await conferir(
      await this.buscar(endereco, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: dados as Uint8Array<ArrayBuffer>,
      }),
      `Drive: gravar ${caminho}`,
    );
  }

  async listar(prefixo: string) {
    const todos: ArquivoRemoto[] = [];
    let pagina: string | undefined;
    do {
      const url = new URL(DRIVE);
      url.searchParams.set('spaces', 'appDataFolder');
      url.searchParams.set('q', 'trashed = false');
      url.searchParams.set('fields', 'nextPageToken,files(id,name)');
      url.searchParams.set('pageSize', '1000');
      if (pagina) url.searchParams.set('pageToken', pagina);
      const r = await conferir(
        await this.buscar(url, { headers: this.cabecalhos() }),
        'Drive: listar',
      );
      const j = (await r.json()) as {
        nextPageToken?: string;
        files: { id: string; name: string }[];
      };
      for (const f of j.files) {
        if (f.name.startsWith(prefixo)) todos.push({ caminho: f.name, id: f.id });
      }
      pagina = j.nextPageToken;
    } while (pagina);
    return ordenar(todos);
  }

  async ler(arquivo: ArquivoRemoto) {
    const r = await conferir(
      await this.buscar(`${DRIVE}/${arquivo.id}?alt=media`, { headers: this.cabecalhos() }),
      `Drive: ler ${arquivo.caminho}`,
    );
    return new Uint8Array(await r.arrayBuffer());
  }

  async apagar(arquivo: ArquivoRemoto) {
    await conferir(
      await this.buscar(`${DRIVE}/${arquivo.id}`, {
        method: 'DELETE',
        headers: this.cabecalhos(),
      }),
      `Drive: apagar ${arquivo.caminho}`,
    );
  }
}

const GRAPH = 'https://graph.microsoft.com/v1.0';
const caminhoGraph = (caminho: string) => caminho.split('/').map(encodeURIComponent).join('/');

interface ItemGraph {
  id: string;
  name: string;
  folder?: unknown;
  '@microsoft.graph.downloadUrl'?: string;
}

// No OneDrive as pastas de verdade existem: v1/alteracoes/<aparelho>/<número>.bin.
export class OneDrive implements PastaRemota {
  readonly provedor = 'microsoft';
  constructor(
    private readonly token: string,
    private readonly buscar: Buscar = fetch.bind(globalThis),
  ) {}

  private cabecalhos(extra: Record<string, string> = {}) {
    return { Authorization: `Bearer ${this.token}`, ...extra };
  }

  async gravar(caminho: string, dados: Uint8Array) {
    // Gravar por caminho cria as subpastas que faltarem. O envio simples aceita até 250 MB.
    await conferir(
      await this.buscar(`${GRAPH}/me/drive/special/approot:/${caminhoGraph(caminho)}:/content`, {
        method: 'PUT',
        headers: this.cabecalhos({ 'Content-Type': 'application/octet-stream' }),
        body: dados as Uint8Array<ArrayBuffer>,
      }),
      `OneDrive: gravar ${caminho}`,
    );
  }

  private async filhos(url: string): Promise<ItemGraph[] | null> {
    const itens: ItemGraph[] = [];
    let proxima: string | undefined = url;
    while (proxima) {
      const r = await this.buscar(proxima, { headers: this.cabecalhos() });
      if (r.status === 404) return null;
      await conferir(r, 'OneDrive: listar');
      const j = (await r.json()) as { value: ItemGraph[]; '@odata.nextLink'?: string };
      itens.push(...j.value);
      proxima = j['@odata.nextLink'];
    }
    return itens;
  }

  /** O prefixo precisa ser uma pasta (terminar em "/"). Desce um nível de subpastas. */
  async listar(prefixo: string) {
    const pasta = prefixo.replace(/\/$/, '');
    const raiz = await this.filhos(
      `${GRAPH}/me/drive/special/approot:/${caminhoGraph(pasta)}:/children?$top=1000`,
    );
    if (!raiz) return [];
    const todos: ArquivoRemoto[] = [];
    const juntar = (base: string, i: ItemGraph) =>
      todos.push({
        caminho: `${base}/${i.name}`,
        id: i.id,
        urlDownload: i['@microsoft.graph.downloadUrl'],
      });
    for (const item of raiz) {
      if (!item.folder) {
        juntar(pasta, item);
        continue;
      }
      const dentro = await this.filhos(`${GRAPH}/me/drive/items/${item.id}/children?$top=1000`);
      for (const f of dentro ?? []) if (!f.folder) juntar(`${pasta}/${item.name}`, f);
    }
    return ordenar(todos);
  }

  async ler(arquivo: ArquivoRemoto) {
    // O endereço de download já vem autorizado e aceita chamadas do navegador (CORS).
    // O /content responde com um redirecionamento que o navegador nem sempre segue.
    const r = arquivo.urlDownload
      ? await this.buscar(arquivo.urlDownload)
      : await this.buscar(`${GRAPH}/me/drive/items/${arquivo.id}/content`, {
          headers: this.cabecalhos(),
        });
    await conferir(r, `OneDrive: ler ${arquivo.caminho}`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async apagar(arquivo: ArquivoRemoto) {
    await conferir(
      await this.buscar(`${GRAPH}/me/drive/items/${arquivo.id}`, {
        method: 'DELETE',
        headers: this.cabecalhos(),
      }),
      `OneDrive: apagar ${arquivo.caminho}`,
    );
  }
}

/**
 * Pasta em memória, para os testes e a simulação de vários aparelhos. `falhar` faz a próxima
 * operação dar erro, como uma conexão que cai no meio.
 */
export class PastaMemoria implements PastaRemota {
  readonly provedor = 'google';
  readonly arquivos = new Map<string, Uint8Array>();
  falhar: ((operacao: 'gravar' | 'listar' | 'ler' | 'apagar', caminho: string) => boolean) | null =
    null;

  private conferirFalha(op: 'gravar' | 'listar' | 'ler' | 'apagar', caminho: string) {
    if (this.falhar?.(op, caminho)) throw new Error(`Falha simulada: ${op} ${caminho}`);
  }

  async gravar(caminho: string, dados: Uint8Array) {
    this.conferirFalha('gravar', caminho);
    this.arquivos.set(caminho, dados.slice());
  }

  async listar(prefixo: string) {
    this.conferirFalha('listar', prefixo);
    return [...this.arquivos.keys()]
      .filter((c) => c.startsWith(prefixo))
      .sort()
      .map((caminho) => ({ caminho, id: caminho }));
  }

  async ler(arquivo: ArquivoRemoto) {
    this.conferirFalha('ler', arquivo.caminho);
    const d = this.arquivos.get(arquivo.id);
    if (!d) throw new Error(`Arquivo não existe: ${arquivo.caminho}`);
    return d.slice() as Uint8Array<ArrayBuffer>;
  }

  async apagar(arquivo: ArquivoRemoto) {
    this.conferirFalha('apagar', arquivo.caminho);
    this.arquivos.delete(arquivo.id);
  }
}
