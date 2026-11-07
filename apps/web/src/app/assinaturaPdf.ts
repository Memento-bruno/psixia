// Confere, no próprio aparelho, se um PDF tem assinatura digital (como os que saem do assinador do
// gov.br): procura o dicionário /Sig com /ByteRange e /Contents, lê o PKCS#7 (CMS) de dentro, tira
// o nome de quem assinou do certificado e a data, e confere o resumo (hash) das partes assinadas
// contra o que está gravado na assinatura. Não consulta a cadeia de certificados na internet: isso
// fica com o validar.iti.gov.br. Sem biblioteca: um leitor de DER pequeno basta.

/** Uma assinatura achada no PDF. */
export type AssinaturaPdf = {
  /** Nome de quem assinou (do certificado), sem o CPF que alguns certificados trazem. */
  nome: string;
  /** Quando assinou (ISO), pelo horário gravado na assinatura; `null` se não tiver. */
  em: string | null;
  /** O certificado foi emitido pela autoridade do gov.br (AC do Governo Federal). */
  govbr: boolean;
  /** Quem emitiu o certificado (o "CN" da autoridade certificadora). */
  emissor: string;
  /**
   * O resumo das partes assinadas bate com o da assinatura (`true`), não bate (`false`: o arquivo
   * mudou depois de assinado) ou não deu para conferir (`null`).
   */
  integra: boolean | null;
};

export class PdfSemAssinatura extends Error {
  constructor(
    mensagem = 'Este PDF não tem assinatura digital. Assine no gov.br e anexe o arquivo que o assinador baixou.',
  ) {
    super(mensagem);
    this.name = 'PdfSemAssinatura';
  }
}

// ─── DER (e o BER de tamanho indefinido que alguns assinadores usam) ───────────────────────────

type No = {
  /** Byte da etiqueta (classe, construído e número, só a forma curta). */
  tag: number;
  /** Onde começa o conteúdo e onde acaba (fim exclusivo), no buffer original. */
  ini: number;
  fim: number;
  /** Fim do conteúdo: igual a `fim`, menos no tamanho indefinido (sem os dois zeros finais). */
  fimConteudo: number;
  filhos: No[];
};

function lerNo(b: Uint8Array, pos: number, limite: number): No {
  if (pos + 2 > limite) throw new Error('DER curto');
  const tag = b[pos++] as number;
  if ((tag & 0x1f) === 0x1f) throw new Error('etiqueta longa');
  let tam = b[pos++] as number;
  const construido = (tag & 0x20) !== 0;
  if (tam === 0x80) {
    if (!construido) throw new Error('tamanho indefinido em primitivo');
    const filhos: No[] = [];
    let p = pos;
    while (!(b[p] === 0 && b[p + 1] === 0)) {
      const f = lerNo(b, p, limite);
      filhos.push(f);
      p = f.fim;
    }
    return { tag, ini: pos, fim: p + 2, fimConteudo: p, filhos };
  }
  if (tam & 0x80) {
    const n = tam & 0x7f;
    if (n > 4) throw new Error('tamanho grande demais');
    tam = 0;
    for (let i = 0; i < n; i++) tam = tam * 256 + (b[pos++] as number);
  }
  const fim = pos + tam;
  if (fim > limite) throw new Error('DER passa do fim');
  const filhos: No[] = [];
  if (construido) {
    let p = pos;
    while (p < fim) {
      const f = lerNo(b, p, fim);
      filhos.push(f);
      p = f.fim;
    }
  }
  return { tag, ini: pos, fim, fimConteudo: fim, filhos };
}

const conteudo = (b: Uint8Array, n: No) => b.subarray(n.ini, n.fimConteudo);

function oid(b: Uint8Array, n: No): string {
  const c = conteudo(b, n);
  if (c.length === 0) return '';
  const partes = [Math.floor((c[0] as number) / 40), (c[0] as number) % 40];
  let v = 0;
  for (let i = 1; i < c.length; i++) {
    const x = c[i] as number;
    v = v * 128 + (x & 0x7f);
    if (!(x & 0x80)) {
      partes.push(v);
      v = 0;
    }
  }
  return partes.join('.');
}

const OID = {
  signedData: '1.2.840.113549.1.7.2',
  cn: '2.5.4.3',
  signingTime: '1.2.840.113549.1.9.5',
  messageDigest: '1.2.840.113549.1.9.4',
} as const;

const HASH: Record<string, string> = {
  '1.3.14.3.2.26': 'SHA-1',
  '2.16.840.1.101.3.4.2.1': 'SHA-256',
  '2.16.840.1.101.3.4.2.2': 'SHA-384',
  '2.16.840.1.101.3.4.2.3': 'SHA-512',
};

function texto(b: Uint8Array, n: No): string {
  const c = conteudo(b, n);
  // BMPString (0x1e) é UTF-16; o resto que aparece em certificado é ASCII/UTF-8/Latin-1.
  if (n.tag === 0x1e) {
    let s = '';
    for (let i = 0; i + 1 < c.length; i += 2)
      s += String.fromCharCode(((c[i] as number) << 8) | (c[i + 1] as number));
    return s;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(c);
  } catch {
    return new TextDecoder('latin1').decode(c);
  }
}

/** O CN de um Name (SEQUENCE de SET de SEQUENCE { OID, valor }). */
function cnDo(b: Uint8Array, nome: No | undefined): string {
  for (const rdn of nome?.filhos ?? [])
    for (const atv of rdn.filhos) {
      const [o, v] = atv.filhos;
      if (o && v && oid(b, o) === OID.cn) return texto(b, v).trim();
    }
  return '';
}

function igual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** UTCTime (AAMMDDhhmmssZ) ou GeneralizedTime (AAAAMMDDhhmmssZ) para ISO. */
function hora(b: Uint8Array, n: No): string | null {
  const t = texto(b, n);
  const m =
    n.tag === 0x17
      ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(t)
      : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?Z$/.exec(t);
  if (!m) return null;
  let ano = Number(m[1]);
  if (n.tag === 0x17) ano += ano < 50 ? 2000 : 1900;
  const d = new Date(
    Date.UTC(ano, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)),
  );
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** A data /M do PDF: `D:AAAAMMDDhhmmss-03'00'`. */
export function dataPdf(t: string): string | null {
  const m =
    /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:([Zz+-])(\d{2})?'?(\d{2})?'?)?/.exec(t);
  if (!m) return null;
  const [ano, mes, dia, h, min, s] = [1, 2, 3, 4, 5, 6].map((i, j) =>
    Number(m[i] ?? (j === 1 || j === 2 ? 1 : 0)),
  ) as [number, number, number, number, number, number];
  let fuso = 0;
  if (m[7] === '+' || m[7] === '-')
    fuso = (m[7] === '-' ? -1 : 1) * (Number(m[8] ?? 0) * 60 + Number(m[9] ?? 0));
  const d = new Date(Date.UTC(ano, mes - 1, dia, h, min, s) - fuso * 60_000);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "JOANA INVENTADA ARAÚJO:00000000000" → "Joana Inventada Araújo". */
export function nomeLegivel(cn: string): string {
  const semCpf = cn.replace(/[:\s]+\d{11}\s*$/, '').trim();
  if (semCpf !== semCpf.toUpperCase()) return semCpf;
  const pequenas = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
  return semCpf
    .toLocaleLowerCase('pt-BR')
    .split(/\s+/)
    .map((p, i) =>
      i > 0 && pequenas.has(p) ? p : p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1),
    )
    .join(' ');
}

/** Lê o PKCS#7 de uma assinatura e confere o resumo das partes assinadas. */
async function lerCms(
  cms: Uint8Array,
  assinado: () => Uint8Array,
): Promise<Omit<AssinaturaPdf, 'em'> & { em: string | null }> {
  const raiz = lerNo(cms, 0, cms.length);
  const [tipo, explicito] = raiz.filhos;
  if (!tipo || oid(cms, tipo) !== OID.signedData || !explicito) throw new Error('não é SignedData');
  const sd = explicito.filhos[0];
  if (!sd) throw new Error('SignedData vazio');
  const certs = sd.filhos.find((f) => f.tag === 0xa0)?.filhos ?? [];
  const signerInfos = sd.filhos[sd.filhos.length - 1];
  const si = signerInfos?.filhos[0];
  if (!si) throw new Error('sem SignerInfo');

  // Qual certificado é o de quem assinou: o do mesmo número de série (ou o primeiro).
  const [, sid, algHash, talvezAttrs] = si.filhos;
  let serie: Uint8Array | undefined;
  if (sid?.tag === 0x30 && sid.filhos[1]) serie = conteudo(cms, sid.filhos[1]);
  const tbsDe = (c: No) => {
    const tbs = c.filhos[0];
    const desloca = tbs?.filhos[0]?.tag === 0xa0 ? 1 : 0;
    return { tbs, desloca };
  };
  const nomes = (c: No) => {
    const { tbs, desloca } = tbsDe(c);
    return {
      emissor: cnDo(cms, tbs?.filhos[desloca + 2]),
      titular: cnDo(cms, tbs?.filhos[desloca + 4]),
    };
  };
  const cert =
    certs.find((c) => {
      const { tbs, desloca } = tbsDe(c);
      const s = tbs?.filhos[desloca];
      return serie !== undefined && s !== undefined && igual(conteudo(cms, s), serie);
    }) ??
    // Sem o número de série: o certificado que não emitiu nenhum dos outros (a ponta da cadeia).
    certs.find((c) => !certs.some((o) => o !== c && nomes(o).emissor === nomes(c).titular)) ??
    certs[0];
  let nome = '';
  let emissor = '';
  if (cert) ({ emissor, titular: nome } = nomes(cert));

  let em: string | null = null;
  let integra: boolean | null = null;
  const attrs = talvezAttrs?.tag === 0xa0 ? talvezAttrs : undefined;
  const algoritmo = algHash?.filhos[0] ? HASH[oid(cms, algHash.filhos[0])] : undefined;
  for (const a of attrs?.filhos ?? []) {
    const [o, valores] = a.filhos;
    const v = valores?.filhos[0];
    if (!o || !v) continue;
    const qual = oid(cms, o);
    if (qual === OID.signingTime) em = hora(cms, v);
    if (qual === OID.messageDigest && algoritmo) {
      const resumo = new Uint8Array(
        await crypto.subtle.digest(algoritmo, assinado() as Uint8Array<ArrayBuffer>),
      );
      integra = igual(resumo, conteudo(cms, v));
    }
  }
  return {
    nome: nomeLegivel(nome),
    em,
    emissor,
    govbr: /governo federal do brasil|gov\.?br/i.test(emissor),
    integra,
  };
}

const BYTERANGE = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;

/** Todas as assinaturas do PDF, na ordem em que aparecem no arquivo. */
export async function lerAssinaturasPdf(pdf: Uint8Array): Promise<AssinaturaPdf[]> {
  const t = new TextDecoder('latin1').decode(pdf);
  const achadas: AssinaturaPdf[] = [];
  const vistas = new Set<string>();
  for (const m of t.matchAll(BYTERANGE)) {
    const [a, b, c, d] = [m[1], m[2], m[3], m[4]].map(Number) as [number, number, number, number];
    const chave = `${a} ${b} ${c} ${d}`;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    // As duas partes têm de caber no arquivo e o buraco entre elas é o "<hexa>" do /Contents.
    if (a !== 0 || b <= 0 || c <= b || c + d > pdf.length) continue;
    if (t[b] !== '<' || t[c - 1] !== '>') continue;
    const hexa = t.slice(b + 1, c - 1).replace(/\s+/g, '');
    if (!/^[0-9a-fA-F]+$/.test(hexa) || hexa.length % 2) continue;
    const bytes = new Uint8Array(hexa.length / 2);
    for (let i = 0; i < bytes.length; i++)
      bytes[i] = Number.parseInt(hexa.slice(i * 2, i * 2 + 2), 16);
    const partes = () => {
      const junto = new Uint8Array(b + d);
      junto.set(pdf.subarray(0, b), 0);
      junto.set(pdf.subarray(c, c + d), b);
      return junto;
    };
    let lida: AssinaturaPdf;
    try {
      lida = await lerCms(bytes, partes);
    } catch {
      // Tem o lugar da assinatura, mas o conteúdo não se lê (ou está vazio): não conta.
      continue;
    }
    if (!lida.em) {
      // Sem horário na assinatura: vale o /M do dicionário, que fica perto do /ByteRange.
      const perto = t.slice(Math.max(0, (m.index ?? 0) - 2000), (m.index ?? 0) + 2000);
      const mm = /\/M\s*\((D:[^)]*)\)/.exec(perto.replace(/<[0-9a-fA-F\s]{200,}>/g, ''));
      lida.em = mm?.[1] ? dataPdf(mm[1]) : null;
    }
    achadas.push(lida);
  }
  return achadas;
}

/**
 * Confere o PDF que a psicóloga anexou: precisa ter ao menos uma assinatura que se leia e nenhuma
 * pode ter o resumo diferente (o arquivo mudou depois de assinado). Devolve as assinaturas.
 */
export async function conferirPdfAssinado(pdf: Uint8Array): Promise<AssinaturaPdf[]> {
  const assinaturas = await lerAssinaturasPdf(pdf);
  if (assinaturas.length === 0) throw new PdfSemAssinatura();
  if (assinaturas.some((a) => a.integra === false))
    throw new PdfSemAssinatura(
      'Este PDF foi mudado depois de assinado, e a assinatura não vale mais. Anexe o arquivo exatamente como o assinador do gov.br baixou.',
    );
  return assinaturas;
}

/** "Assinado no gov.br por Joana Inventada Araújo em 06/11/2026" (com mais nomes, se houver). */
export function textoDoSelo(
  assinaturas: readonly Pick<AssinaturaPdf, 'nome' | 'em' | 'govbr'>[],
): string {
  const [primeira, ...outras] = assinaturas;
  if (!primeira) return 'Assinado';
  const onde = assinaturas.every((a) => a.govbr) ? 'Assinado no gov.br' : 'Assinado digitalmente';
  const nomes = [primeira, ...outras].map((a) => a.nome || 'nome não informado');
  const lista =
    nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
  const ultima = assinaturas[assinaturas.length - 1]?.em ?? primeira.em;
  return `${onde} por ${lista}${ultima ? ` em ${dataLocal(ultima)}` : ''}`;
}

/** ISO → dd/mm/aaaa no fuso do aparelho. */
function dataLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
