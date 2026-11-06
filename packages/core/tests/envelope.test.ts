// Formato do envelope (ADR 0026): o link do pedido e a resposta conferida contra o pedido guardado.
import { describe, expect, it } from 'vitest';
import {
  type ConteudoPedido,
  caminhoRubrica,
  ErroEnvelope,
  juntarDiario,
  LIMITES_ENVELOPE,
  lerModeloTarefa,
  lerPedidoLink,
  limparResposta,
  pedidoVencido,
  resumoDiario,
  sha256Hex,
  TAREFAS_PADRAO,
  textoAssinado,
} from '../src/envelope';

const ID = '0192f3a4-5b6c-7d8e-9f00-112233445566';
const CHAVE = 'A'.repeat(43);

const CADASTRO: ConteudoPedido = {
  tipo: 'cadastro',
  secoes: [
    {
      titulo: 'Sobre você',
      campos: [
        { id: 'c1', rotulo: 'Profissão', tipo: 'texto_curto' },
        { id: 'c2', rotulo: 'Dorme bem?', tipo: 'sim_nao' },
        { id: 'c3', rotulo: 'Escolha', tipo: 'escolha_unica', escolhas: ['A', 'B'] },
        { id: 'c4', rotulo: 'Escala', tipo: 'escala', min: 0, max: 10 },
        { id: 'c5', rotulo: 'Leia', tipo: 'instrucao' },
      ],
    },
  ],
};

describe('link do pedido', () => {
  it('aceita um pedido bem formado e recusa o que falta', () => {
    const p = lerPedidoLink({
      v: 1,
      id: ID,
      k: CHAVE,
      exp: '2026-11-20T00:00:00.000Z',
      titulo: 'Anamnese',
      para: 'Ana',
      de: 'Dra. Exemplo',
      conteudo: CADASTRO,
    });
    expect(p.conteudo).toEqual(CADASTRO);
    expect(() => lerPedidoLink({ v: 2 })).toThrow(ErroEnvelope);
    expect(() => lerPedidoLink({ v: 1, id: 'x', k: CHAVE, exp: '2026-01-01' })).toThrow(
      ErroEnvelope,
    );
    expect(() =>
      lerPedidoLink({ v: 1, id: ID, k: CHAVE, exp: '2026-01-01', conteudo: { tipo: 'outro' } }),
    ).toThrow(ErroEnvelope);
  });

  it('vence depois da data', () => {
    expect(pedidoVencido('2026-11-01T00:00:00.000Z', new Date('2026-11-02T00:00:00Z'))).toBe(true);
    expect(pedidoVencido('2026-11-03T00:00:00.000Z', new Date('2026-11-02T00:00:00Z'))).toBe(false);
  });
});

describe('resposta conferida contra o pedido', () => {
  it('cadastro: só os campos do pedido, com o tipo certo', () => {
    const r = limparResposta(CADASTRO, {
      tipo: 'cadastro',
      valores: {
        c1: { texto: `  Professora ${'x'.repeat(1000)}` },
        c2: { sim: 'talvez' },
        c3: { texto: 'C' },
        c4: { numero: 7 },
        c5: { texto: 'não devia' },
        intruso: { texto: 'campo que não estava no pedido' },
        __proto__: { texto: 'nada' },
      },
    });
    expect(r.tipo).toBe('cadastro');
    if (r.tipo !== 'cadastro') return;
    expect(Object.keys(r.valores).sort()).toEqual(['c1', 'c4']);
    expect(r.valores.c1?.texto?.length).toBe(LIMITES_ENVELOPE.textoCurto);
    expect(r.valores.c4?.numero).toBe(7);
  });

  it('escala fora da faixa e resposta de outro tipo são recusadas', () => {
    expect(() =>
      limparResposta(CADASTRO, { tipo: 'cadastro', valores: { c4: { numero: 99 } } }),
    ).toThrow(ErroEnvelope);
    expect(() => limparResposta(CADASTRO, { tipo: 'tarefa', valores: {} })).toThrow(ErroEnvelope);
  });

  it('questionário: índice válido entra, o resto fica vazio', () => {
    const q: ConteudoPedido = {
      tipo: 'questionario',
      instrucao: '',
      opcoes: ['Nunca', 'Às vezes', 'Sempre'],
      itens: [
        { id: 'i1', texto: 'Pergunta 1' },
        { id: 'i2', texto: 'Pergunta 2', opcoes: ['Não', 'Sim'] },
        { id: 'i3', texto: 'Pergunta 3' },
      ],
    };
    const r = limparResposta(q, { tipo: 'questionario', respostas: { i1: 2, i2: 2, i3: 1.5 } });
    expect(r).toEqual({ tipo: 'questionario', respostas: { i1: 2, i2: null, i3: null } });
  });

  it('termo: exige nome, data, hash e rubrica; a rubrica fica dentro da área', () => {
    const t: ConteudoPedido = { tipo: 'termo', titulo: 'Termo', texto: 'Texto' };
    const r = limparResposta(t, {
      tipo: 'termo',
      nome: 'Ana Exemplo',
      cpf: '123.456.789-09',
      assinadoEm: '2026-11-06T10:00:00.000Z',
      hash: 'a'.repeat(64),
      rubrica: [[10, 10, 9999, -5], [3], 'x'],
    });
    if (r.tipo !== 'termo') throw new Error('tipo');
    expect(r.cpf).toBe('12345678909');
    expect(r.rubrica).toEqual([[10, 10, 600, 0]]);
    expect(caminhoRubrica(r.rubrica)).toBe('M10 10 L600 0');
    expect(() => limparResposta(t, { tipo: 'termo', nome: 'Ana', rubrica: [] })).toThrow(
      ErroEnvelope,
    );
  });

  it('diário: um registro por dia, datas e notas conferidas', () => {
    const r = limparResposta(
      { tipo: 'diario', instrucao: '' },
      {
        tipo: 'diario',
        dias: [
          { data: '2026-11-02', humor: 2, sono: 6, nota: 'Dia cansado' },
          { data: '2026-11-01', humor: 4, sono: 30, nota: '' },
          { data: '2026-11-02', humor: 3, sono: 7.3, nota: null },
          { data: '2026-02-31', humor: 3 },
          { data: '2026-11-03', humor: 9 },
        ],
      },
    );
    if (r.tipo !== 'diario') throw new Error('tipo');
    expect(r.dias).toEqual([
      { data: '2026-11-01', humor: 4, sono: null, nota: null },
      { data: '2026-11-02', humor: 3, sono: 7.5, nota: null },
    ]);
    const juntos = juntarDiario(r.dias, [{ data: '2026-11-01', humor: 5, sono: 8, nota: null }]);
    expect(juntos[0]?.humor).toBe(5);
    expect(resumoDiario(juntos)).toEqual({ dias: 2, humorMedio: 4, sonoMedio: 7.8 });
  });
});

describe('termo e biblioteca', () => {
  it('hash SHA-256 do texto assinado', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(textoAssinado(' Termo ', ' Corpo ')).toBe('Termo\n\nCorpo');
  });

  it('as tarefas padrão são válidas e o leitor recusa tarefa sem título', () => {
    for (const t of TAREFAS_PADRAO) expect(lerModeloTarefa(t)).toEqual(t);
    expect(lerModeloTarefa({ id: 'x' })).toBeNull();
  });
});
