// Roda a verificação fora da tela (Web Worker), com o mesmo SQLite do app no celular.
// O arquivo é lido em memória; nada é gravado no aparelho e nada sai do navegador.
import sqlite3InitModule from '@aztec/sqlite3mc-wasm';
import { abrirBancoMemoria, abrirCopiaSomenteLeitura } from '@psieasy/db/wasm';
import { ErroImportacao, type Relatorio, verificarBytes } from '@psieasy/legacy-import';

export type Resposta =
  | { ok: true; relatorio: Relatorio; sqlite: string }
  | { ok: false; codigo: string; mensagem: string };

const pronto = (async () => {
  Object.assign(globalThis, {
    sqlite3ApiConfig: { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true } } },
  });
  return sqlite3InitModule();
})();

self.onmessage = async (ev: MessageEvent<{ bytes: ArrayBuffer; nome: string }>) => {
  let resposta: Resposta;
  try {
    const sqlite3 = await pronto;
    const relatorio = verificarBytes(
      {
        abrirCopia: (bytes) => abrirCopiaSomenteLeitura(sqlite3, bytes),
        abrirMemoria: () => abrirBancoMemoria(sqlite3),
      },
      new Uint8Array(ev.data.bytes),
      ev.data.nome,
    );
    resposta = { ok: true, relatorio, sqlite: sqlite3.version.libVersion };
  } catch (erro) {
    resposta =
      erro instanceof ErroImportacao
        ? { ok: false, codigo: erro.codigo, mensagem: erro.message }
        : {
            ok: false,
            codigo: 'erro_inesperado',
            mensagem: String((erro as Error)?.message ?? erro),
          };
  }
  self.postMessage(resposta);
};
