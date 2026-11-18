import { describe, expect, it } from 'vitest';
import { paraOEnderecoNovo } from '../../../../servidor/mudanca';

const manter = (c: string) => c.startsWith('/api/') || c.startsWith('/_/');
const pedido = (url: string, method = 'GET') => new Request(url, { method });

describe('mudança para o domínio próprio', () => {
  it('sem endereço novo, não faz nada', () => {
    expect(
      paraOEnderecoNovo(pedido('https://x.brunofelixf.workers.dev/ana'), undefined, manter),
    ).toBeNull();
  });
  it('manda a página do endereço antigo para o novo, com o caminho e a busca', () => {
    const r = paraOEnderecoNovo(
      pedido('https://psixia-agenda.brunofelixf.workers.dev/ana/curta?x=1'),
      'https://agenda.psixia.com.br/',
      manter,
    );
    expect(r?.status).toBe(301);
    expect(r?.headers.get('Location')).toBe('https://agenda.psixia.com.br/ana/curta?x=1');
  });
  it('mantém APIs, voltas do login, POST e o próprio endereço novo', () => {
    const novo = 'https://agenda.psixia.com.br';
    expect(paraOEnderecoNovo(pedido('https://a.b.workers.dev/api/x'), novo, manter)).toBeNull();
    expect(paraOEnderecoNovo(pedido('https://a.b.workers.dev/_/volta'), novo, manter)).toBeNull();
    expect(
      paraOEnderecoNovo(pedido('https://a.b.workers.dev/ana', 'POST'), novo, manter),
    ).toBeNull();
    expect(paraOEnderecoNovo(pedido('https://agenda.psixia.com.br/ana'), novo, manter)).toBeNull();
  });
});
