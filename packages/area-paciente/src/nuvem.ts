// Drive e OneDrive do PACIENTE (ADR 0029). O navegador dele fala direto com o Google e a Microsoft,
// com o acesso que o login da área do paciente pediu; nada passa pelo nosso servidor.
//
// - Google: `drive.appdata` (o cofre, na pasta escondida do app) e `drive.file` (a pasta "Psixia"
//   visível, só com o que o Psixia criou). As duas permissões são "não sensíveis" para o Google.
// - Microsoft: `Files.ReadWrite.AppFolder`: tudo na pasta do app, que o OneDrive mostra como
//   "Aplicativos/Psixia". O cofre fica lá também (o OneDrive não tem pasta escondida).
//
// `fetch` vem de fora para os testes imitarem as duas APIs.
import { ARQUIVO_COFRE } from './cofre';

export type ArquivoNaNuvem = { id: string; nome: string; criadoEm: string };

export interface NuvemPaciente {
  readonly provedor: 'google' | 'microsoft';
  /** O cofre como veio (sem conferir), ou `null` se ainda não existe. */
  lerCofre(): Promise<unknown | null>;
  gravarCofre(cofre: unknown): Promise<void>;
  /** Grava um PDF na pasta da psicóloga (criando a pasta se precisar). */
  gravarPdf(pasta: string, nome: string, bytes: Uint8Array): Promise<void>;
  /** Os PDFs da pasta da psicóloga, do mais novo para o mais velho. */
  listarPdfs(pasta: string): Promise<ArquivoNaNuvem[]>;
  baixarPdf(id: string): Promise<Uint8Array>;
}

/** Erro da nuvem com o que a tela precisa saber. */
export class ErroNuvem extends Error {
  constructor(
    mensagem: string,
    readonly status: number,
  ) {
    super(mensagem);
    this.name = 'ErroNuvem';
  }
  /** O acesso venceu ou foi tirado: a página pede para entrar de novo. */
  get precisaEntrar() {
    return this.status === 401 || this.status === 403;
  }
}

type Buscar = typeof fetch;

/** Nome de pasta ou arquivo sem os caracteres que o Drive/OneDrive recusam. */
export function nomeSeguro(nome: string, max = 120): string {
  return (
    nome
      .normalize('NFC')
      .replace(/\p{Cc}/gu, ' ')
      .replace(/[\\/:*?"<>|#%]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+/, '')
      .slice(0, max)
      .trim() || 'Psixia'
  );
}

async function conferir(r: Response, oQue: string): Promise<Response> {
  if (r.ok) return r;
  throw new ErroNuvem(`Não foi possível ${oQue} (${r.status}).`, r.status);
}

// ─── Google Drive ─────────────────────────────────────────────────────────────────────────────

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const PASTA = 'application/vnd.google-apps.folder';

/** Texto entre aspas simples numa consulta do Drive. */
const aspas = (s: string) => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

function multipart(
  metadados: object,
  tipo: string,
  corpo: Uint8Array | string,
): { corpo: Blob; tipo: string } {
  const limite = `psixia${Math.random().toString(36).slice(2)}`;
  const partes: BlobPart[] = [
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadados)}\r\n`,
    `--${limite}\r\nContent-Type: ${tipo}\r\n\r\n`,
    corpo as BlobPart,
    `\r\n--${limite}--`,
  ];
  return { corpo: new Blob(partes), tipo: `multipart/related; boundary=${limite}` };
}

export function nuvemGoogle(token: string, buscar: Buscar = fetch): NuvemPaciente {
  const cab = { Authorization: `Bearer ${token}` };

  async function procurar(q: string, espacos = 'drive', extra = ''): Promise<ArquivoNaNuvem[]> {
    const url = `${DRIVE}?spaces=${espacos}&q=${encodeURIComponent(q)}&fields=${encodeURIComponent(
      'files(id,name,createdTime)',
    )}&pageSize=200${extra}`;
    const r = await conferir(await buscar(url, { headers: cab }), 'ler o Drive');
    const j = (await r.json()) as { files?: { id: string; name: string; createdTime?: string }[] };
    return (j.files ?? []).map((f) => ({ id: f.id, nome: f.name, criadoEm: f.createdTime ?? '' }));
  }

  async function criarPasta(nome: string, pai?: string): Promise<string> {
    const r = await conferir(
      await buscar(`${DRIVE}?fields=id`, {
        method: 'POST',
        headers: { ...cab, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nome, mimeType: PASTA, ...(pai ? { parents: [pai] } : {}) }),
      }),
      'criar a pasta no Drive',
    );
    return ((await r.json()) as { id: string }).id;
  }

  async function pasta(nome: string, pai: string): Promise<string> {
    const [achada] = await procurar(
      `name = ${aspas(nome)} and mimeType = '${PASTA}' and ${aspas(pai)} in parents and trashed = false`,
    );
    return achada?.id ?? criarPasta(nome, pai);
  }

  // Em 17/11/2026 a pasta visível se chamou "Solaf" por um dia: se ela existir e a "Psixia" não,
  // volta a se chamar Psixia, para os PDFs ficarem juntos.
  async function pastaRaiz(): Promise<string> {
    const consulta = (nome: string) =>
      `name = ${aspas(nome)} and mimeType = '${PASTA}' and 'root' in parents and trashed = false`;
    const [atual] = await procurar(consulta('Psixia'));
    if (atual) return atual.id;
    const [outra] = await procurar(consulta('Solaf'));
    if (!outra) return criarPasta('Psixia', 'root');
    await buscar(`${DRIVE}/${encodeURIComponent(outra.id)}?fields=id`, {
      method: 'PATCH',
      headers: { ...cab, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Psixia' }),
    }).catch(() => undefined);
    return outra.id;
  }

  const pastaDaPsicologa = async (nomePasta: string) =>
    pasta(nomeSeguro(nomePasta), await pastaRaiz());

  async function idDoCofre(): Promise<string | null> {
    const [f] = await procurar(
      `name = ${aspas(ARQUIVO_COFRE)} and trashed = false`,
      'appDataFolder',
    );
    return f?.id ?? null;
  }

  return {
    provedor: 'google',
    async lerCofre() {
      const id = await idDoCofre();
      if (!id) return null;
      const r = await conferir(
        await buscar(`${DRIVE}/${encodeURIComponent(id)}?alt=media`, { headers: cab }),
        'ler o cofre no Drive',
      );
      return r.json();
    },
    async gravarCofre(cofre) {
      const id = await idDoCofre();
      const texto = JSON.stringify(cofre);
      if (id) {
        await conferir(
          await buscar(`${DRIVE_UPLOAD}/${encodeURIComponent(id)}?uploadType=media`, {
            method: 'PATCH',
            headers: { ...cab, 'Content-Type': 'application/json' },
            body: texto,
          }),
          'gravar o cofre no Drive',
        );
        return;
      }
      const m = multipart(
        { name: ARQUIVO_COFRE, parents: ['appDataFolder'] },
        'application/json',
        texto,
      );
      await conferir(
        await buscar(`${DRIVE_UPLOAD}?uploadType=multipart&fields=id`, {
          method: 'POST',
          headers: { ...cab, 'Content-Type': m.tipo },
          body: m.corpo,
        }),
        'gravar o cofre no Drive',
      );
    },
    async gravarPdf(nomePasta, nome, bytes) {
      const pai = await pastaDaPsicologa(nomePasta);
      const m = multipart(
        { name: nomeSeguro(nome, 150), parents: [pai], mimeType: 'application/pdf' },
        'application/pdf',
        bytes,
      );
      await conferir(
        await buscar(`${DRIVE_UPLOAD}?uploadType=multipart&fields=id`, {
          method: 'POST',
          headers: { ...cab, 'Content-Type': m.tipo },
          body: m.corpo,
        }),
        'gravar o documento no Drive',
      );
    },
    async listarPdfs(nomePasta) {
      const pai = await pastaDaPsicologa(nomePasta);
      return procurar(
        `${aspas(pai)} in parents and mimeType = 'application/pdf' and trashed = false`,
        'drive',
        '&orderBy=createdTime%20desc',
      );
    },
    async baixarPdf(id) {
      const r = await conferir(
        await buscar(`${DRIVE}/${encodeURIComponent(id)}?alt=media`, { headers: cab }),
        'baixar o documento do Drive',
      );
      return new Uint8Array(await r.arrayBuffer());
    },
  };
}

// ─── OneDrive (Microsoft Graph, pasta do app) ─────────────────────────────────────────────────

const GRAPH = 'https://graph.microsoft.com/v1.0/me/drive';
const RAIZ = `${GRAPH}/special/approot`;

const caminho = (...partes: string[]) => partes.map((p) => encodeURIComponent(p)).join('/');

export function nuvemMicrosoft(token: string, buscar: Buscar = fetch): NuvemPaciente {
  const cab = { Authorization: `Bearer ${token}` };

  async function garantirPasta(nome: string): Promise<void> {
    const r = await buscar(`${RAIZ}/children`, {
      method: 'POST',
      headers: { ...cab, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: nome, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
    });
    // 409: a pasta já existe.
    if (r.status !== 409) await conferir(r, 'criar a pasta no OneDrive');
  }

  return {
    provedor: 'microsoft',
    async lerCofre() {
      const r = await buscar(`${RAIZ}:/${caminho(ARQUIVO_COFRE)}:/content`, { headers: cab });
      if (r.status === 404) return null;
      return (await conferir(r, 'ler o cofre no OneDrive')).json();
    },
    async gravarCofre(cofre) {
      await conferir(
        await buscar(`${RAIZ}:/${caminho(ARQUIVO_COFRE)}:/content`, {
          method: 'PUT',
          headers: { ...cab, 'Content-Type': 'application/json' },
          body: JSON.stringify(cofre),
        }),
        'gravar o cofre no OneDrive',
      );
    },
    async gravarPdf(nomePasta, nome, bytes) {
      const pasta = nomeSeguro(nomePasta);
      await garantirPasta(pasta);
      await conferir(
        await buscar(
          `${RAIZ}:/${caminho(pasta, nomeSeguro(nome, 150))}:/content?@microsoft.graph.conflictBehavior=rename`,
          {
            method: 'PUT',
            headers: { ...cab, 'Content-Type': 'application/pdf' },
            body: bytes as BodyInit,
          },
        ),
        'gravar o documento no OneDrive',
      );
    },
    async listarPdfs(nomePasta) {
      const r = await buscar(
        `${RAIZ}:/${caminho(nomeSeguro(nomePasta))}:/children?$select=id,name,createdDateTime,file&$top=200`,
        { headers: cab },
      );
      if (r.status === 404) return [];
      const j = (await (await conferir(r, 'ler o OneDrive')).json()) as {
        value?: {
          id: string;
          name: string;
          createdDateTime?: string;
          file?: { mimeType?: string };
        }[];
      };
      return (j.value ?? [])
        .filter((f) => f.file && /\.pdf$/i.test(f.name))
        .map((f) => ({ id: f.id, nome: f.name, criadoEm: f.createdDateTime ?? '' }))
        .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    },
    async baixarPdf(id) {
      const r = await conferir(
        await buscar(`${GRAPH}/items/${encodeURIComponent(id)}/content`, { headers: cab }),
        'baixar o documento do OneDrive',
      );
      return new Uint8Array(await r.arrayBuffer());
    },
  };
}
