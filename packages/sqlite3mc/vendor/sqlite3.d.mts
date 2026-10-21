// Tipos do sqlite3.mjs oficial (a API é a mesma do @sqlite.org/sqlite-wasm, mais as cifras).
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';

export interface OpcoesInit {
  /** Carrega o .wasm por conta própria (no Node, onde não há fetch de arquivo local). */
  instantiateWasm?: (
    imports: WebAssembly.Imports,
    pronto: (instancia: WebAssembly.Instance, modulo: WebAssembly.Module) => void,
  ) => object;
  /** Onde está o .wasm (o módulo monta o caminho com uma variável, que o Vite não enxerga). */
  locateFile?: (arquivo: string, prefixo: string) => string;
  print?: (...args: unknown[]) => void;
  printErr?: (...args: unknown[]) => void;
}

declare const sqlite3InitModule: (opcoes?: OpcoesInit) => Promise<Sqlite3Static>;
export default sqlite3InitModule;
