// Textos INVENTADOS, no formato dos PDFs de escalas (nenhum texto de teste com direitos autorais).
import { describe, expect, it } from 'vitest';
import {
  calcularResultado,
  juntarRespostaDaIA,
  lerQuestionarioDoTexto,
  validarEstrutura,
} from '../src';

const ESCALA_INVENTADA = `Escala Inventada de Cansaço (EIC)
Nome: ____________ Data: __/__/____
Leia cada frase e assinale quanto ela descreveu você na última semana.
0 = Nada
1 = Um pouco
2 = Bastante
3 = Muito
1. Acordei cansado mesmo depois de dormir 0 1 2 3
2. Tive dificuldade para começar tarefas
simples do dia a dia 0 1 2 3
3) Senti o corpo pesado ( ) ( ) ( ) ( )
4 - Precisei de pausas longas
Correção: some os pontos.
0 a 3 Mínimo
4 a 7 Leve
8 a 12 Alto
Página 1 de 1`;

describe('ler questionário de um PDF', () => {
  it('perguntas numeradas, respostas antes e faixas depois', () => {
    const r = lerQuestionarioDoTexto(ESCALA_INVENTADA);
    expect(r.nome).toBe('Escala Inventada de Cansaço (EIC)');
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual([
      'Acordei cansado mesmo depois de dormir',
      'Tive dificuldade para começar tarefas simples do dia a dia',
      'Senti o corpo pesado',
      'Precisei de pausas longas',
    ]);
    expect(r.estrutura.opcoes.map((o) => `${o.pontos}:${o.rotulo}`)).toEqual([
      '0:Nada',
      '1:Um pouco',
      '2:Bastante',
      '3:Muito',
    ]);
    expect(r.estrutura.faixas.map((f) => `${f.de}-${f.ate} ${f.rotulo}`)).toEqual([
      '0-3 Mínimo',
      '4-7 Leve',
      '8-12 Alto',
    ]);
    expect(r.estrutura.instrucao).toMatch(/^Leia cada frase/);
    expect(r.avisos).toEqual([]);
    const e = validarEstrutura(r.estrutura);
    expect(calcularResultado(e, { p1: 3, p2: 3, p3: 2, p4: 0 }).faixa?.rotulo).toBe('Alto');
  });

  it('respostas com pontos depois das perguntas valem para todas (texto colado)', () => {
    const r = lerQuestionarioDoTexto(
      '1. Dormiu bem\n2. Comeu bem\n0 = Nada\n1 = Pouco\n2 = Muito\n0 a 1 Baixo\n2 a 4 Alto',
      'texto',
    );
    expect(r.estrutura.itens.map((i) => [i.texto, i.opcoes])).toEqual([
      ['Dormiu bem', undefined],
      ['Comeu bem', undefined],
    ]);
    expect(r.estrutura.opcoes.map((o) => o.rotulo)).toEqual(['Nada', 'Pouco', 'Muito']);
    expect(r.estrutura.faixas.map((f) => f.rotulo)).toEqual(['Baixo', 'Alto']);
    expect(r.avisos).toEqual([]);
    expect(r.estrutura.referencia).toMatch(/texto colado/);
  });

  it('respostas próprias embaixo de cada pergunta (formato do BDI)', () => {
    const r = lerQuestionarioDoTexto(`Inventário Inventado de Ânimo
1.
0 Eu me sinto bem.
1 Às vezes me sinto para baixo.
2 Quase sempre me sinto para baixo.
2.
0 Durmo como sempre.
1 Durmo um pouco pior.
2 Durmo muito pior.
Leve: 0-2
Grave: 3-4`);
    expect(r.estrutura.itens).toHaveLength(2);
    expect(r.estrutura.itens[0]?.opcoes?.map((o) => o.rotulo)).toEqual([
      'Eu me sinto bem.',
      'Às vezes me sinto para baixo.',
      'Quase sempre me sinto para baixo.',
    ]);
    expect(r.estrutura.faixas.map((f) => f.rotulo)).toEqual(['Leve', 'Grave']);
  });

  it('não completa com nenhum teste real, mesmo que o nome apareça', () => {
    const r = lerQuestionarioDoTexto(
      'Inventário de Ansiedade de Beck\n1. Item inventado\n2. Outro',
    );
    expect(r.sigla).toBeNull();
    expect(r.estrutura.itens).toHaveLength(2);
    expect(r.estrutura.faixas).toEqual([]);
    expect(r.avisos.join(' ')).toMatch(/Não achei as faixas/);
  });

  it('sem texto (PDF de foto): avisa e não quebra', () => {
    const r = lerQuestionarioDoTexto('');
    expect(r.estrutura.itens).toHaveLength(1);
    expect(r.avisos.join(' ')).toMatch(/foto ou digitalização/);
    expect(() => validarEstrutura(r.estrutura)).not.toThrow();
  });

  it('a IA completa o que as regras não acharam, sem trocar o que já estava certo', () => {
    const regras = lerQuestionarioDoTexto('Escala X\n1. A\n2. B');
    const ia = juntarRespostaDaIA(
      'Claro! {"nome":"Escala X","opcoes":[{"rotulo":"Não","pontos":0},{"rotulo":"Sim","pontos":1}],"itens":["A","B"],"faixas":[{"de":0,"ate":1,"rotulo":"baixo"},{"de":2,"ate":2,"rotulo":"alto"}]}',
      regras,
    );
    expect(ia.estrutura.opcoes.map((o) => o.rotulo)).toEqual(['Não', 'Sim']);
    expect(ia.estrutura.faixas.map((f) => f.rotulo)).toEqual(['Baixo', 'Alto']);
    expect(ia.avisos.join(' ')).not.toMatch(/Não achei as respostas/);
    expect(juntarRespostaDaIA('não é json', regras)).toBe(regras);
  });
});

describe('respostas com hífen antes das perguntas', () => {
  it('"1 - Pouco" logo depois de "0 - Nada" é resposta, não pergunta', () => {
    const r = lerQuestionarioDoTexto(
      'Escala Y\n0 - Nada\n1 - Pouco\n2 - Muito\n1. Primeira\n2. Segunda',
    );
    expect(r.estrutura.opcoes.map((o) => o.rotulo)).toEqual(['Nada', 'Pouco', 'Muito']);
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Primeira', 'Segunda']);
  });
});

describe('perguntas "1 - texto" depois de respostas "0 - Nada"', () => {
  it('a numeração que volta ao 1 depois de respostas 0, 1, 2 é de perguntas', () => {
    const r = lerQuestionarioDoTexto(
      'Escala X\n0 - Nada\n1 - Pouco\n2 - Muito\n1 - Pergunta um\n2 - Pergunta dois',
    );
    expect(r.estrutura.opcoes.map((o) => o.rotulo)).toEqual(['Nada', 'Pouco', 'Muito']);
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Pergunta um', 'Pergunta dois']);
    expect(r.avisos.join(' ')).not.toMatch(/Não achei perguntas/);
  });
});

describe('faixas com prefixo e com decimais', () => {
  const base = 'Escala W\n0 = Nada\n1 = Muito\n1. A\n2. B\n';

  it('lê "Pontuação: 0 a 10 mínimo"', () => {
    const r = lerQuestionarioDoTexto(`${base}Pontuação: 0 a 10 mínimo\nPontuação: 11 a 20 alto`);
    expect(r.estrutura.faixas.map((f) => [f.de, f.ate, f.rotulo])).toEqual([
      [0, 10, 'Mínimo'],
      [11, 20, 'Alto'],
    ]);
  });

  it('lê faixas decimais ("0,5 a 2" e "2.5-4")', () => {
    const r = lerQuestionarioDoTexto(`${base}0,5 a 2 Baixo\n2,5-4 Alto`);
    expect(r.estrutura.faixas.map((f) => [f.de, f.ate, f.rotulo])).toEqual([
      [0.5, 2, 'Baixo'],
      [2.5, 4, 'Alto'],
    ]);
  });
});

describe('respostas depois das perguntas (teste 10.2, 26/11)', () => {
  it('"4 - Sempre" depois de "3 - Muito" é resposta, mesmo com 3 perguntas', () => {
    const r = lerQuestionarioDoTexto(
      'Escala Z\n1. Nervoso\n2. Cansado\n3. Triste\n0 - Nunca\n1 - Pouco\n2 - Às vezes\n3 - Muito\n4 - Sempre\n0 a 5 Baixo\n6 a 12 Alto',
      'texto',
    );
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Nervoso', 'Cansado', 'Triste']);
    expect(r.estrutura.opcoes.map((o) => o.pontos)).toEqual([0, 1, 2, 3, 4]);
    expect(r.estrutura.faixas.map((f) => f.rotulo)).toEqual(['Baixo', 'Alto']);
  });

  it('respostas "0 - Nada" embaixo de cada pergunta não engolem a próxima pergunta', () => {
    const r = lerQuestionarioDoTexto(
      'Escala Z\n1. Nervoso\n0 - Nunca\n1 - Pouco\n2 - Muito\n2. Cansado\n0 - Nunca\n1 - Pouco\n2 - Muito',
      'texto',
    );
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Nervoso', 'Cansado']);
    expect(r.estrutura.opcoes.map((o) => o.rotulo)).toEqual(['Nunca', 'Pouco', 'Muito']);
  });

  it('a pergunta "3 - texto" depois das respostas da pergunta 2 continua pergunta', () => {
    const r = lerQuestionarioDoTexto(
      'Escala Z\n1 - Nervoso\n0 - Nunca\n1 - Pouco\n2 - Cansado\n0 - Nunca\n1 - Pouco\n2 - Muito\n3 - Triste\n0 - Nunca\n1 - Pouco',
      'texto',
    );
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Nervoso', 'Cansado', 'Triste']);
  });

  it('"Nada (0)" em sequência depois das perguntas', () => {
    const r = lerQuestionarioDoTexto(
      'Escala Z\n1) Nervoso\n2) Cansado\n3) Triste\nNunca (0)\nÀs vezes (1)\nSempre (2)\nLeve: 0 a 3\nGrave: 4 a 6',
      'texto',
    );
    expect(r.estrutura.itens.map((i) => i.texto)).toEqual(['Nervoso', 'Cansado', 'Triste']);
    expect(r.estrutura.opcoes.map((o) => `${o.pontos}:${o.rotulo}`)).toEqual([
      '0:Nunca',
      '1:Às vezes',
      '2:Sempre',
    ]);
    expect(r.avisos).toEqual([]);
  });
});
