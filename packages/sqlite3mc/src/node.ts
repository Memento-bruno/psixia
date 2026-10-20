// No Node (testes e linha de comando) o .wasm é lido do disco, porque o módulo oficial tenta
// buscá-lo com fetch.
import { readFileSync } from 'node:fs';
import { iniciarSqlite3mc } from './index';

export function iniciarSqlite3mcNode() {
  const binario = readFileSync(new URL('../vendor/sqlite3.wasm', import.meta.url));
  return iniciarSqlite3mc({
    instantiateWasm: (imports, pronto) => {
      void WebAssembly.instantiate(binario, imports).then((r) => pronto(r.instance, r.module));
      return {};
    },
  });
}
