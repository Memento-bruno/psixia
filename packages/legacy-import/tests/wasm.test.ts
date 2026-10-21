// O verificador no navegador usa o SQLite3MC oficial em WebAssembly; aqui ele roda no Node e o
// relatório tem de sair igual ao do node:sqlite, para os mesmos bancos antigos inventados.

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { abrirBancoNode, abrirCopiaNode } from '@psieasy/db/node';
import { abrirBancoMemoria, abrirCopiaSomenteLeitura } from '@psieasy/db/wasm';
import { bancoLegadoPadrao, escreverBancoLegado, VARIANTES } from '@psieasy/legacy-fixtures';
import { iniciarSqlite3mcNode } from '@psieasy/sqlite3mc/node';
import { describe, expect, it } from 'vitest';
import { verificarBytes } from '../src';

const pasta = mkdtempSync(join(tmpdir(), 'psieasy-wasm-'));

function bytesDe(variante: (typeof VARIANTES)[number]) {
  const caminho = join(pasta, `${variante}.db`);
  const b = abrirBancoNode(caminho);
  escreverBancoLegado(b, bancoLegadoPadrao(variante, 60), variante);
  b.close();
  return new Uint8Array(readFileSync(caminho));
}

const semTempo = <T extends { duracaoMs: number }>(r: T) => ({ ...r, duracaoMs: 0 });

describe('verificador com o SQLite3MC oficial (WebAssembly)', async () => {
  const sqlite3 = await iniciarSqlite3mcNode();
  const wasm = {
    abrirCopia: (bytes: Uint8Array) => abrirCopiaSomenteLeitura(sqlite3, bytes),
    abrirMemoria: () => abrirBancoMemoria(sqlite3),
  };
  const node = { abrirCopia: abrirCopiaNode, abrirMemoria: () => abrirBancoNode() };

  for (const variante of VARIANTES) {
    it(`dá o mesmo relatório que o node:sqlite (${variante})`, () => {
      const bytes = bytesDe(variante);
      const r = verificarBytes(wasm, bytes, 'minhaclinica.db');
      expect(r.conferencia.ok).toBe(true);
      expect(semTempo(r)).toEqual(semTempo(verificarBytes(node, bytes, 'minhaclinica.db')));
    });
  }
});
