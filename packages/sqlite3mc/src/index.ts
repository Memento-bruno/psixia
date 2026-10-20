// SQLite3 Multiple Ciphers oficial (utelle), o motor do banco cifrado no navegador e no celular
// (ADR 0002). O sqlite3.mjs e o sqlite3.wasm em vendor/ vêm do zip da release, conferidos pelo
// SHA-256 de fonte.json.
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import fonte from '../fonte.json' with { type: 'json' };
import sqlite3InitModule, { type OpcoesInit } from '../vendor/sqlite3.mjs';

export type { Database, Sqlite3Static } from '@sqlite.org/sqlite-wasm';
export type { OpcoesInit };

/** Versões esperadas; `iniciarSqlite3mc` recusa um motor diferente do registrado. */
export const VERSAO_SQLITE3MC = fonte.versao;
export const VERSAO_SQLITE = fonte.sqlite;

// Escrito por extenso para o Vite copiar o .wasm para o build e trocar pelo endereço final.
const URL_WASM = new URL('../vendor/sqlite3.wasm', import.meta.url).href;

let iniciado: Promise<Sqlite3Static> | undefined;

/** Carrega o motor uma vez. O OPFS fica desligado: o app escolhe onde guardar o banco. */
export function iniciarSqlite3mc(opcoes: OpcoesInit = {}): Promise<Sqlite3Static> {
  iniciado ??= (async () => {
    Object.assign(globalThis, {
      sqlite3ApiConfig: { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true } } },
    });
    const sqlite3 = await sqlite3InitModule({
      print: () => {},
      locateFile: () => URL_WASM,
      ...opcoes,
    });
    const mc = versaoSqlite3mc(sqlite3);
    if (mc.split(/\s/)[0] !== VERSAO_SQLITE3MC || sqlite3.version.libVersion !== VERSAO_SQLITE) {
      throw new Error(
        `SQLite3MC inesperado: ${mc} / SQLite ${sqlite3.version.libVersion} (esperado ${VERSAO_SQLITE3MC} / ${VERSAO_SQLITE})`,
      );
    }
    return sqlite3;
  })();
  return iniciado;
}

/** Texto do `sqlite3mc_version()`, sem o nome, por exemplo "2.6.1". */
export function versaoSqlite3mc(sqlite3: Sqlite3Static): string {
  const db = new sqlite3.oo1.DB(':memory:');
  try {
    return String(db.selectValue('SELECT sqlite3mc_version()') ?? '').replace(
      /^SQLite3 Multiple Ciphers\s+/,
      '',
    );
  } finally {
    db.close();
  }
}
