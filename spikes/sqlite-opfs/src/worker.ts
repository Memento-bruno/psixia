// Roda dentro de um Web Worker: o OPFS com acesso síncrono (usado pelo SQLite) só existe em workers.
import sqlite3InitModule, {
  type Database,
  type SAHPoolUtil,
  type Sqlite3Static,
} from '@aztec/sqlite3mc-wasm';
import { gerarPacientes, MARCADOR_TEXTO_CLINICO } from './synthetic';

const ARQUIVO = '/psieasy-prova1.db';
const POOL = 'opfs-sahpool';
// O SQLite3 Multiple Ciphers cifra embrulhando outro VFS: "multipleciphers-" + nome do VFS de baixo.
const VFS_CIFRADO = `multipleciphers-${POOL}`;

export type Pedido =
  | { tipo: 'info' }
  | { tipo: 'criar'; chaveHex: string; total: number }
  | { tipo: 'abrir'; chaveHex: string }
  | { tipo: 'conferirArquivo' }
  | { tipo: 'apagar' };

let sqlite3: Sqlite3Static;
let pool: SAHPoolUtil;

async function iniciar(): Promise<void> {
  if (sqlite3) return;
  // Só usamos o "opfs-sahpool". Os VFS "opfs" e "opfs-wl" tentariam subir um worker auxiliar que
  // não empacotamos; desligá-los evita erros no console quando a página está isolada (COOP/COEP).
  Object.assign(globalThis, {
    sqlite3ApiConfig: { disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true } } },
  });
  sqlite3 = await sqlite3InitModule();
  pool = await sqlite3.installOpfsSAHPoolVfs({ name: POOL, initialCapacity: 6 });
  const capi = sqlite3.capi as unknown as {
    sqlite3mc_vfs_create(vfs: string, padrao: number): number;
  };
  const rc = capi.sqlite3mc_vfs_create(POOL, 0);
  if (rc !== 0) throw new Error(`sqlite3mc_vfs_create falhou com código ${rc}`);
}

function abrirBanco(chaveHex: string): Database {
  const db = new sqlite3.oo1.DB({ filename: ARQUIVO, flags: 'c', vfs: VFS_CIFRADO });
  try {
    // ChaCha20-Poly1305 é o padrão do SQLite3MC; deixamos explícito para o ADR não depender de padrão.
    db.exec("PRAGMA cipher = 'chacha20'");
    db.exec(`PRAGMA hexkey = '${chaveHex}'`);
    // A chave errada só aparece na primeira leitura: forçamos uma aqui.
    db.selectValue('SELECT count(*) FROM sqlite_schema');
    return db;
  } catch (erro) {
    db.close();
    throw erro;
  }
}

function medir<T>(fn: () => T): [T, number] {
  const t0 = performance.now();
  const r = fn();
  return [r, Math.round((performance.now() - t0) * 10) / 10];
}

async function tratar(p: Pedido): Promise<unknown> {
  await iniciar();
  switch (p.tipo) {
    case 'info':
      return {
        sqlite: sqlite3.version.libVersion,
        sqlite3mc: (sqlite3.capi as unknown as { sqlite3mc_version(): string }).sqlite3mc_version(),
        vfs: VFS_CIFRADO,
        arquivos: pool.getFileNames(),
      };
    case 'criar': {
      await pool.wipeFiles();
      const [db, msAbrir] = medir(() => abrirBanco(p.chaveHex));
      const pacientes = gerarPacientes(p.total);
      const [, msGravar] = medir(() => {
        db.exec(`CREATE TABLE pacientes (
          id TEXT PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, nome TEXT NOT NULL,
          nascimento TEXT, evolucao TEXT)`);
        db.exec('CREATE INDEX pacientes_nome ON pacientes(nome)');
        db.transaction((t) => {
          const st = t.prepare('INSERT INTO pacientes VALUES (?,?,?,?,?)');
          for (const x of pacientes) {
            st.bind([x.id, x.codigo, x.nome, x.nascimento, x.evolucao]).stepReset();
          }
          st.finalize();
        });
      });
      db.close();
      return { msAbrir, msGravar, total: pacientes.length };
    }
    case 'abrir': {
      const [db, msAbrir] = medir(() => abrirBanco(p.chaveHex));
      try {
        const total = db.selectValue('SELECT count(*) FROM pacientes');
        const [lista, msLista] = medir(() =>
          db.selectObjects('SELECT id, codigo, nome FROM pacientes ORDER BY nome'),
        );
        return { msAbrir, msLista, total, primeiro: lista[0] };
      } finally {
        db.close();
      }
    }
    case 'conferirArquivo': {
      const bytes = await pool.exportFile(ARQUIVO);
      const cabecalho = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
      const marcador = new TextEncoder().encode(MARCADOR_TEXTO_CLINICO);
      return {
        tamanho: bytes.length,
        cabecalhoSqlitePuro: cabecalho.startsWith('SQLite format 3'),
        textoClinicoVisivel: contem(bytes, marcador),
      };
    }
    case 'apagar':
      await pool.wipeFiles();
      return { arquivos: pool.getFileNames() };
  }
}

function contem(dados: Uint8Array, agulha: Uint8Array): boolean {
  outer: for (let i = 0; i <= dados.length - agulha.length; i++) {
    for (let j = 0; j < agulha.length; j++) if (dados[i + j] !== agulha[j]) continue outer;
    return true;
  }
  return false;
}

self.onmessage = async (ev: MessageEvent<{ id: number; pedido: Pedido }>) => {
  const { id, pedido } = ev.data;
  try {
    self.postMessage({ id, ok: true, resultado: await tratar(pedido) });
  } catch (erro) {
    self.postMessage({ id, ok: false, erro: erro instanceof Error ? erro.message : String(erro) });
  }
};
