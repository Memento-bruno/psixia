// Área do paciente (ADR 0029): carta, convite e vínculo conferidos por quem recebe.
import { describe, expect, it } from 'vitest';
import { ErroEnvelope, lerCarta, lerConviteLink, limparVinculo, type PedidoLink } from '../src';

const ID = '0192f3a4-5b6c-7d8e-9f00-112233445566';
const K = 'A'.repeat(43);
const PEDIDO: PedidoLink = {
  v: 1,
  id: ID,
  k: K,
  exp: '2026-12-01T00:00:00.000Z',
  titulo: 'Meu cadastro',
  para: 'Maria',
  de: 'Ana',
  conteudo: {
    tipo: 'cadastro',
    secoes: [
      {
        titulo: 'Seus dados',
        campos: [{ id: 'cad.email', rotulo: 'E-mail', tipo: 'texto_curto' }],
      },
    ],
  },
};

describe('carta para o paciente', () => {
  it('liberar: valores do cadastro limpos contra os campos do pedido', () => {
    const c = lerCarta({
      tipo: 'liberar',
      pedido: PEDIDO,
      valores: { 'cad.email': { texto: 'a@b.invalid' }, intruso: { texto: 'x' } },
    });
    expect(c).toEqual({
      tipo: 'liberar',
      pedido: PEDIDO,
      valores: { 'cad.email': { texto: 'a@b.invalid' } },
    });
  });

  it('recolher e desligar; formato estranho é recusado', () => {
    expect(lerCarta({ tipo: 'recolher', pedidoId: ID })).toEqual({
      tipo: 'recolher',
      pedidoId: ID,
    });
    expect(lerCarta({ tipo: 'desligar', extra: 1 })).toEqual({ tipo: 'desligar' });
    expect(() => lerCarta({ tipo: 'recolher', pedidoId: 'x' })).toThrow(ErroEnvelope);
    expect(() => lerCarta({ tipo: 'apagar-tudo' })).toThrow(ErroEnvelope);
    expect(() => lerCarta({ tipo: 'liberar', pedido: { ...PEDIDO, k: 'curta' } })).toThrow(
      ErroEnvelope,
    );
  });
});

describe('convite e vínculo', () => {
  it('convite: confere id, chave, validade e apelido', () => {
    const c = lerConviteLink({
      v: 1,
      tipo: 'convite',
      id: ID,
      k: K,
      exp: '2026-12-01T00:00:00.000Z',
      para: 'Maria',
      de: 'Ana',
      agenda: 'ana-souza',
    });
    expect(c.agenda).toBe('ana-souza');
    expect(
      lerConviteLink({ v: 1, tipo: 'convite', id: ID, k: K, exp: '2026-12-01', agenda: '../x' })
        .agenda,
    ).toBeUndefined();
    expect(() => lerConviteLink({ v: 1, tipo: 'convite', id: ID, k: K })).toThrow(ErroEnvelope);
    expect(() => lerConviteLink({ v: 1, id: ID, k: K, exp: '2026-12-01' })).toThrow(ErroEnvelope);
  });

  it('vínculo: chave obrigatória, código só no formato do HMAC', () => {
    expect(limparVinculo({ tipo: 'vinculo', chave: K, codigo: 'f'.repeat(64) })).toEqual({
      tipo: 'vinculo',
      chave: K,
      codigo: 'f'.repeat(64),
    });
    expect(limparVinculo({ tipo: 'vinculo', chave: K, codigo: 'curto' })).toEqual({
      tipo: 'vinculo',
      chave: K,
    });
    expect(() => limparVinculo({ tipo: 'vinculo' })).toThrow(ErroEnvelope);
    expect(() => limparVinculo({ tipo: 'cadastro', chave: K })).toThrow(ErroEnvelope);
  });
});
