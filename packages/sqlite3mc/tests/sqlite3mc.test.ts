import { describe, expect, it } from 'vitest';
import { VERSAO_SQLITE, VERSAO_SQLITE3MC, versaoSqlite3mc } from '../src/index';
import { iniciarSqlite3mcNode } from '../src/node';

const CHAVE = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';

describe('SQLite3MC oficial', async () => {
  const sqlite3 = await iniciarSqlite3mcNode();

  it('é a versão registrada em fonte.json', () => {
    expect(versaoSqlite3mc(sqlite3)).toBe(VERSAO_SQLITE3MC);
    expect(sqlite3.version.libVersion).toBe(VERSAO_SQLITE);
  });

  it('cifra o banco com ChaCha20 e só reabre com a chave certa', () => {
    // Arquivo no sistema de arquivos em memória do Emscripten (a cifra não vale para :memory:).
    const nome = '/teste-cifra.db';
    const pragmas = (chave: string) => `PRAGMA cipher = 'chacha20'; PRAGMA hexkey = '${chave}';`;
    const db = new sqlite3.oo1.DB(nome, 'c');
    db.exec(pragmas(CHAVE));
    db.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('segredo');");
    db.close();

    const abrir = (p: string) => {
      const d = new sqlite3.oo1.DB(nome, 'w');
      if (p) d.exec(p);
      return d;
    };
    const certo = abrir(pragmas(CHAVE));
    expect(certo.selectValue('SELECT x FROM t')).toBe('segredo');
    certo.close();

    const semChave = abrir('');
    expect(() => semChave.selectValue('SELECT x FROM t')).toThrow(/not a database|NOTADB/i);
    semChave.close();

    const errada = abrir(pragmas('ff'.repeat(32)));
    expect(() => errada.selectValue('SELECT x FROM t')).toThrow(/not a database|NOTADB/i);
    errada.close();
  });
});
