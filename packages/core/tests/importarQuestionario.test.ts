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

  it('reconhece o GAD-7 e completa respostas e faixas pelo modelo', () => {
    const r = lerQuestionarioDoTexto(
      'GAD-7\n1. Pergunta A\n2. Pergunta B\n3. Pergunta C\n4. D\n5. E\n6. F\n7. G',
    );
    expect(r.reconhecido).toBe('exemplo:gad7');
    expect(r.sigla).toBe('GAD-7');
    expect(r.estrutura.opcoes).toHaveLength(4);
    expect(r.estrutura.faixas.at(-1)?.rotulo).toBe('Grave');
    expect(r.avisos.join(' ')).toMatch(/modelo do GAD-7/);
  });

  it('reconhece o BAI pelo nome e usa a estrutura de 21 itens', () => {
    const r = lerQuestionarioDoTexto('Inventário de Ansiedade de Beck\n1. Item inventado');
    expect(r.reconhecido).toBe('bai');
    expect(r.estrutura.faixas.map((f) => f.de)).toEqual([0, 11, 20, 31]);
    expect(r.avisos.join(' ')).toMatch(/Achei 1 perguntas; o BAI tem 21/);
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
