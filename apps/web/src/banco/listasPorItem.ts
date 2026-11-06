// As listas de `configuracoes` guardadas item a item (ver itensConfig.ts). Ao abrir o banco, o que
// ainda está só na lista inteira (da versão anterior) ganha linha própria.
import type { Banco } from '@psixia/db';
import { LISTAS_CAMPANHAS } from './campanhas';
import { REATIVADOS } from './inativacao';
import { migrarListas } from './itensConfig';
import { IGNORADAS } from './palavras';

export const LISTAS_POR_ITEM = [...LISTAS_CAMPANHAS, REATIVADOS, IGNORADAS];

export const migrarListasPorItem = (banco: Banco) => migrarListas(banco, LISTAS_POR_ITEM);
