// Nomes, números e lugares INVENTADOS.
import { describe, expect, it } from 'vitest';
import {
  aplicarTrocas,
  juntarTrocas,
  lerListaIA,
  rotuloRelativo,
  trocasAutomaticas,
} from './pseudonimizar';

const TEXTO =
  'Joana Pereira Teste contou que em 12/03/2026 brigou com Marcos Fictício. CPF 123.456.789-09, ' +
  'celular (11) 98765-4321, e-mail joana@exemplo.com. Joana chorou. Mora em Vila Imaginária desde 3 de maio de 2020.';

describe('pseudonimizar', () => {
  it('troca o paciente, a pessoa conhecida, datas, CPF e contatos sem IA', () => {
    const trocas = trocasAutomaticas(TEXTO, {
      paciente: 'Joana Pereira Teste',
      pessoas: ['Marcos Fictício'],
    });
    const r = aplicarTrocas(TEXTO, trocas);
    expect(r).not.toMatch(/Joana|Pereira|Marcos|123\.456|98765|exemplo\.com|12\/03|maio de 2020/);
    expect(r).toContain('[PACIENTE] contou que em [DATA] brigou com [PESSOA 1].');
    expect(r).toContain('[DOCUMENTO]');
    expect(r).toContain('[CONTATO]');
    // Lugar sem IA fica: a psicóloga acrescenta na revisão.
    expect(r).toContain('Vila Imaginária');
  });

  it('não troca pedaço de palavra (Ana em "Ananias" ou "banana")', () => {
    const t = trocasAutomaticas('Ana comeu banana com Ananias.', { paciente: 'Ana' });
    expect(aplicarTrocas('Ana comeu banana com Ananias.', t)).toBe(
      '[PACIENTE] comeu banana com Ananias.',
    );
  });

  it('a IA só aponta; o que não está no texto é ignorado', () => {
    const lista = lerListaIA(
      'pessoa: Marcos Fictício\nlugar: Vila Imaginária\nlugar: Cidade Que Não Existe\nconversa solta',
      TEXTO,
    );
    expect(lista).toEqual([
      { original: 'Marcos Fictício', tipo: 'pessoa' },
      { original: 'Vila Imaginária', tipo: 'lugar' },
    ]);
    const trocas = juntarTrocas(lista, [{ original: 'Vila Imaginária', tipo: 'lugar' }]);
    expect(trocas.map((t) => t.marcador)).toEqual(['[PESSOA 1]', '[LUGAR 1]']);
  });

  it('as sessões ganham rótulo relativo, sem a data', () => {
    const datas = ['2026-09-01', '2026-09-08', '2026-11-03'];
    expect(rotuloRelativo(datas, 0)).toBe('Sessão 1');
    expect(rotuloRelativo(datas, 1)).toBe('Sessão 2 · 7 dias depois da 1ª');
    expect(rotuloRelativo(datas, 2)).toBe('Sessão 3 · 9 semanas depois da 1ª');
  });
});
