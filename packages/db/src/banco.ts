// O mínimo que o Psixia precisa de um SQLite. Cada ambiente tem o seu adaptador:
// node:sqlite (testes e linha de comando) e SQLite3 Multiple Ciphers em WebAssembly (navegador).
// Tudo é síncrono, como as duas bibliotecas por baixo: uma importação inteira cabe numa transação.

export type ValorSql = string | number | bigint | Uint8Array | null;
export type Linha = Record<string, ValorSql>;

export interface Banco {
  /** Executa um ou mais comandos sem parâmetros. */
  exec(sql: string): void;
  /** Executa um comando com parâmetros posicionais (`?`). */
  run(sql: string, params?: readonly ValorSql[]): void;
  /** Devolve todas as linhas de uma consulta. */
  all<T extends Linha = Linha>(sql: string, params?: readonly ValorSql[]): T[];
  close(): void;
}

const profundidade = new WeakMap<Banco, number>();

/**
 * Roda `fn` numa transação: se qualquer coisa falhar, nada do que ela gravou fica. Dentro de outra
 * transação vira um SAVEPOINT (06/11, envelope cifrado: receber uma resposta grava a aplicação ou o
 * documento e marca o pedido como usado, tudo ou nada).
 */
export function emTransacao<T>(banco: Banco, fn: () => T): T {
  const n = profundidade.get(banco) ?? 0;
  if (n > 0) {
    const nome = `psixia_t${n}`;
    banco.exec(`SAVEPOINT ${nome}`);
    profundidade.set(banco, n + 1);
    try {
      const r = fn();
      banco.exec(`RELEASE ${nome}`);
      return r;
    } catch (erro) {
      banco.exec(`ROLLBACK TO ${nome}`);
      banco.exec(`RELEASE ${nome}`);
      throw erro;
    } finally {
      profundidade.set(banco, n);
    }
  }
  banco.exec('BEGIN IMMEDIATE');
  profundidade.set(banco, 1);
  try {
    const r = fn();
    banco.exec('COMMIT');
    return r;
  } catch (erro) {
    banco.exec('ROLLBACK');
    throw erro;
  } finally {
    profundidade.delete(banco);
  }
}

/** Primeiro valor da primeira linha (ou `undefined`). */
export function valor<T extends ValorSql>(
  banco: Banco,
  sql: string,
  params?: readonly ValorSql[],
): T | undefined {
  const linha = banco.all(sql, params)[0];
  return linha === undefined ? undefined : (Object.values(linha)[0] as T);
}

/** Aspas de identificador do SQLite (nomes de tabela e coluna vindos de bancos antigos). */
export const identificador = (nome: string) => `"${nome.replaceAll('"', '""')}"`;
