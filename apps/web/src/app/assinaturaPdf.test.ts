// PDFs assinados INVENTADOS (scripts/gerar-pdf-assinado-teste.ts): autoridades e pessoas de mentira.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  conferirPdfAssinado,
  dataPdf,
  lerAssinaturasPdf,
  nomeLegivel,
  PdfSemAssinatura,
  textoDoSelo,
} from './assinaturaPdf';

const arquivo = (nome: string) =>
  new Uint8Array(readFileSync(join(import.meta.dirname, '..', '..', 'tests', 'arquivos', nome)));
const govbr = arquivo('assinado-govbr-inventado.pdf');
const duas = arquivo('assinado-duas-pessoas-inventado.pdf');

describe('assinatura do PDF', () => {
  it('lê quem assinou, quando, e que veio do gov.br', async () => {
    const [a, ...resto] = await lerAssinaturasPdf(govbr);
    expect(resto).toHaveLength(0);
    expect(a).toMatchObject({
      nome: 'Joana Inventada Araújo',
      govbr: true,
      integra: true,
      emissor: 'AC Inventada do Governo Federal do Brasil (teste)',
    });
    expect(a?.em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('PDF assinado por duas pessoas (a segunda com outro tipo de chave)', async () => {
    const as = await conferirPdfAssinado(duas);
    expect(as.map((a) => [a.nome, a.govbr, a.integra])).toEqual([
      ['Joana Inventada Araújo', true, true],
      ['Paciente Inventado de Souza', false, true],
    ]);
  });

  it('recusa PDF sem assinatura e PDF mudado depois de assinado', async () => {
    await expect(
      conferirPdfAssinado(new TextEncoder().encode('%PDF-1.7\n% sem assinatura\n')),
    ).rejects.toThrow(PdfSemAssinatura);
    const mudado = govbr.slice();
    const i = new TextDecoder('latin1').decode(mudado).indexOf('Documento inventado');
    mudado[i] = 'X'.charCodeAt(0);
    await expect(conferirPdfAssinado(mudado)).rejects.toThrow(/mudado depois de assinado/);
  });

  it('lugar da assinatura vazio (PDF preparado, mas não assinado) não conta', async () => {
    const t = new TextDecoder('latin1').decode(govbr);
    const b = Number(/\/ByteRange \[0 (\d+)/.exec(t)?.[1]);
    const vazio = govbr.slice();
    vazio.fill('0'.charCodeAt(0), b + 1, b + 1 + 8192 * 2);
    expect(await lerAssinaturasPdf(vazio)).toEqual([]);
  });

  it('nome do certificado fica legível', () => {
    expect(nomeLegivel('MARIA DAS DORES DE SOUZA:12345678900')).toBe('Maria das Dores de Souza');
    expect(nomeLegivel('Ana Exemplo')).toBe('Ana Exemplo');
  });

  it('data /M do PDF com fuso', () => {
    expect(dataPdf("D:20261106143000-03'00'")).toBe('2026-11-06T17:30:00.000Z');
    expect(dataPdf('D:20261106')).toBe('2026-11-06T00:00:00.000Z');
    expect(dataPdf('ontem')).toBeNull();
  });

  it('texto do selo', () => {
    const em = '2026-11-06T17:30:00.000Z';
    expect(textoDoSelo([{ nome: 'Joana Inventada', em, govbr: true }])).toBe(
      'Assinado no gov.br por Joana Inventada em 06/11/2026',
    );
    expect(
      textoDoSelo([
        { nome: 'Joana Inventada', em, govbr: true },
        { nome: 'Paciente Inventado', em: '2026-11-07T12:00:00.000Z', govbr: false },
      ]),
    ).toBe('Assinado digitalmente por Joana Inventada e Paciente Inventado em 07/11/2026');
    expect(textoDoSelo([])).toBe('Assinado');
  });
});
