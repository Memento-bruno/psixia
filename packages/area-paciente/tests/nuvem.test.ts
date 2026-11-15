// Drive e OneDrive do paciente, com imitações das duas APIs (só os caminhos que o Psixia usa).
// Confere: cofre criado uma vez e lido de volta, pastas visíveis por psicóloga, PDF gravado e
// listado, acesso vencido vira ErroNuvem.precisaEntrar, e só os endereços do Google/Microsoft.
import type { DocumentoPreenchido } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import {
  ARQUIVO_COFRE,
  abrirCofre,
  adicionarPsicologa,
  ErroNuvem,
  guardarDocumento,
  lerCofre,
  type NuvemPaciente,
  nomeSeguro,
  nuvemGoogle,
  nuvemMicrosoft,
  psicologaDireta,
} from '../src';

type Arquivo = {
  id: string;
  name: string;
  parents: string[];
  mimeType: string;
  corpo: Uint8Array;
  createdTime: string;
};

/** Imitação do Google Drive v3. */
function googleFalso(token = 'tk') {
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

/** Imitação do OneDrive (Graph), só a pasta do app. */
function microsoftFalso(token = 'tk') {
  const itens = new Map<
    string,
    { id: string; corpo: Uint8Array; criado: string; pasta: boolean }
  >();
  const urls: string[] = [];
  let n = 0;
  const buscar = (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(entrada));
    urls.push(url.origin);
    if (new Headers(init?.headers).get('Authorization') !== `Bearer ${token}`)
      return new Response('{}', { status: 401 });
    const metodo = init?.method ?? 'GET';
    const p = decodeURIComponent(url.pathname);
    const raiz = '/v1.0/me/drive/special/approot';
    if (p === `${raiz}/children` && metodo === 'POST') {
      const { name } = JSON.parse(String(init?.body)) as { name: string };
      if (itens.has(name)) return new Response('{}', { status: 409 });
      itens.set(name, { id: `m${++n}`, corpo: new Uint8Array(), criado: '', pasta: true });
      return Response.json({}, { status: 201 });
    }
    const m = /^\/v1\.0\/me\/drive\/special\/approot:\/(.+):\/(content|children)$/.exec(p);
    if (m) {
      const [, alvo, acao] = m as unknown as [string, string, string];
      if (acao === 'children') {
        if (!itens.get(alvo)?.pasta) return new Response('{}', { status: 404 });
        const value = [...itens.entries()]
          .filter(([k]) => k.startsWith(`${alvo}/`))
          .map(([k, v]) => ({
            id: v.id,
            name: k.slice(alvo.length + 1),
            createdDateTime: v.criado,
            file: { mimeType: 'application/pdf' },
          }));
        return Response.json({ value });
      }
      if (metodo === 'GET') {
        const it = itens.get(alvo);
        return it ? new Response(it.corpo as BodyInit) : new Response('', { status: 404 });
      }
      if (metodo === 'PUT') {
        const pai = alvo.includes('/') ? alvo.slice(0, alvo.lastIndexOf('/')) : null;
        if (pai && !itens.get(pai)?.pasta) return new Response('{}', { status: 404 });
        const corpo =
          typeof init?.body === 'string'
            ? new TextEncoder().encode(init.body)
            : (init?.body as Uint8Array);
        itens.set(alvo, {
          id: `m${++n}`,
          corpo,
          criado: new Date(Date.UTC(2026, 10, 15, 12, 0, n)).toISOString(),
          pasta: false,
        });
        return Response.json({}, { status: 201 });
      }
    }
    const item = /^\/v1\.0\/me\/drive\/items\/([^/]+)\/content$/.exec(p)?.[1];
    if (item) {
      const it = [...itens.values()].find((v) => v.id === item);
      return it ? new Response(it.corpo as BodyInit) : new Response('', { status: 404 });
    }
    return new Response('', { status: 400 });
  }) as typeof fetch;
  return { buscar, itens, urls };
}

// INVENTADO.
const DOC: DocumentoPreenchido = {
  titulo: 'Registro de pensamentos',
  de: 'Ana Souza',
  para: 'Maria',
  enviadoEm: '2026-11-15T14:30:00.000Z',
  blocos: [{ linhas: [{ rotulo: 'Situação', valor: 'Fila do banco' }] }],
};

async function percurso(nuvem: NuvemPaciente) {
  const primeira = await abrirCofre(nuvem);
  expect(primeira.criado).toBe(true);
  const segunda = await abrirCofre(nuvem);
  expect(segunda.criado).toBe(false);
  expect(segunda.cofre.chaves).toEqual(primeira.cofre.chaves);

  const { cofre } = adicionarPsicologa(segunda.cofre, { agenda: 'ana-souza', nome: 'Ana Souza' });
  await nuvem.gravarCofre(cofre);
  const relido = await abrirCofre(nuvem);
  expect(psicologaDireta(relido.cofre)?.agenda).toBe('ana-souza');

  await guardarDocumento(nuvem, { nome: 'Ana Souza' }, DOC);
  await guardarDocumento(nuvem, { nome: 'Ana Souza' }, { ...DOC, titulo: 'Diário de humor' });
  const pdfs = await nuvem.listarPdfs('Ana Souza');
  expect(pdfs.map((p) => p.nome)).toEqual([
    '2026-11-15 Diário de humor.pdf',
    '2026-11-15 Registro de pensamentos.pdf',
  ]);
  const bytes = await nuvem.baixarPdf((pdfs[1] as { id: string }).id);
  expect(Array.from(bytes.slice(0, 5), (c) => String.fromCharCode(c)).join('')).toBe('%PDF-');
  expect(await nuvem.listarPdfs('Outra Psicóloga')).toEqual([]);
}

describe('Google Drive do paciente', () => {
  it('cofre na pasta escondida, PDFs em "Psixia/<psicóloga>" visível', async () => {
    const g = googleFalso();
    await percurso(nuvemGoogle('tk', g.buscar));
    const cofres = g.arquivos.filter((a) => a.name === ARQUIVO_COFRE);
    expect(cofres).toHaveLength(1);
    expect(cofres[0]?.parents).toEqual(['appDataFolder']);
    const raiz = g.arquivos.filter((a) => a.name === 'Psixia');
    expect(raiz).toHaveLength(1);
    expect(raiz[0]?.parents).toEqual(['root']);
    const pasta = g.arquivos.filter((a) => a.name === 'Ana Souza');
    expect(pasta).toHaveLength(1);
    expect(pasta[0]?.parents).toEqual([raiz[0]?.id]);
    expect(new Set(g.urls)).toEqual(new Set(['https://www.googleapis.com']));
  });

  it('acesso vencido pede para entrar de novo', async () => {
    const g = googleFalso('outro');
    const erro = await abrirCofre(nuvemGoogle('tk', g.buscar)).catch((e) => e);
    expect(erro).toBeInstanceOf(ErroNuvem);
    expect((erro as ErroNuvem).precisaEntrar).toBe(true);
  });
});

describe('OneDrive do paciente', () => {
  it('tudo na pasta do app: cofre e uma pasta por psicóloga', async () => {
    const m = microsoftFalso();
    await percurso(nuvemMicrosoft('tk', m.buscar));
    expect([...m.itens.keys()].sort()).toEqual([
      'Ana Souza',
      'Ana Souza/2026-11-15 Diário de humor.pdf',
      'Ana Souza/2026-11-15 Registro de pensamentos.pdf',
      ARQUIVO_COFRE,
    ]);
    expect(new Set(m.urls)).toEqual(new Set(['https://graph.microsoft.com']));
  });
});

describe('cofre do paciente', () => {
  it('várias psicólogas: soma sem repetir, uma não tira a outra', async () => {
    const { cofre: c0 } = await abrirCofre(nuvemGoogle('tk', googleFalso().buscar));
    const a = adicionarPsicologa(c0, { agenda: 'ana-souza', nome: 'Ana' });
    const b = adicionarPsicologa(a.cofre, { agenda: 'bia-lima', nome: 'Bia' });
    const de_novo = adicionarPsicologa(b.cofre, { agenda: 'ana-souza', nome: 'Ana' });
    expect(de_novo.mudou).toBe(false);
    expect(b.cofre.psicologas.map((p) => p.agenda)).toEqual(['ana-souza', 'bia-lima']);
    expect(psicologaDireta(b.cofre)).toBeNull();
    expect(() => adicionarPsicologa(c0, { agenda: '../x', nome: 'X' })).toThrow();
  });

  it('cofre estragado não é aceito; entradas estranhas saem', async () => {
    expect(
      await lerCofre({ v: 1, chaves: { publica: 'x', privada: 'y' }, psicologas: [] }),
    ).toBeNull();
    expect(await lerCofre('texto')).toBeNull();
    const { cofre } = await abrirCofre(nuvemGoogle('tk', googleFalso().buscar));
    const lido = await lerCofre({
      ...cofre,
      psicologas: [
        { agenda: 'ana-souza', nome: 'Ana', desde: '2026-11-15T00:00:00Z' },
        { agenda: 'ana-souza', nome: 'Repetida' },
        { agenda: 'Maiúscula', nome: 'X' },
        'lixo',
      ],
    });
    expect(lido?.psicologas).toEqual([
      { agenda: 'ana-souza', nome: 'Ana', desde: '2026-11-15T00:00:00Z' },
    ]);
  });

  it('nome de pasta sem caracteres proibidos', () => {
    expect(nomeSeguro('Dra. Ana / Souza: "CRP"')).toBe('Dra. Ana Souza CRP');
    expect(nomeSeguro('..')).toBe('Psixia');
  });
});
