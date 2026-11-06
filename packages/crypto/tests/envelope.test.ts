// Envelope cifrado (ADR 0026): ida e volta, adulteração, pedido trocado e textos colados.
import { describe, expect, it } from 'vitest';
import {
  abrirResposta,
  acharEnvelopes,
  codificarFragmento,
  descomprimir,
  lerFragmento,
  novasChavesPedido,
  PacoteInvalido,
  PREFIXO_RESPOSTA,
  selarResposta,
} from '../src/envelope';

const PEDIDO = '0192f3a4-5b6c-7d8e-9f00-112233445566';
const OUTRO = '0192f3a4-5b6c-7d8e-9f00-665544332211';
// Resposta INVENTADA.
const DADOS = { tipo: 'tarefa', valores: { situacao: { texto: 'Fila do mercado, cheia' } } };

describe('envelope cifrado', () => {
  it('ida e volta: só a chave privada do pedido abre', async () => {
    const chaves = await novasChavesPedido();
    const envelope = await selarResposta(chaves.publica, PEDIDO, DADOS);
    expect(envelope.startsWith(`${PREFIXO_RESPOSTA}.${PEDIDO}.`)).toBe(true);
    // Nada da resposta aparece em texto claro.
    expect(envelope).not.toContain('mercado');
    const [achado] = acharEnvelopes(envelope);
    if (!achado) throw new Error('não achou');
    const aberto = await abrirResposta(chaves, achado);
    expect(aberto.pedido).toBe(PEDIDO);
    expect(aberto.dados).toEqual(DADOS);
    expect(aberto.envio).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it('cada envio sai diferente (o mesmo conteúdo não se repete no link)', async () => {
    const chaves = await novasChavesPedido();
    const a = await selarResposta(chaves.publica, PEDIDO, DADOS);
    const b = await selarResposta(chaves.publica, PEDIDO, DADOS);
    expect(a).not.toBe(b);
  });

  it('link adulterado é recusado', async () => {
    const chaves = await novasChavesPedido();
    const envelope = await selarResposta(chaves.publica, PEDIDO, DADOS);
    const [achado] = acharEnvelopes(envelope);
    if (!achado) throw new Error('não achou');
    const meio = Math.floor(achado.corpo.length / 2);
    const trocado = achado.corpo[meio] === 'A' ? 'B' : 'A';
    const corpo = achado.corpo.slice(0, meio) + trocado + achado.corpo.slice(meio + 1);
    await expect(abrirResposta(chaves, { ...achado, corpo })).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
    // Cortado no meio (o WhatsApp quebrou o link).
    await expect(
      abrirResposta(chaves, { ...achado, corpo: achado.corpo.slice(0, meio) }),
    ).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('resposta de outro pedido não abre com estas chaves', async () => {
    const minhas = await novasChavesPedido();
    const outras = await novasChavesPedido();
    const envelope = await selarResposta(outras.publica, PEDIDO, DADOS);
    const [achado] = acharEnvelopes(envelope);
    if (!achado) throw new Error('não achou');
    await expect(abrirResposta(minhas, achado)).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('envelope com o id de fora trocado é recusado (o de dentro manda)', async () => {
    const chaves = await novasChavesPedido();
    const envelope = await selarResposta(chaves.publica, PEDIDO, DADOS);
    const [achado] = acharEnvelopes(envelope);
    if (!achado) throw new Error('não achou');
    await expect(abrirResposta(chaves, { ...achado, pedidoId: OUTRO })).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
  });

  it('acha os envelopes no meio de uma mensagem, uma vez cada, e no link codificado', async () => {
    const chaves = await novasChavesPedido();
    const e1 = await selarResposta(chaves.publica, PEDIDO, DADOS);
    const e2 = await selarResposta(chaves.publica, PEDIDO, { ...DADOS });
    const link = `https://exemplo.invalid/app/#/receber/${encodeURIComponent(e1)}`;
    const colado = `Oi! Segue a resposta:\n${link}\n\ne de novo ${e1}\n${e2} obrigado`;
    expect(acharEnvelopes(colado)).toHaveLength(2);
    expect(acharEnvelopes('nada aqui')).toEqual([]);
  });

  it('fragmento do pedido: ida e volta comprimida, e texto estragado é recusado', async () => {
    const pedido = { v: 1, titulo: 'Pedido de exemplo', itens: Array(50).fill('Pergunta igual') };
    const frag = await codificarFragmento(pedido);
    expect(frag).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(frag.length).toBeLessThan(JSON.stringify(pedido).length);
    expect(await lerFragmento(`#${frag}`)).toEqual(pedido);
    await expect(lerFragmento('#isto-nao-e-um-pedido')).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('bomba de compressão é recusada antes de encher a memória', async () => {
    const frag = await codificarFragmento('a'.repeat(3 * 1024 * 1024));
    await expect(lerFragmento(frag)).rejects.toBeInstanceOf(PacoteInvalido);
    await expect(descomprimir(new Uint8Array([1, 2, 3]))).rejects.toBeInstanceOf(PacoteInvalido);
  });

  it('chave pública inválida e pedido inválido não selam', async () => {
    await expect(selarResposta('curta', PEDIDO, DADOS)).rejects.toBeInstanceOf(PacoteInvalido);
    const chaves = await novasChavesPedido();
    await expect(selarResposta(chaves.publica, 'nao-e-uuid', DADOS)).rejects.toBeInstanceOf(
      PacoteInvalido,
    );
  });
});
