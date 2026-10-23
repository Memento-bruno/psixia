// Identidade da clínica (Fase 5): a cor escolhida pela psicóloga. Fica em `configuracoes`, então
// sincroniza: escolhida no computador, o celular passa a usar a mesma. O logo continua em
// `arquivos` (Dados profissionais).
import { lerHex, paraHex } from '@psieasy/core';
import { type Banco, uuidv7, valor } from '@psieasy/db';

export const CHAVE_IDENTIDADE = 'identidade';

export type Identidade = {
  /** `#rrggbb`; `null` = a cor de sempre do Psixia. */
  cor: string | null;
};

export function obterIdentidade(banco: Banco): Identidade {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_IDENTIDADE],
  );
  const lida = v ? (JSON.parse(v) as Partial<Identidade>) : {};
  const rgb = typeof lida.cor === 'string' ? lerHex(lida.cor) : null;
  return { cor: rgb ? paraHex(rgb) : null };
}

export function salvarIdentidade(banco: Banco, id: Identidade, agora = new Date()): void {
  const rgb = id.cor ? lerHex(id.cor) : null;
  if (id.cor && !rgb) throw new Error('Cor inválida.');
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_IDENTIDADE, JSON.stringify({ cor: rgb ? paraHex(rgb) : null })],
  );
}
