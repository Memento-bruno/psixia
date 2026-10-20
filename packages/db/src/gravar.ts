// Gravação tipada sem depender de um driver do Drizzle: o nome das colunas vem do schema, os valores
// são conferidos pelo TypeScript (`$inferInsert`) e o comando preparado é reaproveitado.
import { getTableColumns, getTableName } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { type Banco, identificador, type ValorSql } from './banco';

function paraSql(v: unknown): ValorSql {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint') return v;
  if (v instanceof Uint8Array) return v;
  throw new TypeError(`Valor não suportado para o SQLite: ${typeof v}`);
}

/** Insere uma linha. Chaves ausentes ficam com o padrão da coluna. */
export function inserir<T extends SQLiteTable>(
  banco: Banco,
  tabela: T,
  valores: T['$inferInsert'],
): void {
  const colunas = getTableColumns(tabela);
  const nomes: string[] = [];
  const params: ValorSql[] = [];
  for (const [chave, v] of Object.entries(valores as Record<string, unknown>)) {
    if (v === undefined) continue;
    const coluna = colunas[chave];
    if (!coluna) throw new Error(`Coluna desconhecida em ${getTableName(tabela)}: ${chave}`);
    nomes.push(identificador(coluna.name));
    params.push(paraSql(v));
  }
  banco.run(
    `INSERT INTO ${identificador(getTableName(tabela))} (${nomes.join(', ')}) VALUES (${nomes
      .map(() => '?')
      .join(', ')})`,
    params,
  );
}
