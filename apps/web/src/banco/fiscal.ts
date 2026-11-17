// O que a tela de recibos e notas (Receita Saúde e NFS-e) grava: a data de cada pagamento e a
// marca de "lançado no Receita Saúde". Um pagamento é uma ou mais sessões pagas no mesmo dia, ou
// uma parcela de pacote (app/fiscal.ts).
import { type Banco, emTransacao } from '@psixia/db';

export type IdsPagamento = { sessoes: readonly string[]; parcelas: readonly string[] };

const DATA = /^\d{4}-\d{2}-\d{2}$/;

/** Marca (ou desmarca, com `em` vazio) o pagamento como lançado no Receita Saúde em `em`. */
export function marcarLancadoReceitaSaude(
  banco: Banco,
  ids: IdsPagamento,
  em: string | null,
  agora = new Date(),
) {
  if (em && !DATA.test(em)) throw new Error('Data inválida.');
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids.sessoes)
      banco.run(
        'UPDATE sessoes SET receita_saude_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [em, iso, id],
      );
    for (const id of ids.parcelas)
      banco.run(
        'UPDATE parcelas_pacote SET receita_saude_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [em, iso, id],
      );
  });
}

/** Corrige a data em que o dinheiro entrou (só de quem está paga). */
export function definirDataPagamento(
  banco: Banco,
  ids: IdsPagamento,
  data: string,
  agora = new Date(),
) {
  if (!DATA.test(data)) throw new Error('Escolha a data do pagamento.');
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids.sessoes)
      banco.run(
        'UPDATE sessoes SET pago_em = ?, atualizado_em = ? WHERE id = ? AND paga = 1 AND excluido_em IS NULL',
        [data, iso, id],
      );
    for (const id of ids.parcelas)
      banco.run(
        'UPDATE parcelas_pacote SET pago_em = ?, atualizado_em = ? WHERE id = ? AND paga = 1 AND excluido_em IS NULL',
        [data, iso, id],
      );
  });
}

// ─── NFS-e emitida (grupo meet-nfse, 06/11) ──────────────────────────────────────────────────

/** O número da NFS-e: só algarismos (o Emissor Nacional numera as notas; a chave de acesso tem 50). */
export const NUMERO_NFSE = /^\d{1,50}$/;

/**
 * Marca o pagamento como "NFS-e emitida" com o número da nota, no dia `em`; com `numero` vazio,
 * desmarca. Fica no banco e sincroniza com os outros aparelhos (colunas de `sessoes` e
 * `parcelas_pacote`).
 */
export function marcarNfseEmitida(
  banco: Banco,
  ids: IdsPagamento,
  numero: string | null,
  em: string,
  agora = new Date(),
) {
  const n = numero?.replace(/[\s.-]/g, '') || null;
  if (n && !NUMERO_NFSE.test(n)) throw new Error('O número da NFS-e tem só algarismos.');
  if (n && !DATA.test(em)) throw new Error('Data inválida.');
  const iso = agora.toISOString();
  const dia = n ? em : null;
  emTransacao(banco, () => {
    for (const id of ids.sessoes)
      banco.run(
        'UPDATE sessoes SET nfse_numero = ?, nfse_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [n, dia, iso, id],
      );
    for (const id of ids.parcelas)
      banco.run(
        'UPDATE parcelas_pacote SET nfse_numero = ?, nfse_em = ?, atualizado_em = ? WHERE id = ? AND excluido_em IS NULL',
        [n, dia, iso, id],
      );
  });
}
