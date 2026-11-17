// PDF do documento preenchido: estrutura válida, acentos em WinAnsi, quebra de linha e páginas.
import type { DocumentoPreenchido } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import { larguraDoTexto, pdfDoDocumento, quebrarLinhas } from '../src/pdf';

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

// Tudo INVENTADO.
const DOC: DocumentoPreenchido = {
  titulo: 'Inventário de ansiedade (versão curta)',
  de: 'Ana Souza',
  para: 'Maria',
  enviadoEm: '2026-11-15T14:30:00.000Z',
  blocos: [
    {
      texto: 'Nas últimas duas semanas, com que frequência…',
      linhas: [
        { rotulo: '1. Sentiu-se nervosa?', valor: 'Às vezes' },
        { rotulo: '2. Preocupação “demais”?', valor: 'Não — quase nunca' },
      ],
    },
  ],
};

/** Confere que cada entrada do xref aponta para o começo do objeto certo. */
function conferirXref(texto: string) {
  const inicio = Number(/startxref\n(\d+)\n%%EOF/.exec(texto)?.[1]);
  expect(texto.slice(inicio, inicio + 4)).toBe('xref');
  const [, n] = /xref\n0 (\d+)\n/.exec(texto.slice(inicio)) ?? [];
  const linhas = texto
    .slice(inicio)
    .split('\n')
    .slice(3, 2 + Number(n));
  linhas.forEach((l, i) => {
    const pos = Number(l.slice(0, 10));
    expect(texto.slice(pos, pos + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
  });
}

describe('pdf do documento', () => {
  it('é um PDF válido, com xref certo e o texto em WinAnsi', () => {
    const bytes = pdfDoDocumento(DOC);
    const texto = latin1(bytes);
    expect(texto.startsWith('%PDF-1.4')).toBe(true);
    expect(texto.trimEnd().endsWith('%%EOF')).toBe(true);
    conferirXref(texto);
    // Acentos e aspas viram os códigos da WinAnsi; parênteses são escapados.
    expect(texto).toContain('Invent\xe1rio de ansiedade \\(vers\xe3o curta\\)');
    expect(texto).toContain('\x93demais\x94');
    expect(texto).toContain('\xc0s vezes');
    expect(texto).toContain('N\xe3o \x97 quase nunca');
    expect(texto).toContain('/Count 1');
    // Sem script, link nem arquivo embutido.
    expect(texto).not.toMatch(/\/JavaScript|\/JS|\/URI|\/Launch|\/EmbeddedFile/);
  });

  it('documento comprido vira várias páginas, com rodapé numerado', () => {
    const linhas = Array.from({ length: 120 }, (_, i) => ({
      rotulo: `${i + 1}. Pergunta`,
      valor: 'Resposta comprida '.repeat(8),
    }));
    const texto = latin1(pdfDoDocumento({ ...DOC, blocos: [{ linhas }] }));
    const n = Number(/\/Count (\d+)/.exec(texto)?.[1]);
    expect(n).toBeGreaterThan(3);
    expect(texto).toContain(`p\xe1gina ${n} de ${n}`);
    conferirXref(texto);
  });

  it('quebra de linha respeita a largura, inclusive palavra enorme', () => {
    const largura = 200;
    const linhas = quebrarLinhas(`texto ${'x'.repeat(200)} fim\nsegundo parágrafo`, 10, largura);
    for (const l of linhas) expect(larguraDoTexto(l, 10)).toBeLessThanOrEqual(largura);
    expect(linhas.at(-1)).toBe('segundo parágrafo');
    expect(linhas.join('')).toContain('fim');
  });

  it('caractere fora da WinAnsi vira "?" (emoji, chinês)', () => {
    const texto = latin1(pdfDoDocumento({ ...DOC, titulo: 'Humor 😀 好' }));
    expect(texto).toContain('(Humor ? ?) Tj');
  });
});
