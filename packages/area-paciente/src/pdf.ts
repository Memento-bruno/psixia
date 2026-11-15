// PDF do documento que o paciente preencheu (ADR 0029), feito no navegador dele.
//
// Escrito à mão, de propósito: o compilador Typst do app tem ~28 MB, pesado demais para o celular
// do paciente. Aqui só texto, com as fontes que todo leitor de PDF já tem (Helvetica e
// Helvetica-Bold, codificação WinAnsi, que cobre o português). Quebra de linha pela largura real
// das letras. Sem imagem, sem script, sem link: o arquivo só mostra texto.
import { type DocumentoPreenchido, dataHoraBr } from '@psixia/core';

/** A4 em pontos. */
const LARGURA = 595;
const ALTURA = 842;
const MARGEM = 56;
const UTIL = LARGURA - 2 * MARGEM;

// Larguras da Helvetica (1/1000 do tamanho), do 32 (espaço) ao 126 (~).
const LARGURAS_ASCII = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
/** A negrito é mais larga; esta folga garante que a linha nunca passe da margem. */
const FOLGA_NEGRITO = 1.1;

/** Caracteres fora do Latin-1 que a WinAnsi tem, com o código dela. */
const WINANSI_EXTRA: Record<string, number> = {
  '€': 0x80,
  '…': 0x85,
  '‘': 0x91,
  '’': 0x92,
  '“': 0x93,
  '”': 0x94,
  '•': 0x95,
  '–': 0x96,
  '—': 0x97,
};

/** Um caractere → código WinAnsi (o que não existe vira "?"). */
function codigo(ch: string): number {
  const extra = WINANSI_EXTRA[ch];
  if (extra !== undefined) return extra;
  const c = ch.codePointAt(0) ?? 63;
  if (c === 9) return 32;
  if ((c >= 32 && c <= 126) || (c >= 0xa0 && c <= 0xff)) return c;
  return 63;
}

function larguraDoCaractere(ch: string): number {
  const c = codigo(ch);
  if (c >= 32 && c <= 126) return LARGURAS_ASCII[c - 32] ?? 556;
  // Acentuadas: a largura da letra sem acento (á = a, Ç = C).
  const base = ch.normalize('NFD')[0] ?? '';
  const b = base.codePointAt(0) ?? 0;
  if (b >= 32 && b <= 126 && base !== ch) return LARGURAS_ASCII[b - 32] ?? 556;
  return 556;
}

export function larguraDoTexto(texto: string, tamanho: number, negrito = false): number {
  let soma = 0;
  for (const ch of texto) soma += larguraDoCaractere(ch);
  return (soma * tamanho * (negrito ? FOLGA_NEGRITO : 1)) / 1000;
}

/** Quebra o texto em linhas que cabem em `largura` (respeita as quebras que já existem). */
export function quebrarLinhas(
  texto: string,
  tamanho: number,
  largura: number,
  negrito = false,
): string[] {
  const saida: string[] = [];
  for (const paragrafo of texto.replace(/\r\n?/g, '\n').split('\n')) {
    let linha = '';
    for (const palavra of paragrafo.split(/ +/)) {
      const tentativa = linha ? `${linha} ${palavra}` : palavra;
      if (larguraDoTexto(tentativa, tamanho, negrito) <= largura) {
        linha = tentativa;
        continue;
      }
      if (linha) saida.push(linha);
      // Palavra maior que a linha (um link, um código): corta letra a letra.
      let resto = palavra;
      while (larguraDoTexto(resto, tamanho, negrito) > largura) {
        let i = 1;
        while (
          i < resto.length &&
          larguraDoTexto(resto.slice(0, i + 1), tamanho, negrito) <= largura
        )
          i++;
        saida.push(resto.slice(0, i));
        resto = resto.slice(i);
      }
      linha = resto;
    }
    saida.push(linha);
  }
  return saida;
}

/** Texto para dentro de `( … ) Tj`: WinAnsi, com \ ( ) escapados. */
function textoPdf(texto: string): string {
  let s = '';
  for (const ch of texto) {
    const c = codigo(ch);
    if (c === 0x28 || c === 0x29 || c === 0x5c) s += `\\${String.fromCharCode(c)}`;
    else s += String.fromCharCode(c);
  }
  return s;
}

type Linha = { texto: string; tamanho: number; negrito: boolean; x: number; cinza?: boolean };

/** Monta as linhas e corta em páginas. */
function paginar(doc: DocumentoPreenchido): { linhas: (Linha & { y: number })[] }[] {
  const itens: (Linha | { espaco: number })[] = [];
  const add = (texto: string, tamanho: number, negrito: boolean, x = 0, cinza = false) => {
    for (const t of quebrarLinhas(texto, tamanho, UTIL - x, negrito))
      itens.push({ texto: t, tamanho, negrito, x, cinza });
  };
  add(doc.titulo || 'Documento', 16, true);
  const quando = dataHoraBr(doc.enviadoEm);
  add(
    [doc.de ? `Para ${doc.de}` : '', quando !== doc.enviadoEm ? `enviado em ${quando}` : '']
      .filter(Boolean)
      .join(', '),
    9,
    false,
    0,
    true,
  );
  itens.push({ espaco: 10 });
  for (const b of doc.blocos) {
    if (b.titulo) {
      itens.push({ espaco: 6 });
      add(b.titulo, 12, true);
      itens.push({ espaco: 2 });
    }
    if (b.texto) {
      add(b.texto, 10, false);
      itens.push({ espaco: 6 });
    }
    for (const l of b.linhas) {
      add(l.rotulo, 10, true);
      add(l.valor, 10, false, 12);
      itens.push({ espaco: 5 });
    }
  }
  const paginas: { linhas: (Linha & { y: number })[] }[] = [{ linhas: [] }];
  let y = ALTURA - MARGEM;
  for (const it of itens) {
    if ('espaco' in it) {
      y -= it.espaco;
      continue;
    }
    const altura = it.tamanho * 1.35;
    if (y - altura < MARGEM + 20) {
      paginas.push({ linhas: [] });
      y = ALTURA - MARGEM;
    }
    y -= altura;
    paginas[paginas.length - 1]?.linhas.push({ ...it, y });
  }
  return paginas;
}

/** O documento preenchido como PDF (bytes). */
export function pdfDoDocumento(doc: DocumentoPreenchido): Uint8Array {
  const paginas = paginar(doc);
  const objetos: string[] = [];
  // 1 catálogo, 2 páginas, 3 Helvetica, 4 Helvetica-Bold, depois (página, conteúdo) por página.
  const idPagina = (i: number) => 5 + i * 2;
  const idConteudo = (i: number) => 6 + i * 2;
  objetos[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objetos[2] = `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas
    .map((_, i) => `${idPagina(i)} 0 R`)
    .join(' ')}] >>`;
  objetos[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objetos[4] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  paginas.forEach((p, i) => {
    const rodape = `Psixia · página ${i + 1} de ${paginas.length}`;
    const corpo = [
      ...p.linhas.map(
        (l) =>
          `BT ${l.cinza ? '0.4 g' : '0 g'} /${l.negrito ? 'F2' : 'F1'} ${l.tamanho} Tf ${(
            MARGEM + l.x
          ).toFixed(2)} ${l.y.toFixed(2)} Td (${textoPdf(l.texto)}) Tj ET`,
      ),
      `BT 0.5 g /F1 8 Tf ${MARGEM} ${MARGEM - 20} Td (${textoPdf(rodape)}) Tj ET`,
    ].join('\n');
    objetos[idPagina(i)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${LARGURA} ${ALTURA}] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${idConteudo(i)} 0 R >>`;
    objetos[idConteudo(i)] = `<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`;
  });
  // Tudo é um byte por caractere (WinAnsi), então o tamanho em caracteres é o tamanho em bytes.
  let saida = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const posicoes: number[] = [];
  for (let n = 1; n < objetos.length; n++) {
    posicoes[n] = saida.length;
    saida += `${n} 0 obj\n${objetos[n]}\nendobj\n`;
  }
  const xref = saida.length;
  saida += `xref\n0 ${objetos.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objetos.length; n++)
    saida += `${String(posicoes[n]).padStart(10, '0')} 00000 n \n`;
  saida += `trailer\n<< /Size ${objetos.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(saida.length);
  for (let i = 0; i < saida.length; i++) bytes[i] = saida.charCodeAt(i) & 0xff;
  return bytes;
}
