import { describe, expect, it } from 'vitest';
import {
  buracosNasFaixas,
  calcularResultado,
  ErroQuestionario,
  type EstruturaQuestionario,
  estruturaEmBranco,
  faixaDe,
  limitesDoTotal,
  MODELOS_PRONTOS,
  validarEstrutura,
} from '../src/questionarios';

const exemplo = () => {
  const m = MODELOS_PRONTOS[0];
  if (!m) throw new Error('sem exemplo');
  return m.estrutura;
};

describe('questionários: o exemplo fictício', () => {
  it('é o único que vem com o app e é válido', () => {
    expect(MODELOS_PRONTOS.map((m) => m.origem)).toEqual(['exemplo:ficticio']);
    expect(() => validarEstrutura(exemplo())).not.toThrow();
    expect(limitesDoTotal(exemplo())).toEqual({ minimo: 0, maximo: 24 });
    expect(buracosNasFaixas(exemplo())).toBeNull();
  });

  it('soma com a pergunta invertida e acende o alerta', () => {
    const e = exemplo();
    // Tudo "Frequentemente" (2): a 6 é invertida e vale 1; total 7*2 + 1 = 15.
    const r = calcularResultado(e, Object.fromEntries(e.itens.map((i) => [i.id, 2])));
    expect(r).toMatchObject({ pontuacao: 15, completo: true });
    expect(r.faixa?.rotulo).toBe('Moderado');
    expect(r.alertas).toEqual([]);
    const alto = calcularResultado(e, { efe8: 3 });
    expect(alto.alertas).toEqual([expect.objectContaining({ item: 8, resposta: 'Quase sempre' })]);
    expect(alto.completo).toBe(false);
  });

  it('sem resposta: sem pontuação nem faixa', () => {
    const r = calcularResultado(exemplo(), {});
    expect(r.pontuacao).toBeNull();
    expect(r.faixa).toBeNull();
  });
});

describe('questionários: cálculo', () => {
  it('item invertido e respostas próprias da pergunta', () => {
    const e: EstruturaQuestionario = {
      instrucao: '',
      opcoes: [
        { rotulo: 'Não', pontos: 0 },
        { rotulo: 'Sim', pontos: 2 },
      ],
      itens: [
        { id: 'a', texto: 'A', invertido: true },
        {
          id: 'b',
          texto: 'B',
          opcoes: [
            { rotulo: 'x', pontos: 0 },
            { rotulo: 'y', pontos: 5 },
          ],
        },
      ],
      calculo: 'soma',
      faixas: [],
    };
    expect(calcularResultado(e, { a: 0, b: 1 }).pontuacao).toBe(7);
    expect(limitesDoTotal(e)).toEqual({ minimo: 0, maximo: 7 });
    expect(calcularResultado({ ...e, calculo: 'media' }, { a: 0, b: 1 }).pontuacao).toBe(3.5);
  });
});

describe('questionários: validação', () => {
  it('acusa pergunta sem texto, faixas sobrepostas e respostas sem pontos', () => {
    const e = estruturaEmBranco();
    e.itens = [
      { id: 'a', texto: 'Ok' },
      { id: 'b', texto: '', opcoes: [{ rotulo: 'só', pontos: 1 }] },
    ];
    e.faixas = [
      { de: 0, ate: 5, rotulo: 'Baixa' },
      { de: 5, ate: 9, rotulo: 'Alta' },
    ];
    try {
      validarEstrutura(e);
      throw new Error('devia falhar');
    } catch (x) {
      expect(x).toBeInstanceOf(ErroQuestionario);
      const erros = (x as ErroQuestionario).erros.join(' | ');
      expect(erros).toMatch(/pergunta 2 está sem texto/);
      expect(erros).toMatch(/duas respostas/);
      expect(erros).toMatch(/se sobrepõem/);
    }
  });

  it('avisa quando um total possível fica sem faixa', () => {
    const e = exemplo();
    expect(buracosNasFaixas({ ...e, faixas: e.faixas.slice(0, 2) })).toMatch(
      /total 13, 14, 15, 16…/,
    );
  });

  it('ids repetidos ou vazios ganham um id novo', () => {
    const e = estruturaEmBranco();
    e.itens = [
      { id: 'x', texto: 'A' },
      { id: 'x', texto: 'B' },
      { id: '', texto: 'C' },
    ];
    const ids = validarEstrutura(e).itens.map((i) => i.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toBe('x');
  });
});

describe('questionários: cálculo por média e faixas com buraco', () => {
  const porMedia = (faixas: EstruturaQuestionario['faixas']): EstruturaQuestionario => ({
    instrucao: '',
    opcoes: [1, 2, 3, 4].map((p) => ({ rotulo: String(p), pontos: p })),
    itens: [
      { id: 'a', texto: 'A' },
      { id: 'b', texto: 'B' },
    ],
    calculo: 'media',
    faixas,
  });
  const dois = [
    { de: 1, ate: 2, rotulo: 'Baixo' },
    { de: 3, ate: 4, rotulo: 'Alto' },
  ];

  it('uma média entre duas faixas cai na faixa de baixo (cada uma vai até o início da próxima)', () => {
    const r = calcularResultado(porMedia(dois), { a: 1, b: 2 }); // pontos 2 e 3: média 2,5
    expect(r.pontuacao).toBe(2.5);
    expect(r.faixa?.rotulo).toBe('Baixo');
    expect(calcularResultado(porMedia(dois), { a: 2, b: 3 }).faixa?.rotulo).toBe('Alto'); // média 3
  });

  it('faixas com uma casa (1 a 1,9 e 2 a 2,9) classificam a média 1,95', () => {
    const e = porMedia([
      { de: 1, ate: 1.9, rotulo: 'A' },
      { de: 2, ate: 2.9, rotulo: 'B' },
    ]);
    expect(faixaDe(e, 1.95)?.rotulo).toBe('A');
  });

  it('fora de todas as faixas continua sem classificação', () => {
    expect(faixaDe(porMedia(dois), 0.5)).toBeNull();
    expect(faixaDe(porMedia(dois), 4.5)).toBeNull();
  });

  it('o aviso de buraco vale também para a média', () => {
    expect(buracosNasFaixas(porMedia(dois))).toMatch(/entre 2 e 3/);
    expect(
      buracosNasFaixas(
        porMedia([
          { de: 1, ate: 2.5, rotulo: 'Baixo' },
          { de: 2.5, ate: 4, rotulo: 'Alto' },
        ]),
      ),
    ).toBeNull();
    expect(buracosNasFaixas(porMedia([{ de: 2, ate: 3, rotulo: 'Meio' }]))).not.toBeNull();
  });
});
