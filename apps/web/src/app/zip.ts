// Um .zip simples, montado no próprio aparelho (pacote do contador, grupo B, 06/11/2026). Os
// arquivos vão "guardados", sem compressão: as planilhas são pequenas e as fotos e PDFs já vêm
// comprimidos. Nomes em UTF-8 (com acento), datas na hora local. Sem biblioteca de fora.

export type ArquivoZip = { nome: string; bytes: Uint8Array };

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++)
    c = (TABELA_CRC[(c ^ (bytes[i] as number)) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Data e hora no formato do MS-DOS, que o zip usa. */
function dataDos(d: Date): { hora: number; data: number } {
  return {
    hora: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    data: (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export function montarZip(arquivos: readonly ArquivoZip[], agora = new Date()): Uint8Array {
  const texto = new TextEncoder();
  const { hora, data } = dataDos(agora);
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let deslocamento = 0;
  const usados = new Set<string>();
  for (const a of arquivos) {
    // Dois arquivos com o mesmo nome: o segundo ganha " (2)".
    let nome = a.nome;
    for (let n = 2; usados.has(nome); n++) nome = a.nome.replace(/(\.[^./]+)?$/, ` (${n})$1`);
    usados.add(nome);
    const n = texto.encode(nome);
    const crc = crc32(a.bytes);
    const tam = a.bytes.length;
    const local = new Uint8Array(30 + n.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // nome em UTF-8
    l.setUint16(8, 0, true); // guardado
    l.setUint16(10, hora, true);
    l.setUint16(12, data, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, tam, true);
    l.setUint32(22, tam, true);
    l.setUint16(26, n.length, true);
    local.set(n, 30);
    const central = new Uint8Array(46 + n.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, hora, true);
    c.setUint16(14, data, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, tam, true);
    c.setUint32(24, tam, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, deslocamento, true);
    central.set(n, 46);
    locais.push(local, a.bytes);
    centrais.push(central);
    deslocamento += local.length + tam;
  }
  const tamCentral = centrais.reduce((t, c) => t + c.length, 0);
  const fim = new Uint8Array(22);
  const f = new DataView(fim.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, centrais.length, true);
  f.setUint16(10, centrais.length, true);
  f.setUint32(12, tamCentral, true);
  f.setUint32(16, deslocamento, true);
  const partes = [...locais, ...centrais, fim];
  const r = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
  let i = 0;
  for (const p of partes) {
    r.set(p, i);
    i += p.length;
  }
  return r;
}
