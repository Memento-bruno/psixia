// Anexos da página de suporte (25/11, pedido do Bruno): quem relata um problema pode juntar
// imagens e vídeos, e SÓ imagens e vídeos. A conferência é dupla e feita aqui no servidor
// (a página só avisa antes): extensão permitida + tipo MIME declarado (quando vier) + os
// primeiros bytes do arquivo (assinatura), que precisam ser de uma imagem ou de um vídeo de
// verdade e combinar com a extensão. SVG fica de fora de propósito (pode levar script).
// Guardado no mesmo Durable Object (plano gratuito), em pedaços de 1 MB por causa do limite
// de 2 MB por linha. Só a administração baixa.

import { type Banco, ErroLicenca } from './licencas';

export const MAX_IMAGEM = 8 * 1024 * 1024;
export const MAX_VIDEO = 25 * 1024 * 1024;
export const MAX_ANEXOS = 3;
/** Soma dos anexos de um mesmo relato. */
export const MAX_TOTAL_RELATO = 40 * 1024 * 1024;
/** Teto de tudo que fica guardado (o plano gratuito dá 5 GB ao Durable Object). */
export const TETO_BYTES = 1024 * 1024 * 1024;
/** Quanto tempo depois do relato ainda dá para juntar anexo. */
export const JANELA_MS = 15 * 60_000;
const PEDACO = 1024 * 1024;

type Tipo = 'jpeg' | 'png' | 'gif' | 'webp' | 'heif' | 'mp4' | 'webm';
/** Extensão → tipo MIME de resposta, categoria e os formatos reais aceitos nela. */
const EXTENSOES: Record<string, { mime: string; categoria: 'imagem' | 'video'; reais: Tipo[] }> = {
  jpg: { mime: 'image/jpeg', categoria: 'imagem', reais: ['jpeg'] },
  jpeg: { mime: 'image/jpeg', categoria: 'imagem', reais: ['jpeg'] },
  png: { mime: 'image/png', categoria: 'imagem', reais: ['png'] },
  gif: { mime: 'image/gif', categoria: 'imagem', reais: ['gif'] },
  webp: { mime: 'image/webp', categoria: 'imagem', reais: ['webp'] },
  avif: { mime: 'image/avif', categoria: 'imagem', reais: ['heif'] },
  heic: { mime: 'image/heic', categoria: 'imagem', reais: ['heif'] },
  heif: { mime: 'image/heif', categoria: 'imagem', reais: ['heif'] },
  mp4: { mime: 'video/mp4', categoria: 'video', reais: ['mp4'] },
  m4v: { mime: 'video/mp4', categoria: 'video', reais: ['mp4'] },
  mov: { mime: 'video/quicktime', categoria: 'video', reais: ['mp4'] },
  '3gp': { mime: 'video/3gpp', categoria: 'video', reais: ['mp4'] },
  webm: { mime: 'video/webm', categoria: 'video', reais: ['webm'] },
};
export const EXTENSOES_ACEITAS = Object.keys(EXTENSOES);

const ASCII = (b: Uint8Array, de: number, ate: number) =>
  String.fromCharCode(...b.subarray(de, ate));

/** O que o arquivo é de verdade, pelos primeiros bytes; null = não é imagem nem vídeo aceito. */
export function tipoReal(b: Uint8Array): Tipo | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && ASCII(b, 1, 4) === 'PNG') return 'png';
  if (ASCII(b, 0, 4) === 'GIF8') return 'gif';
  if (ASCII(b, 0, 4) === 'RIFF' && ASCII(b, 8, 12) === 'WEBP') return 'webp';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (ASCII(b, 4, 8) === 'ftyp') {
    const marca = ASCII(b, 8, 12);
    return ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'avif', 'avis'].includes(marca)
      ? 'heif'
      : 'mp4';
  }
  return null;
}

export type Conferido = { mime: string; categoria: 'imagem' | 'video'; nome: string };

/** Confere nome, tipo declarado e conteúdo. Lança ErroLicenca com texto para a pessoa. */
export function conferirAnexo(nome: string, mimeDeclarado: string, inicio: Uint8Array): Conferido {
  const limpo = [...nome]
    .filter((c) => c.charCodeAt(0) > 31 && c.charCodeAt(0) !== 127 && !'"\\/<>:*?|'.includes(c))
    .join('')
    .trim();
  const ext = (limpo.split('.').pop() ?? '').toLowerCase();
  const info = limpo.includes('.') ? EXTENSOES[ext] : undefined;
  const so =
    'Só imagens (JPG, PNG, GIF, WebP, AVIF, HEIC) e vídeos (MP4, MOV, WebM, 3GP) podem ser anexados.';
  if (!info) throw new ErroLicenca('anexo_tipo', so, 415);
  const declarado = mimeDeclarado.toLowerCase().split(';')[0]?.trim() ?? '';
  if (declarado !== '' && declarado !== 'application/octet-stream') {
    const ok = declarado.startsWith(info.categoria === 'imagem' ? 'image/' : 'video/');
    if (!ok || declarado === 'image/svg+xml') throw new ErroLicenca('anexo_tipo', so, 415);
  }
  const real = tipoReal(inicio);
  if (!real || !info.reais.includes(real))
    throw new ErroLicenca(
      'anexo_tipo',
      `O arquivo “${limpo.slice(0, 60)}” não é uma imagem ou vídeo válido. ${so}`,
      415,
    );
  return { mime: info.mime, categoria: info.categoria, nome: limpo.slice(0, 120) };
}

export const limiteDe = (categoria: 'imagem' | 'video') =>
  categoria === 'imagem' ? MAX_IMAGEM : MAX_VIDEO;

export function prepararAnexos(b: Banco): void {
  b.exec(`CREATE TABLE IF NOT EXISTS anexos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feedback INTEGER NOT NULL,
    criado INTEGER NOT NULL,
    nome TEXT NOT NULL,
    mime TEXT NOT NULL,
    tamanho INTEGER NOT NULL
  )`);
  b.exec('CREATE INDEX IF NOT EXISTS anexos_feedback ON anexos (feedback)');
  b.exec(`CREATE TABLE IF NOT EXISTS anexo_partes (
    anexo INTEGER NOT NULL,
    n INTEGER NOT NULL,
    dados BLOB NOT NULL,
    PRIMARY KEY (anexo, n)
  )`);
}

/** Apaga os anexos de relatos que não existem mais. */
export function limparAnexosSemRelato(b: Banco): void {
  b.exec(
    'DELETE FROM anexo_partes WHERE anexo IN (SELECT id FROM anexos WHERE feedback NOT IN (SELECT id FROM feedbacks))',
  );
  b.exec('DELETE FROM anexos WHERE feedback NOT IN (SELECT id FROM feedbacks)');
}

const num = (v: unknown) => Number(v ?? 0);

export function guardarAnexo(
  b: Banco,
  feedback: number,
  chave: string,
  nome: string,
  mimeDeclarado: string,
  bytes: Uint8Array,
  agora = Date.now(),
): { id: number } {
  const f = b.exec('SELECT criado, chave FROM feedbacks WHERE id = ?', feedback)[0];
  if (!f || !f.chave || f.chave !== chave)
    throw new ErroLicenca('anexo_relato', 'Relato não encontrado para este anexo.', 404);
  if (agora - num(f.criado) > JANELA_MS)
    throw new ErroLicenca('anexo_tarde', 'Passou o tempo para juntar anexos a este relato.', 410);
  if (bytes.length === 0) throw new ErroLicenca('anexo_vazio', 'Arquivo vazio.', 400);
  const c = conferirAnexo(nome, mimeDeclarado, bytes.subarray(0, 16));
  if (bytes.length > limiteDe(c.categoria))
    throw new ErroLicenca(
      'anexo_grande',
      `“${c.nome}” passa do limite (${c.categoria === 'imagem' ? '8 MB por imagem' : '25 MB por vídeo'}).`,
      413,
    );
  const ja = b.exec(
    'SELECT COUNT(*) AS n, COALESCE(SUM(tamanho), 0) AS t FROM anexos WHERE feedback = ?',
    feedback,
  )[0];
  if (num(ja?.n) >= MAX_ANEXOS)
    throw new ErroLicenca('anexo_muitos', `No máximo ${MAX_ANEXOS} anexos por relato.`, 400);
  if (num(ja?.t) + bytes.length > MAX_TOTAL_RELATO)
    throw new ErroLicenca('anexo_total', 'Os anexos passam de 40 MB no total.', 413);
  if (
    num(b.exec('SELECT COALESCE(SUM(tamanho), 0) AS t FROM anexos')[0]?.t) + bytes.length >
    TETO_BYTES
  )
    throw new ErroLicenca(
      'anexo_cheio',
      'Os anexos estão indisponíveis no momento. O relato em texto foi recebido.',
      507,
    );

  const id = num(
    b.exec(
      'INSERT INTO anexos (feedback, criado, nome, mime, tamanho) VALUES (?, ?, ?, ?, ?) RETURNING id',
      feedback,
      agora,
      c.nome,
      c.mime,
      bytes.length,
    )[0]?.id,
  );
  for (let n = 0; n * PEDACO < bytes.length; n++)
    b.exec(
      'INSERT INTO anexo_partes (anexo, n, dados) VALUES (?, ?, ?)',
      id,
      n,
      bytes.slice(n * PEDACO, (n + 1) * PEDACO),
    );
  return { id };
}

export function listarAnexos(b: Banco, relatos: number[]) {
  const por = new Map<number, { id: number; nome: string; tipo: string; tamanho: number }[]>();
  if (relatos.length === 0) return por;
  const linhas = b.exec(
    `SELECT id, feedback, nome, mime, tamanho FROM anexos WHERE feedback IN (${relatos.map(() => '?').join(',')}) ORDER BY id`,
    ...relatos,
  );
  for (const r of linhas) {
    const l = por.get(num(r.feedback)) ?? [];
    l.push({ id: num(r.id), nome: String(r.nome), tipo: String(r.mime), tamanho: num(r.tamanho) });
    por.set(num(r.feedback), l);
  }
  return por;
}

export function infoAnexo(b: Banco, id: number) {
  const r = b.exec('SELECT nome, mime, tamanho FROM anexos WHERE id = ?', id)[0];
  return r ? { nome: String(r.nome), mime: String(r.mime), tamanho: num(r.tamanho) } : null;
}

/** Lê os bytes [de, ate] (inclusive) de um anexo, juntando só os pedaços necessários. */
export function lerAnexo(b: Banco, id: number, de: number, ate: number): Uint8Array {
  const primeiro = Math.floor(de / PEDACO);
  const ultimo = Math.floor(ate / PEDACO);
  const partes = b.exec(
    'SELECT n, dados FROM anexo_partes WHERE anexo = ? AND n BETWEEN ? AND ? ORDER BY n',
    id,
    primeiro,
    ultimo,
  );
  const saida = new Uint8Array(ate - de + 1);
  for (const p of partes) {
    const d = p.dados instanceof ArrayBuffer ? new Uint8Array(p.dados) : (p.dados as Uint8Array);
    const inicioPedaco = num(p.n) * PEDACO;
    const a = Math.max(de, inicioPedaco);
    const z = Math.min(ate + 1, inicioPedaco + d.length);
    if (z > a) saida.set(d.subarray(a - inicioPedaco, z - inicioPedaco), a - de);
  }
  return saida;
}
