// Adaptador para o SQLite que vem com o Node (node:sqlite). Usado nos testes e no verificador de
// linha de comando. Não tem cifra: serve para ler o banco antigo e para bancos de teste.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Banco, Linha, ValorSql } from '../banco';

export interface OpcoesNode {
  /** Abre só para leitura (o banco antigo nunca é alterado). */
  somenteLeitura?: boolean;
}

export function abrirBancoNode(caminho = ':memory:', opcoes: OpcoesNode = {}): Banco {
  const db = new DatabaseSync(caminho, { readOnly: opcoes.somenteLeitura ?? false });
  const preparados = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  const preparar = (sql: string) => {
    let st = preparados.get(sql);
    if (!st) {
      st = db.prepare(sql);
      preparados.set(sql, st);
    }
    return st;
  };
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, params = []) => {
      preparar(sql).run(...(params as ValorSql[]));
    },
    all: <T extends Linha>(sql: string, params: readonly ValorSql[] = []) =>
      preparar(sql).all(...(params as ValorSql[])) as T[],
    close: () => db.close(),
  };
}

/**
 * Abre uma CÓPIA, só para leitura, de um arquivo SQLite dado em bytes. A cópia vai para uma pasta
 * temporária e é apagada ao fechar. O arquivo original nunca é aberto pelo SQLite.
 */
export function abrirCopiaNode(bytes: Uint8Array): Banco {
  const pasta = mkdtempSync(join(tmpdir(), 'psieasy-copia-'));
  const caminho = join(pasta, 'copia.db');
  writeFileSync(caminho, bytes);
  const banco = abrirBancoNode(caminho, { somenteLeitura: true });
  return {
    ...banco,
    close: () => {
      banco.close();
      rmSync(pasta, { recursive: true, force: true });
    },
  };
}
