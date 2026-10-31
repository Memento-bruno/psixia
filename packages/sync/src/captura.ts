// Captura das alterações por gatilhos do SQLite. Assim, toda tela e todo módulo que grava no banco
// entra no registro sem precisar lembrar de nada: um INSERT ou UPDATE numa tabela que sincroniza
// grava (tabela, linha, campo, valor) na fila `alteracoes_fila`. Depois o app carimba a fila
// (`carimbar`). Os gatilhos são refeitos a cada abertura a partir das colunas reais da tabela,
// então uma migração que acrescenta coluna já sai sincronizando.
import { type Banco, identificador as q } from '@psieasy/db';
import { TABELAS_SYNC } from './tabelas';

const PREFIXO = 'sync_';
const PAUSADA = "(SELECT valor FROM sync_local WHERE chave = 'captura.pausada') IS NULL";

/** Valor da coluna em JSON. Blob (logo, assinatura) vira {"$b": "<hex>"}. */
export const json = (coluna: string, linha = 'NEW') =>
  `CASE typeof(${linha}.${q(coluna)}) WHEN 'blob' THEN json_object('$b', hex(${linha}.${q(coluna)})) ELSE json_quote(${linha}.${q(coluna)}) END`;

export function colunasDaTabela(banco: Banco, tabela: string): string[] {
  return banco.all<{ name: string }>(`PRAGMA table_info(${q(tabela)})`).map((c) => c.name);
}

/** Expressão SQL (sobre NEW, ou outra `linha`) que identifica a linha em todos os aparelhos. */
export function expressaoDaChave(tabela: string, linha = 'NEW'): string {
  const chave = TABELAS_SYNC[tabela]?.chave;
  if (!chave) return `${linha}.id`;
  if (chave.length === 1) return `${linha}.${q(chave[0] as string)}`;
  return `json_array(${chave.map((c) => `${linha}.${q(c)}`).join(', ')})`;
}

export function instalarCaptura(banco: Banco): void {
  const antigos = banco.all<{ name: string }>(
    "SELECT name FROM sqlite_schema WHERE type = 'trigger' AND substr(name, 1, 5) = 'sync_'",
  );
  for (const g of antigos) banco.exec(`DROP TRIGGER ${q(g.name)}`);
  for (const [tabela, regra] of Object.entries(TABELAS_SYNC)) {
    const colunas = colunasDaTabela(banco, tabela).filter((c) => c !== 'id');
    if (colunas.length === 0) continue;
    const chave = expressaoDaChave(tabela);
    const quando = regra.local ? `${PAUSADA} AND NOT (${regra.local})` : PAUSADA;
    const linha = (c: string, condicao: string) =>
      `SELECT '${tabela}', ${chave}, '${c}', ${json(c)} WHERE ${condicao}`;
    const inserir = colunas.map((c) => linha(c, `NEW.${q(c)} IS NOT NULL`)).join(' UNION ALL ');
    const atualizar = colunas
      .map((c) => linha(c, `NEW.${q(c)} IS NOT OLD.${q(c)}`))
      .join(' UNION ALL ');
    banco.exec(`CREATE TRIGGER ${q(`${PREFIXO}ins_${tabela}`)} AFTER INSERT ON ${q(tabela)}
      WHEN ${quando} BEGIN
        INSERT INTO alteracoes_fila (tabela, registro_id, campo, valor) ${inserir};
      END`);
    banco.exec(`CREATE TRIGGER ${q(`${PREFIXO}upd_${tabela}`)} AFTER UPDATE ON ${q(tabela)}
      WHEN ${quando} BEGIN
        INSERT INTO alteracoes_fila (tabela, registro_id, campo, valor) ${atualizar};
      END`);
  }
}

/**
 * Roda `fn` sem registrar alterações (importação do app antigo, dados de exemplo, aplicar o que veio
 * de outro aparelho). Precisa rodar dentro de uma transação: se algo falhar, a pausa some junto.
 */
export function semCaptura<T>(banco: Banco, fn: () => T): T {
  banco.run("INSERT OR REPLACE INTO sync_local (chave, valor) VALUES ('captura.pausada', '1')");
  try {
    return fn();
  } finally {
    banco.run("DELETE FROM sync_local WHERE chave = 'captura.pausada'");
  }
}
