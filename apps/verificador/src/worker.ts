// Roda a verificação fora da tela (Web Worker), com o mesmo SQLite do app no celular.
// O arquivo é lido em memória; nada é gravado no aparelho e nada sai do navegador.
import { abrirBancoMemoria, abrirCopiaSomenteLeitura } from '@psieasy/db/wasm';
import { ErroImportacao, type Relatorio, verificarBytes } from '@psieasy/legacy-import';
import { iniciarSqlite3mc, VERSAO_SQLITE3MC } from '@psieasy/sqlite3mc';

export type Resposta =
  | { ok: true; relatorio: Relatorio; sqlite: string }
  | { ok: false; codigo: string; mensagem: string };

// SQLite3MC oficial, conferido pelo SHA-256 do zip da release (packages/sqlite3mc).
const pronto = iniciarSqlite3mc();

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
    resposta = {
      ok: true,
      relatorio,
      sqlite: `${sqlite3.version.libVersion}, SQLite3MC ${VERSAO_SQLITE3MC}`,
    };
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
