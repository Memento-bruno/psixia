import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { abrirBancoNode } from '@psieasy/db/node';
import { type BancoLegado, escreverBancoLegado, type Variante } from '@psieasy/legacy-fixtures';
import { hashArquivo, importarLegado, type OpcoesImportacao } from '../src';

export function legado(dados: BancoLegado, variante: Variante = 'v1.0.6.0'): Banco {
  const b = abrirBancoNode();
  escreverBancoLegado(b, dados, variante);
  return b;
}

export function novo(): Banco {
  const b = abrirBancoNode();
  aplicarMigracoes(b);
  return b;
}

export const hashDe = (texto: string) => hashArquivo(new TextEncoder().encode(texto));

export function importar(
  origem: Banco,
  destino: Banco = novo(),
  opcoes: Partial<OpcoesImportacao> = {},
) {
  const r = importarLegado(origem, destino, { arquivoHash: hashDe('teste'), ...opcoes });
  return { ...r, destino };
}
