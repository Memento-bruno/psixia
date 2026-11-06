import { describe, expect, it } from 'vitest';
import {
  codigoPix,
  crc16Pix,
  crcPixConfere,
  normalizarChavePix,
  recebedorPix,
  tipoChavePix,
  txidPix,
} from '../src/pix';

describe('CRC16-CCITT do Pix', () => {
  it('bate com o valor de conferência do padrão ("123456789" → 29B1)', () => {
    expect(crc16Pix('123456789')).toBe('29B1');
  });

  it('bate com o exemplo do Manual de Padrões para Iniciação do Pix (Banco Central)', () => {
    const exemplo =
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D';
    expect(crcPixConfere(exemplo)).toBe(true);
    expect(
      codigoPix({
        chave: '123e4567-e12b-12d1-a456-426655440000',
        nome: 'Fulano de Tal',
        cidade: 'BRASILIA',
      }),
    ).toBe(exemplo);
  });

  it('acusa um código alterado', () => {
    const c = codigoPix({ chave: '52998224725', nome: 'Ana', cidade: 'Recife' });
    expect(crcPixConfere(c)).toBe(true);
    expect(crcPixConfere(c.replace('Recife', 'Recifa'))).toBe(false);
  });
});

describe('codigoPix', () => {
  // CRCs conferidos à parte com binascii.crc_hqx(…, 0xFFFF) do Python (o mesmo CRC16-CCITT).
  it('com valor, celular como chave e cidade com acento', () => {
    expect(
      codigoPix(
        { chave: '+55 11 99999-0000', nome: 'Maria Souza', cidade: 'São Paulo' },
        { valorCentavos: 30000 },
      ),
    ).toBe(
      '00020126360014br.gov.bcb.pix0114+55119999900005204000053039865406300.005802BR5911Maria Souza6009Sao Paulo62070503***6304E1DF',
    );
  });

  it('com e-mail, valor quebrado e txid', () => {
    expect(
      codigoPix(
        { chave: 'Fulano@Exemplo.com', nome: 'Fulano de Tal', cidade: 'BRASILIA' },
        { valorCentavos: 12345, txid: 'SESSAO-123' },
      ),
    ).toBe(
      '00020126400014br.gov.bcb.pix0118fulano@exemplo.com5204000053039865406123.455802BR5913Fulano de Tal6008BRASILIA62130509SESSAO12363041343',
    );
  });

  it('corta nome (25) e cidade (15) e tira acentos', () => {
    const c = codigoPix({
      chave: '52998224725',
      nome: 'Maria da Conceição Albuquerque Figueiredo',
      cidade: 'São José dos Campos',
    });
    expect(c).toContain('5925Maria da Conceicao Albuqu');
    expect(c).toContain('6015Sao Jose dos Ca');
    expect(crcPixConfere(c)).toBe(true);
  });

  it('recusa chave inválida, valor zero e recebedor sem nome', () => {
    expect(() => codigoPix({ chave: 'xyz', nome: 'A', cidade: 'B' })).toThrow('Chave');
    expect(() =>
      codigoPix({ chave: '52998224725', nome: 'A', cidade: 'B' }, { valorCentavos: 0 }),
    ).toThrow('Valor');
    expect(() => codigoPix({ chave: '52998224725', nome: '  ', cidade: 'B' })).toThrow('nome');
  });
});

describe('chave Pix', () => {
  it('reconhece cada tipo', () => {
    expect(tipoChavePix('529.982.247-25')).toBe('cpf');
    expect(tipoChavePix('11.222.333/0001-81')).toBe('cnpj');
    expect(tipoChavePix('(11) 99999-0000')).toBe('telefone');
    expect(tipoChavePix('+5511999990000')).toBe('telefone');
    expect(tipoChavePix('ana@exemplo.com')).toBe('email');
    expect(tipoChavePix('123e4567-e12b-12d1-a456-426655440000')).toBe('aleatoria');
    expect(tipoChavePix('ana@')).toBeNull();
    expect(tipoChavePix('123')).toBeNull();
  });

  it('normaliza para o formato do Banco Central', () => {
    expect(normalizarChavePix('529.982.247-25')).toBe('52998224725');
    expect(normalizarChavePix('(11) 99999-0000')).toBe('+5511999990000');
    expect(normalizarChavePix(' ANA@Exemplo.com ')).toBe('ana@exemplo.com');
  });

  it('txid só com letras e números, até 25; vazio vira ***', () => {
    expect(txidPix('Sessão 12/10')).toBe('Sessao1210');
    expect(txidPix('')).toBe('***');
    expect(txidPix('a'.repeat(40))).toHaveLength(25);
  });

  it('recebedor incompleto não gera Pix', () => {
    expect(recebedorPix({ pix_chave: '52998224725', pix_nome: 'Ana', pix_cidade: '' })).toBeNull();
    expect(
      recebedorPix({ pix_chave: '52998224725', pix_nome: 'Ana', pix_cidade: 'Recife' }),
    ).toEqual({ chave: '52998224725', nome: 'Ana', cidade: 'Recife' });
  });
});
