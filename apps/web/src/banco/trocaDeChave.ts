// Troca da chave dos dados deste aparelho, uma vez (item 7 da revisão de segurança de 06/11).
//
// Até 01/11 (PR #114) a chave do banco ficava no sessionStorage, que o Chrome grava no disco do
// perfil. Quem guardou uma cópia do perfil daquela época tem a chave, e ela abriria o banco deste
// aparelho para sempre. A troca grava uma CÓPIA do banco com uma chave nova num arquivo à parte,
// confere a cópia byte por byte (já decifrada), e só então troca o cofre. O banco antigo só sai
// depois (worker.ts, `trocarChaveSeAntiga`).
//
// Quem é quem:
// - /psieasy.db: o banco com a chave de antes (aparelhos que já existiam). Só ele é trocado.
// - /psixia.db: o banco com a chave trocada, ou criado já nesta versão (chave que nunca foi para o
//   sessionStorage).
// Os dois só existem juntos se a troca parou no meio (aba fechada, falta de luz). Então vale o que
// abre com a chave do cofre: veja `escolherArquivo` em worker.ts.
import type { Sqlite3Static } from '@psixia/sqlite3mc';

type BancoBruto = InstanceType<Sqlite3Static['oo1']['DB']>;

export const ARQUIVO_BANCO_ANTIGO = '/psieasy.db';
export const ARQUIVO_BANCO_NOVO = '/psixia.db';

/** O banco do app de verdade (e não um arquivo vazio, que o SQLite abre com qualquer chave). */
export function temDadosDoApp(db: BancoBruto): boolean {
  return (
    !!db.selectValue("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'pacientes'") &&
    Number(db.selectValue('PRAGMA user_version') ?? 0) > 0
  );
}

/**
 * Os dois bancos (já decifrados) são o mesmo, página por página. Só podem mudar: no cabeçalho, o
 * contador de alterações (bytes 24 a 27), o número do esquema (40 a 43) e o "válido para a
 * versão" (92 a 95), que o SQLite reescreve ao copiar; e, no fim de cada página, os bytes
 * reservados do SQLite3MC (o nonce e a etiqueta da cifra, que mudam a cada gravação).
 */
export function mesmoBanco(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length < 100) return false;
  const pagina = ((a[16] ?? 0) << 8) | (a[17] ?? 0) || 65_536;
  const reservado = a[20] ?? 0;
  if (b[16] !== a[16] || b[17] !== a[17] || b[20] !== reservado) return false;
  if (pagina < 512 || a.length % pagina !== 0 || reservado >= pagina / 2) return false;
  const livre = (i: number) =>
    (i >= 24 && i < 28) ||
    (i >= 40 && i < 44) ||
    (i >= 92 && i < 96) ||
    i % pagina >= pagina - reservado;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !livre(i)) return false;
  return true;
}

/**
 * Grava em `destino` (vazio) uma cópia do banco aberto em `origem`, cifrada com `chave`, pela API de
 * backup do SQLite (página por página; o SQLite3MC decifra com a chave de lá e cifra com a daqui).
 * Depois fecha a cópia, abre de novo com a chave e confere: o SQLite diz que ela está íntegra e,
 * decifrada, ela é igual ao original byte por byte. Devolve a cópia aberta (quem chama a fecha ou
 * passa a usá-la). Se algo falhar, apaga a cópia e lança: o original só é lido. A chave fica com
 * quem chama.
 */
export function gravarCopiaConferida(
  sqlite3: Sqlite3Static,
  abrir: (arquivo: string, chave: Uint8Array) => BancoBruto,
  apagar: (arquivo: string) => void,
  origem: BancoBruto,
  destino: string,
  chave: Uint8Array,
): BancoBruto {
  // A API de backup existe no motor, mas falta nos tipos do pacote.
  const capi = sqlite3.capi as Sqlite3Static['capi'] & {
    sqlite3_backup_init(destino: BancoBruto, d: string, origem: BancoBruto, o: string): number;
    sqlite3_backup_step(backup: unknown, paginas: number): number;
    sqlite3_backup_finish(backup: unknown): number;
  };
  let db: BancoBruto | null = null;
  let original: Uint8Array | null = null;
  let copia: Uint8Array | null = null;
  try {
    db = abrir(destino, chave);
    if (db.selectValue('SELECT count(*) FROM sqlite_schema') !== 0) {
      throw new Error('O arquivo da cópia já tinha dados.');
    }
    const backup = capi.sqlite3_backup_init(db, 'main', origem, 'main');
    if (!backup) throw new Error(`Cópia do banco: ${capi.sqlite3_errmsg(db)}`);
    const passo = capi.sqlite3_backup_step(backup, -1);
    const fim = capi.sqlite3_backup_finish(backup);
    if (passo !== capi.SQLITE_DONE || fim !== 0) {
      throw new Error(`Cópia do banco falhou (${passo}/${fim}).`);
    }
    db.close();
    db = null;
    db = abrir(destino, chave);
    if (!temDadosDoApp(db) || db.selectValue('PRAGMA integrity_check') !== 'ok') {
      throw new Error('A cópia do banco não passou na conferência do SQLite.');
    }
    original = capi.sqlite3_js_db_export(origem);
    copia = capi.sqlite3_js_db_export(db);
    if (!mesmoBanco(original, copia)) throw new Error('A cópia do banco não é igual ao original.');
    return db;
  } catch (erro) {
    try {
      db?.close();
    } catch {}
    apagar(destino);
    throw erro;
  } finally {
    original?.fill(0);
    copia?.fill(0);
  }
}
