// As listas de `configuracoes` guardadas item a item (ver itensConfig.ts). Ao abrir o banco, o que
// ainda está só na lista inteira (da versão anterior) ganha linha própria.
import { type Banco, emTransacao, uuidv7 } from '@psixia/db';
import { semCaptura } from '@psixia/sync';
import { LISTAS_CAMPANHAS } from './campanhas';
import { REATIVADOS } from './inativacao';
import { migrarListas } from './itensConfig';
import { CHAVE_IGNORADAS, IGNORADAS } from './palavras';

export const LISTAS_POR_ITEM = [...LISTAS_CAMPANHAS, REATIVADOS, IGNORADAS];

/** Onde a importação do app antigo gravava as palavras ignoradas da nuvem, até 06/11. */
export const CHAVE_IGNORADAS_IMPORTADAS = 'nuvem.palavras_ignoradas';

/**
 * As palavras ignoradas que vieram do app antigo ficavam numa chave que o app não lia. Se a lista
 * do app ainda não existe, ela nasce com essas palavras (com a mesma hora da linha importada, para
 * todos os aparelhos gravarem a mesma linha); depois `migrarListas` dá linha própria a cada uma.
 */
function trazerIgnoradasImportadas(banco: Banco) {
  const importada = banco.all<{ valor: string; atualizado_em: string }>(
    'SELECT valor, atualizado_em FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_IGNORADAS_IMPORTADAS],
  )[0];
  if (!importada) return;
  const jaTem = banco.all('SELECT 1 FROM configuracoes WHERE chave = ?', [CHAVE_IGNORADAS]).length;
  if (jaTem) return;
  emTransacao(banco, () =>
    semCaptura(banco, () => {
      banco.run(
        `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(chave) DO NOTHING`,
        [
          uuidv7(),
          importada.atualizado_em,
          importada.atualizado_em,
          CHAVE_IGNORADAS,
          importada.valor,
        ],
      );
      banco.run("DELETE FROM sync_local WHERE chave = 'registro.completo'");
    }),
  );
}

export const migrarListasPorItem = (banco: Banco) => {
  trazerIgnoradasImportadas(banco);
  return migrarListas(banco, LISTAS_POR_ITEM);
};
