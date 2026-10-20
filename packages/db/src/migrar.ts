// Aplica as migrações numeradas que faltam. Cada migração roda numa transação e grava uma linha em
// `schema_migrations`; o `PRAGMA user_version` acompanha o número, para qualquer ferramenta de
// SQLite saber a versão do banco. Usuários de versões diferentes sempre chegam ao mesmo schema.
import { type Banco, emTransacao, valor } from './banco';
import { MIGRACOES } from './migracoes.gerado';

export const VERSAO_ATUAL = MIGRACOES.length;

export function versaoDoBanco(banco: Banco): number {
  return Number(valor<number>(banco, 'PRAGMA user_version') ?? 0);
}

/** Liga as regras que o SQLite deixa desligadas por padrão. Rodar a cada conexão. */
export function configurarConexao(banco: Banco): void {
  banco.exec('PRAGMA foreign_keys = ON');
}

export function aplicarMigracoes(
  banco: Banco,
  agora: () => string = () => new Date().toISOString(),
) {
  configurarConexao(banco);
  const atual = versaoDoBanco(banco);
  if (atual > VERSAO_ATUAL) {
    throw new Error(
      `Este banco é da versão ${atual}, mais nova que este app (${VERSAO_ATUAL}). Atualize o PsiEasy.`,
    );
  }
  const aplicadas: number[] = [];
  for (const m of MIGRACOES) {
    if (m.versao <= atual) continue;
    emTransacao(banco, () => {
      for (const comando of m.comandos) banco.exec(comando);
      banco.run('INSERT INTO schema_migrations (versao, nome, aplicada_em) VALUES (?, ?, ?)', [
        m.versao,
        m.nome,
        agora(),
      ]);
      banco.exec(`PRAGMA user_version = ${m.versao}`);
    });
    aplicadas.push(m.versao);
  }
  return { de: atual, para: VERSAO_ATUAL, aplicadas };
}
