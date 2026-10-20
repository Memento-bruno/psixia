// Adaptador para o SQLite3 Multiple Ciphers em WebAssembly (o mesmo motor do app no celular,
// ADR 0002). Usado no navegador: verificador do banco antigo e, a partir da Fase 2, o app.
import type { Database, PreparedStatement, Sqlite3Static, SqlValue } from '@sqlite.org/sqlite-wasm';
import type { Banco, Linha, ValorSql } from '../banco';

export function adaptarBancoWasm(db: Database): Banco {
  const preparados = new Map<string, PreparedStatement>();
  const preparar = (sql: string) => {
    let st = preparados.get(sql);
    if (!st) {
      st = db.prepare(sql);
      preparados.set(sql, st);
    }
    return st;
  };
  const executar = (sql: string, params: readonly ValorSql[], coletar: boolean): Linha[] => {
    const st = preparar(sql);
    const linhas: Linha[] = [];
    try {
      if (params.length > 0) st.bind(params as SqlValue[]);
      while (st.step()) if (coletar) linhas.push(st.get({}) as Linha);
    } finally {
      st.reset(true);
    }
    return linhas;
  };
  return {
    exec: (sql) => {
      db.exec(sql);
    },
    run: (sql, params = []) => {
      executar(sql, params, false);
    },
    all: <T extends Linha>(sql: string, params: readonly ValorSql[] = []) =>
      executar(sql, params, true) as T[],
    close: () => {
      for (const st of preparados.values()) st.finalize();
      preparados.clear();
      db.close();
    },
  };
}

/**
 * Abre uma CÓPIA em memória de um arquivo SQLite (por exemplo o `minhaclinica.db` escolhido pelo
 * usuário), só para leitura. O arquivo original nunca é tocado e nada vai para o disco.
 */
export function abrirCopiaSomenteLeitura(sqlite3: Sqlite3Static, bytes: Uint8Array): Banco {
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  const ponteiro = sqlite3.wasm.allocFromTypedArray(bytes);
  const { capi } = sqlite3;
  const rc = capi.sqlite3_deserialize(
    db,
    'main',
    ponteiro,
    bytes.byteLength,
    bytes.byteLength,
    capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY,
  );
  if (rc !== 0) {
    db.close();
    throw new Error(`Não foi possível abrir a cópia do banco (código ${rc})`);
  }
  return adaptarBancoWasm(db);
}

/** Banco novo, vazio, só em memória (verificador: nada é gravado no aparelho). */
export function abrirBancoMemoria(sqlite3: Sqlite3Static): Banco {
  return adaptarBancoWasm(new sqlite3.oo1.DB(':memory:', 'c'));
}
