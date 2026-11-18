// O cofre guarda o que a psicóloga liberou: cartas aplicadas uma vez só, "Meu cadastro" único,
// recolher, desligar e a releitura do arquivo (que pode ter sido mexido). Dados INVENTADOS.
import type { CartaParaPaciente, PedidoLink } from '@psixia/core';
import { describe, expect, it } from 'vitest';
import {
  adicionarPsicologa,
  aplicarCarta,
  chaveEnviada,
  itemRespondido,
  lerCofre,
  novoCofre,
  precisaMandarChave,
} from '../src/cofre';

const AGORA = new Date('2026-11-16T12:00:00Z');
const id = (n: number) => `0190f0e0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const pedido = (
  n: number,
  conteudo: PedidoLink['conteudo'],
  titulo = `Pedido ${n}`,
): PedidoLink => ({
  v: 1,
  id: id(n),
  k: 'K'.repeat(43),
  exp: '2027-03-01T00:00:00.000Z',
  titulo,
  para: 'Maria',
  de: 'Ana Inventada',
  conteudo,
});
const cadastro = (n: number) =>
  pedido(
    n,
    {
      tipo: 'cadastro',
      secoes: [
        {
          titulo: 'Seus dados',
          campos: [{ id: 'cad.profissao', tipo: 'texto_curto', rotulo: 'Profissão' }],
        },
      ],
    } as PedidoLink['conteudo'],
    'Meu cadastro',
  );
const diario = (n: number) => pedido(n, { tipo: 'diario', instrucao: 'Como foi o dia?' });

async function comAna() {
  return adicionarPsicologa(
    await novoCofre(),
    { agenda: 'ana-souza', nome: 'Ana Inventada' },
    AGORA,
  ).cofre;
}
const libera = (p: PedidoLink, valores?: Record<string, { texto: string }>): CartaParaPaciente =>
  valores ? { tipo: 'liberar', pedido: p, valores } : { tipo: 'liberar', pedido: p };

describe('cartas no cofre', () => {
  it('liberar guarda o item, liga a área e não repete o mesmo envio', async () => {
    let c = await comAna();
    expect(precisaMandarChave(c.psicologas[0] as never, AGORA)).toBe(true);
    c = aplicarCarta(
      c,
      'ana-souza',
      libera(cadastro(1), { 'cad.profissao': { texto: 'Arquiteta' } }),
      'envio-0001',
      AGORA,
    );
    c = aplicarCarta(c, 'ana-souza', libera(cadastro(1)), 'envio-0001', AGORA);
    const ana = c.psicologas[0];
    expect(ana?.ligada).toBe(true);
    expect(ana?.itens).toHaveLength(1);
    expect(ana?.itens?.[0]?.valores).toEqual({ 'cad.profissao': { texto: 'Arquiteta' } });
    expect(precisaMandarChave(ana as never, AGORA)).toBe(false);
    // Outra agenda que não está na lista: ignora.
    expect(aplicarCarta(c, 'bia-lima', libera(diario(9)), 'envio-0009', AGORA)).toBe(c);
  });

  it('"Meu cadastro" novo substitui o anterior; diário fica depois de respondido', async () => {
    let c = await comAna();
    c = aplicarCarta(c, 'ana-souza', libera(cadastro(1)), 'envio-0001', AGORA);
    c = aplicarCarta(c, 'ana-souza', libera(diario(2)), 'envio-0002', AGORA);
    c = aplicarCarta(c, 'ana-souza', libera(cadastro(3)), 'envio-0003', AGORA);
    expect(c.psicologas[0]?.itens?.map((i) => i.pedido.id)).toEqual([id(2), id(3)]);
    c = itemRespondido(c, 'ana-souza', id(3));
    c = itemRespondido(c, 'ana-souza', id(2));
    expect(c.psicologas[0]?.itens?.map((i) => i.pedido.id)).toEqual([id(2)]);
  });

  it('recolher tira o item; desligar limpa tudo e liberar religa', async () => {
    let c = await comAna();
    c = aplicarCarta(c, 'ana-souza', libera(diario(2)), 'envio-0002', AGORA);
    c = aplicarCarta(c, 'ana-souza', libera(cadastro(1)), 'envio-0001', AGORA);
    c = aplicarCarta(c, 'ana-souza', { tipo: 'recolher', pedidoId: id(2) }, 'envio-0003', AGORA);
    expect(c.psicologas[0]?.itens?.map((i) => i.pedido.id)).toEqual([id(1)]);
    c = aplicarCarta(c, 'ana-souza', { tipo: 'desligar' }, 'envio-0004', AGORA);
    expect(c.psicologas[0]?.itens).toBeUndefined();
    expect(c.psicologas[0]?.desligadaEm).toBe(AGORA.toISOString());
    expect(precisaMandarChave(c.psicologas[0] as never, AGORA)).toBe(false);
    c = aplicarCarta(c, 'ana-souza', libera(cadastro(5)), 'envio-0005', AGORA);
    expect(c.psicologas[0]?.desligadaEm).toBeUndefined();
  });

  it('a chave vai de novo só depois de quase um dia, enquanto nada chegou', async () => {
    let c = await comAna();
    c = chaveEnviada(c, 'ana-souza', AGORA);
    const p = () => c.psicologas[0] as never;
    expect(precisaMandarChave(p(), new Date(AGORA.getTime() + 3_600_000))).toBe(false);
    expect(precisaMandarChave(p(), new Date(AGORA.getTime() + 21 * 3_600_000))).toBe(true);
  });

  it('ida e volta pelo arquivo: confere os itens e descarta o que foi mexido', async () => {
    let c = await comAna();
    c = aplicarCarta(
      c,
      'ana-souza',
      libera(cadastro(1), { 'cad.profissao': { texto: 'Arquiteta' } }),
      'envio-0001',
      AGORA,
    );
    c = aplicarCarta(c, 'ana-souza', libera(diario(2)), 'envio-0002', AGORA);
    const texto = JSON.parse(JSON.stringify(c));
    expect(await lerCofre(texto)).toEqual(c);
    texto.psicologas[0].itens.push({ pedido: { v: 1, id: 'nao-e-uuid' }, recebidoEm: 'x' });
    texto.psicologas[0].itens[0].valores['campo.que.nao.existe'] = { texto: 'x' };
    texto.psicologas[0].vistos.push('<script>');
    const relido = await lerCofre(texto);
    expect(relido?.psicologas[0]?.itens).toHaveLength(2);
    expect(relido?.psicologas[0]?.itens?.[0]?.valores).toEqual({
      'cad.profissao': { texto: 'Arquiteta' },
    });
    expect(relido?.psicologas[0]?.vistos).toEqual(['envio-0001', 'envio-0002']);
  });
});
