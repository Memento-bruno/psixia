// Área do paciente (ADR 0029): o documento preenchido em texto (base do PDF no Drive do paciente).
import { describe, expect, it } from 'vitest';
import {
  type DadosResposta,
  dataHoraBr,
  documentoPreenchido,
  nomeArquivoDocumento,
  type PedidoLink,
} from '../src';

// Tudo INVENTADO.
const base = {
  v: 1 as const,
  id: '0192f3a4-5b6c-7d8e-9f00-112233445566',
  k: 'A'.repeat(43),
  exp: '2026-12-01T00:00:00.000Z',
  para: 'Maria',
  de: 'Ana Souza',
};
const ENVIO = '2026-11-15T14:30:00.000Z';

describe('documento preenchido', () => {
  it('cadastro: rótulos, sim/não com detalhe, campo escondido sai, vazio vira "(sem resposta)"', () => {
    const pedido: PedidoLink = {
      ...base,
      titulo: 'Cadastro e anamnese',
      conteudo: {
        tipo: 'cadastro',
        secoes: [
          {
            titulo: 'Dados',
            campos: [
              { id: 'nasc', rotulo: 'Data de nascimento', tipo: 'data' },
              { id: 'remedio', rotulo: 'Toma remédio?', tipo: 'sim_nao' },
              {
                id: 'meds',
                rotulo: 'Quais?',
                tipo: 'lista_medicamentos',
                mostrarSe: 'remedio',
              },
              { id: 'alergia', rotulo: 'Alergia?', tipo: 'sim_nao_detalhe' },
              { id: 'obs', rotulo: 'Observações', tipo: 'texto_longo' },
              { id: 'info', rotulo: 'Leia com calma', tipo: 'instrucao' },
            ],
          },
        ],
      },
    };
    const dados: DadosResposta = {
      tipo: 'cadastro',
      valores: {
        nasc: { data: '1990-03-07' },
        remedio: { sim: false },
        meds: { medicamentos: [{ nome: 'X', dose: '1', horario: '8h' }] },
        alergia: { sim: true, texto: 'Dipirona' },
      },
    };
    const doc = documentoPreenchido(pedido, dados, ENVIO);
    expect(doc.titulo).toBe('Cadastro e anamnese');
    expect(doc.blocos[0]?.titulo).toBe('Dados');
    expect(doc.blocos[0]?.linhas).toEqual([
      { rotulo: 'Data de nascimento', valor: '07/03/1990' },
      { rotulo: 'Toma remédio?', valor: 'Não' },
      { rotulo: 'Alergia?', valor: 'Sim: Dipirona' },
      { rotulo: 'Observações', valor: '(sem resposta)' },
    ]);
  });

  it('questionário: texto da opção escolhida, opções próprias do item e sem pontos', () => {
    const pedido: PedidoLink = {
      ...base,
      titulo: 'Questionário',
      conteudo: {
        tipo: 'questionario',
        instrucao: 'Nas últimas duas semanas:',
        opcoes: ['Nunca', 'Às vezes', 'Sempre'],
        itens: [
          { id: 'a', texto: 'Dormiu bem' },
          { id: 'b', texto: 'Comeu bem', opcoes: ['Não', 'Sim'] },
          { id: 'c', texto: 'Saiu de casa' },
        ],
      },
    };
    const doc = documentoPreenchido(
      pedido,
      { tipo: 'questionario', respostas: { a: 2, b: 1, c: null } },
      ENVIO,
    );
    expect(doc.blocos[0]?.texto).toBe('Nas últimas duas semanas:');
    expect(doc.blocos[0]?.linhas).toEqual([
      { rotulo: '1. Dormiu bem', valor: 'Sempre' },
      { rotulo: '2. Comeu bem', valor: 'Sim' },
      { rotulo: '3. Saiu de casa', valor: '(sem resposta)' },
    ]);
    expect(JSON.stringify(doc)).not.toMatch(/pontos/i);
  });

  it('termo: texto lido e assinatura com CPF, hora de Brasília e hash', () => {
    const pedido: PedidoLink = {
      ...base,
      titulo: 'Termo',
      conteudo: { tipo: 'termo', titulo: 'Contrato terapêutico', texto: 'Combinamos...' },
    };
    const doc = documentoPreenchido(
      pedido,
      {
        tipo: 'termo',
        nome: 'Maria Silva',
        cpf: '12345678909',
        assinadoEm: ENVIO,
        hash: 'a'.repeat(64),
        rubrica: [[0, 0, 1, 1]],
      },
      ENVIO,
    );
    expect(doc.blocos[0]).toEqual({
      titulo: 'Contrato terapêutico',
      texto: 'Combinamos...',
      linhas: [],
    });
    expect(doc.blocos[1]?.linhas).toContainEqual({ rotulo: 'CPF', valor: '123.456.789-09' });
    expect(doc.blocos[1]?.linhas).toContainEqual({
      rotulo: 'Assinado em',
      valor: '15/11/2026 às 11:30',
    });
  });

  it('diário: um bloco por dia, em ordem', () => {
    const pedido: PedidoLink = {
      ...base,
      titulo: 'Diário de humor',
      conteudo: { tipo: 'diario', instrucao: '' },
    };
    const doc = documentoPreenchido(
      pedido,
      {
        tipo: 'diario',
        dias: [
          { data: '2026-11-14', humor: 4, sono: 7, nota: null },
          { data: '2026-11-13', humor: 1, sono: null, nota: 'Dia difícil' },
        ],
      },
      ENVIO,
    );
    expect(doc.blocos.map((b) => b.titulo)).toEqual(['13/11/2026', '14/11/2026']);
    expect(doc.blocos[0]?.linhas).toEqual([
      { rotulo: 'Humor', valor: 'Muito mal' },
      { rotulo: 'Anotação', valor: 'Dia difícil' },
    ]);
    expect(doc.blocos[1]?.linhas).toContainEqual({ rotulo: 'Sono', valor: '7 h' });
  });

  it('resposta de outro tipo é recusada', () => {
    const pedido: PedidoLink = {
      ...base,
      titulo: 'Diário',
      conteudo: { tipo: 'diario', instrucao: '' },
    };
    expect(() =>
      documentoPreenchido(pedido, { tipo: 'questionario', respostas: {} }, ENVIO),
    ).toThrow();
  });

  it('nome do arquivo: data na frente e sem caracteres proibidos', () => {
    expect(nomeArquivoDocumento({ titulo: 'Termo: 1/2 "final"', enviadoEm: ENVIO })).toBe(
      '2026-11-15 Termo 1 2 final.pdf',
    );
    expect(nomeArquivoDocumento({ titulo: '   ', enviadoEm: 'x' })).toBe('Documento.pdf');
    expect(dataHoraBr('não é data')).toBe('não é data');
  });
});
