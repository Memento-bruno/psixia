// A arrumação do Painel (quais widgets, em que ordem) fica na tabela `paineis`, que sincroniza:
// arrumado no computador, o celular mostra igual. Hoje é um painel só; se dois aparelhos criarem
// o seu sem internet, vale o alterado por último.
import { type Banco, inserir, schema, uuidv7 } from '@psieasy/db';

export function obterArrumacao(banco: Banco): unknown {
  const l = banco.all<{ layout: string }>(
    `SELECT layout FROM paineis WHERE excluido_em IS NULL ORDER BY atualizado_em DESC LIMIT 1`,
  )[0];
  if (!l) return null;
  try {
    return JSON.parse(l.layout);
  } catch {
    return null;
  }
}

export function salvarArrumacao(banco: Banco, arrumacao: unknown, agora = new Date()): void {
  const iso = agora.toISOString();
  const layout = JSON.stringify(arrumacao);
  const id = banco.all<{ id: string }>(
    'SELECT id FROM paineis WHERE excluido_em IS NULL ORDER BY atualizado_em DESC LIMIT 1',
  )[0]?.id;
  if (id) {
    banco.run('UPDATE paineis SET layout = ?, atualizado_em = ? WHERE id = ?', [layout, iso, id]);
    return;
  }
  inserir(banco, schema.paineis, {
    id: uuidv7(),
    criado_em: iso,
    atualizado_em: iso,
    nome: 'Painel',
    layout,
    ordem: 'a0',
  });
}
