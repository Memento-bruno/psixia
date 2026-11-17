// Listas guardadas item a item em `configuracoes`. A sincronização é campo a campo: com a lista
// inteira num `valor` só, dois aparelhos sem internet que mexem na lista ao mesmo tempo perdem a
// mudança de um deles (vence a última gravação da lista inteira). Por isso cada item fica numa linha
// própria, `<chave>:<item>`, que sincroniza sozinha. Tirar um item grava `null` nele, e o "tirou"
// também vai para os outros aparelhos.
//
// Os aparelhos que ainda estão na versão anterior só conhecem a linha da lista inteira (`<chave>`).
// Ela continua sendo gravada, com a lista como este aparelho a vê, e é lida junto: o item que só
// está nela (posto por um aparelho antigo) aparece; o item que tem linha própria vale pela linha.
// Ao abrir o banco, `migrarListas` dá linha própria aos itens que só estão na lista inteira, com o
// carimbo de "registrado depois" (ver packages/sync/src/semRegistro.ts): igual em todos os
// aparelhos, e perde para qualquer edição de verdade.
import { type Banco, emTransacao, uuidv7, valor } from '@psixia/db';
import { semCaptura } from '@psixia/sync';

export type ListaPorItem = {
  /** A chave da linha com a lista inteira (a da versão anterior). */
  chave: string;
  /** Os itens da lista inteira, como pares [item, valor]. */
  doLegado: (v: unknown) => [string, unknown][];
  /** A lista inteira a partir dos itens (o que os aparelhos com a versão anterior leem). */
  paraLegado: (itens: Map<string, unknown>) => unknown;
  /** Item que está nos dois lugares (opcional; sem ele, vale a linha do item). */
  juntar?: (doItem: unknown, doLegado: unknown) => unknown;
};

/** Para o `chave >= ? AND chave < ?` usar o índice da chave: ';' é o caractere depois de ':'. */
const faixa = (chave: string) => [`${chave}:`, `${chave};`] as const;

function lerJson(texto: string | null | undefined): unknown {
  if (texto === null || texto === undefined) return undefined;
  try {
    return JSON.parse(texto) as unknown;
  } catch {
    return undefined;
  }
}

function legado(banco: Banco, lista: ListaPorItem): [string, unknown][] {
  const v = lerJson(
    valor<string>(
      banco,
      'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
      [lista.chave],
    ),
  );
  if (v === undefined || v === null) return [];
  try {
    return lista.doLegado(v);
  } catch {
    return [];
  }
}

function linhasDosItens(banco: Banco, chave: string) {
  return banco.all<{ chave: string; valor: string; excluido_em: string | null }>(
    'SELECT chave, valor, excluido_em FROM configuracoes WHERE chave >= ? AND chave < ? ORDER BY chave',
    [...faixa(chave)],
  );
}

/** Os itens da lista: os da linha antiga com os de linha própria por cima (sem os tirados). */
export function lerItens(banco: Banco, lista: ListaPorItem): Map<string, unknown> {
  const itens = new Map<string, unknown>(legado(banco, lista));
  for (const l of linhasDosItens(banco, lista.chave)) {
    const item = l.chave.slice(lista.chave.length + 1);
    const v = l.excluido_em ? null : lerJson(l.valor);
    if (v === null || v === undefined) itens.delete(item);
    else itens.set(item, lista.juntar && itens.has(item) ? lista.juntar(v, itens.get(item)) : v);
  }
  return itens;
}

function gravarLinha(banco: Banco, chave: string, json: string, iso: string) {
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, chave, json],
  );
}

/**
 * Grava itens (`null` tira o item) e a lista inteira para os aparelhos com a versão anterior.
 * Não abre transação: pode ser chamada de dentro de uma.
 */
export function gravarItens(
  banco: Banco,
  lista: ListaPorItem,
  mudancas: Iterable<readonly [string, unknown]>,
  agora = new Date(),
): void {
  const iso = agora.toISOString();
  for (const [item, v] of mudancas)
    gravarLinha(banco, `${lista.chave}:${item}`, JSON.stringify(v ?? null), iso);
  gravarLinha(banco, lista.chave, JSON.stringify(lista.paraLegado(lerItens(banco, lista))), iso);
}

/** Os itens que mudaram de `atual` para `nova` (os que saíram viram `null`), para `gravarItens`. */
export function diferencas(
  atual: ReadonlyMap<string, unknown>,
  nova: ReadonlyMap<string, unknown>,
): [string, unknown][] {
  const saida: [string, unknown][] = [];
  for (const [item, v] of nova)
    if (JSON.stringify(atual.get(item)) !== JSON.stringify(v)) saida.push([item, v]);
  for (const item of atual.keys()) if (!nova.has(item)) saida.push([item, null]);
  return saida;
}

/** A lista já foi gravada alguma vez (inteira ou item a item)? */
export const temLista = (banco: Banco, chave: string) =>
  banco.all(
    'SELECT 1 FROM configuracoes WHERE (chave = ? OR (chave >= ? AND chave < ?)) AND excluido_em IS NULL LIMIT 1',
    [chave, ...faixa(chave)],
  ).length > 0;

/** Pares [item, valor] de um objeto `{ item: valor }` guardado inteiro. */
export const deObjeto = (v: unknown): [string, unknown][] =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v) : [];

/** Pares [item, valor] de uma lista guardada inteira (`porItem` dá o item de cada elemento). */
export const deLista =
  <T>(porItem: (e: T) => string, comValor: (e: T, i: number) => unknown = (e) => e) =>
  (v: unknown): [string, unknown][] =>
    Array.isArray(v) ? (v as T[]).map((e, i) => [porItem(e), comValor(e, i)]) : [];

/** Apaga de vez (só neste aparelho) as linhas próprias destes itens. */
export function apagarLinhasDosItens(banco: Banco, lista: ListaPorItem, itens: Iterable<string>) {
  for (const item of itens)
    banco.run('DELETE FROM configuracoes WHERE chave = ?', [`${lista.chave}:${item}`]);
}

/** Condição SQL (sem parâmetros) para a linha antiga e as linhas dos itens de uma lista. */
export const condicaoDaLista = (chave: string) => {
  const [de, ate] = faixa(chave).map((c) => `'${c.replaceAll("'", "''")}'`);
  return `(chave = '${chave.replaceAll("'", "''")}' OR (chave >= ${de} AND chave < ${ate}))`;
};

/**
 * Dá linha própria aos itens que só estão na lista inteira (gravada por esta versão antes da troca,
 * ou por um aparelho com a versão anterior). Pode rodar a cada abertura: o que já tem linha (mesmo
 * tirado) fica como está. As linhas entram sem captura e ganham o registro de "registrado depois"
 * na próxima rodada (iguais em todos os aparelhos, e perdem para qualquer edição de verdade).
 * Devolve quantos itens ganharam linha.
 */
export function migrarLista(banco: Banco, lista: ListaPorItem): number {
  const antiga = banco.all<{ atualizado_em: string }>(
    'SELECT atualizado_em FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [lista.chave],
  )[0];
  if (!antiga) return 0;
  const comLinha = new Set(linhasDosItens(banco, lista.chave).map((l) => l.chave));
  const faltam = legado(banco, lista).filter(
    ([item, v]) => v !== null && v !== undefined && !comLinha.has(`${lista.chave}:${item}`),
  );
  if (faltam.length === 0) return 0;
  // A hora da lista inteira (igual nos aparelhos que a receberam), para os aparelhos que migrarem a
  // mesma lista gravarem exatamente a mesma linha.
  const iso = antiga.atualizado_em;
  for (const [item, v] of faltam)
    banco.run(
      `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(chave) DO NOTHING`,
      [uuidv7(), iso, iso, `${lista.chave}:${item}`, JSON.stringify(v)],
    );
  return faltam.length;
}

/** `migrarLista` de várias listas, numa transação; o que entrou vai para os outros aparelhos. */
export function migrarListas(banco: Banco, listas: readonly ListaPorItem[]): number {
  return emTransacao(banco, () =>
    semCaptura(banco, () => {
      const total = listas.reduce((n, l) => n + migrarLista(banco, l), 0);
      // Como depois de uma importação: a próxima rodada registra o que entrou sem registro.
      if (total > 0) banco.run("DELETE FROM sync_local WHERE chave = 'registro.completo'");
      return total;
    }),
  );
}
