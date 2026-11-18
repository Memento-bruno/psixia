// Carrega uma parte do app que só é baixada no primeiro uso (o gerador de PDF, o leitor de PDF).
// Cada publicação nova troca o nome desses arquivos e o servidor só guarda os da versão atual. Uma
// aba aberta desde antes da publicação pede o nome antigo: o service worker ainda tem as últimas
// versões guardadas (sw.js), mas se não tiver, o navegador só diz "Failed to fetch dynamically
// imported module" (02/11). Aqui o erro vira um aviso que diz o que fazer.

export const AVISO_VERSAO_NOVA =
  'O Psixia foi atualizado enquanto esta tela estava aberta. Recarregue a página (F5) e tente de novo. Nada do que já foi salvo se perde.';

/** Erro do navegador quando o arquivo de uma parte do app não existe mais no servidor. */
export function ehFalhaAoCarregar(erro: unknown): boolean {
  const msg = erro instanceof Error ? erro.message : String(erro);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS/i.test(
    msg,
  );
}

export async function carregarModulo<T>(importar: () => Promise<T>): Promise<T> {
  try {
    return await importar();
  } catch (erro) {
    throw ehFalhaAoCarregar(erro) ? new Error(AVISO_VERSAO_NOVA) : erro;
  }
}
