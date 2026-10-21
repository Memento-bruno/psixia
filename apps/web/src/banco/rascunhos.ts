// Rascunho do que está sendo digitado (a evolução, sobretudo), guardado no banco cifrado enquanto a
// psicóloga escreve. Se o app fechar, travar ou se bloquear no meio, nada se perde. Nunca vai para o
// localStorage: lá ficaria sem cifra.
import { type Banco, uuidv7, valor } from '@psieasy/db';

const chave = (nome: string) => `rascunho:${nome}`;

export function lerRascunho(
  banco: Banco,
  nome: string,
): { dados: unknown; salvoEm: string } | null {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chave(nome)],
  );
  return v ? (JSON.parse(v) as { dados: unknown; salvoEm: string }) : null;
}

/** `dados` nulo apaga o rascunho (a sessão foi salva ou descartada). */
export function salvarRascunho(banco: Banco, nome: string, dados: unknown, agora = new Date()) {
  const iso = agora.toISOString();
  if (dados === null) {
    banco.run('DELETE FROM configuracoes WHERE chave = ?', [chave(nome)]);
    return;
  }
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    [uuidv7(), iso, iso, chave(nome), JSON.stringify({ dados, salvoEm: iso })],
  );
}
