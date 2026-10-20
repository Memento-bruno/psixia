// "Verificar" = importar para um banco novo só em memória e devolver o relatório de conferência.
// Nada é gravado: nem no arquivo antigo, nem no aparelho. Serve para o banco real do Bruno.
import { aplicarMigracoes, type Banco } from '@psieasy/db';
import { type ExtrasLegado, hashArquivo, importarLegado, type Relatorio } from './importar';
import { conferirCabecalho } from './ler';

export interface AmbienteVerificacao {
  /** Abre uma cópia somente leitura dos bytes do arquivo antigo. */
  abrirCopia(bytes: Uint8Array): Banco;
  /** Cria um banco vazio só em memória. */
  abrirMemoria(): Banco;
}

export function verificarBytes(
  ambiente: AmbienteVerificacao,
  bytes: Uint8Array,
  nomeArquivo?: string,
  extras?: ExtrasLegado,
): Relatorio {
  conferirCabecalho(bytes);
  const origem = ambiente.abrirCopia(bytes);
  const destino = ambiente.abrirMemoria();
  try {
    aplicarMigracoes(destino);
    const r = importarLegado(origem, destino, {
      arquivoHash: hashArquivo(bytes),
      ...(nomeArquivo !== undefined && { nomeArquivo }),
      ...(extras !== undefined && { extras }),
    });
    return r.relatorio;
  } finally {
    origem.close();
    destino.close();
  }
}
