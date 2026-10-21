import { describe, expect, it } from 'vitest';
import { criarCofre, SenhaErrada } from '../src';
import {
  ArquivoErrado,
  abrirArquivoChaveMestra,
  abrirCopiaMestra,
  abrirResposta,
  ChaveMestraErrada,
  chaveMestraDasPalavras,
  copiaParaMestra,
  gerarChaveMestra,
  lerPedido,
  montarPedido,
  protegerChaveMestra,
  responderPedido,
} from '../src/mestra';

const RAPIDO = { ops: 1, mem: 8 * 1024 * 1024 };

describe('chave mestra do suporte', () => {
  it('o pedido leva só a cópia; a resposta abre a mesma chave com a senha provisória', async () => {
    const mestra = await gerarChaveMestra();
    const { chaveDados } = await criarCofre('senha esquecida 123', RAPIDO);
    const texto = montarPedido(await copiaParaMestra(mestra.publica, chaveDados));
    expect(Object.keys(JSON.parse(texto))).toEqual(['tipo', 'versao', 'criadoEm', 'copia']);
    // No suporte: o arquivo da chave mestra abre com a senha do suporte.
    const arquivo = await protegerChaveMestra(mestra.privada, 'senha do suporte 456', RAPIDO);
    await expect(abrirArquivoChaveMestra(arquivo, 'errada errada')).rejects.toBeInstanceOf(
      SenhaErrada,
    );
    const aberta = await abrirArquivoChaveMestra(arquivo, 'senha do suporte 456');
    const resposta = await responderPedido(lerPedido(texto), aberta, 'provisoria 789', RAPIDO);
    await expect(abrirResposta(resposta, 'outra senha')).rejects.toBeInstanceOf(SenhaErrada);
    expect(await abrirResposta(resposta, 'provisoria 789')).toEqual(chaveDados);
    expect(() => lerPedido(resposta)).toThrow(ArquivoErrado);
    await expect(abrirResposta(texto, 'provisoria 789')).rejects.toBeInstanceOf(ArquivoErrado);
  });

  it('as 24 palavras do papel refazem a mesma chave; outra chave mestra não abre', async () => {
    const mestra = await gerarChaveMestra();
    const doPapel = await chaveMestraDasPalavras(
      mestra.palavras.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    );
    expect(doPapel.publica).toBe(mestra.publica);
    const copia = await copiaParaMestra(mestra.publica, new Uint8Array(32).fill(3));
    expect(await abrirCopiaMestra(copia, doPapel)).toEqual(new Uint8Array(32).fill(3));
    const outra = await gerarChaveMestra();
    await expect(abrirCopiaMestra(copia, outra)).rejects.toBeInstanceOf(ChaveMestraErrada);
  });
});
