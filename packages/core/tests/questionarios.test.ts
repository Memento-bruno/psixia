import { describe, expect, it } from 'vitest';
import {
  buracosNasFaixas,
  calcularResultado,
  ErroQuestionario,
  type EstruturaQuestionario,
  estruturaEmBranco,
  limitesDoTotal,
  MODELOS_PRONTOS,
  validarEstrutura,
} from '../src/questionarios';

const pronto = (origem: string) => {
  const m = MODELOS_PRONTOS.find((x) => x.origem === origem);
  if (!m) throw new Error(origem);
  return m.estrutura;
};

describe('questionários: cálculo', () => {
  it('GAD-7: soma, faixa e completo', () => {
    const e = pronto('exemplo:gad7');
    const respostas = Object.fromEntries(e.itens.map((i, n) => [i.id, n < 5 ? 2 : 0]));
    const r = calcularResultado(e, respostas);
    expect(r).toMatchObject({
      pontuacao: 10,
      respondidas: 7,
      completo: true,
      minimo: 0,
      maximo: 21,
    });
    expect(r.faixa?.rotulo).toBe('Moderada');
  });

  it('PHQ-9: a pergunta 9 acende o alerta', () => {
    const e = pronto('exemplo:phq9');
    const r = calcularResultado(e, { phq9: 1, phq1: 3 });
    expect(r.pontuacao).toBe(4);
    expect(r.completo).toBe(false);
    expect(r.alertas).toEqual([expect.objectContaining({ item: 9, resposta: 'Vários dias' })]);
    expect(r.faixa?.rotulo).toBe('Mínima');
  });

  it('sem resposta: sem pontuação nem faixa', () => {
    const r = calcularResultado(pronto('exemplo:gad7'), {});
    expect(r.pontuacao).toBeNull();
    expect(r.faixa).toBeNull();
  });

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

  it('o modelo de 21 itens vai de 0 a 63 e as faixas cobrem tudo', () => {
    const e = pronto('modelo:21x4');
    expect(limitesDoTotal(e)).toEqual({ minimo: 0, maximo: 63 });
    expect(buracosNasFaixas(e)).toBeNull();
    expect(() => validarEstrutura(e)).not.toThrow();
  });
});

describe('questionários: validação', () => {
  it('todos os prontos são válidos', () => {
    for (const m of MODELOS_PRONTOS)
      expect(validarEstrutura(m.estrutura).itens.length).toBeGreaterThan(0);
  });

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
    const e = pronto('exemplo:gad7');
    expect(buracosNasFaixas({ ...e, faixas: e.faixas.slice(0, 2) })).toMatch(
      /total 10, 11, 12, 13…/,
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
