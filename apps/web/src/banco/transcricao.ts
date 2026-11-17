// Configurações › Transcrição da sessão (pedido do Bruno, 02/11): de quem é a voz que o Psixia
// transcreve. Vale para todos os aparelhos da psicóloga (sincroniza como as outras configurações).
import { type Banco, uuidv7, valor } from '@psixia/db';

/** `ambas`: a psicóloga e o paciente. `paciente`: só o paciente (o melhor possível; ver a tela). */
export type VozesTranscricao = 'ambas' | 'paciente';

export const CHAVE_VOZES = 'transcricao.vozes';

export function vozesTranscricao(banco: Banco): VozesTranscricao {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_VOZES],
  );
  return v === 'paciente' ? 'paciente' : 'ambas';
}

export function salvarVozesTranscricao(banco: Banco, vozes: VozesTranscricao, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
    [uuidv7(), iso, iso, CHAVE_VOZES, vozes === 'paciente' ? 'paciente' : 'ambas'],
  );
}
