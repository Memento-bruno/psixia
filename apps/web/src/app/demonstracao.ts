// Modo de demonstração (18/11/2026, só para a apresentação do Bruno; sai do ar às 18h de Brasília
// do mesmo dia). O endereço escondido é /app/?demo=<código>: sem link no site, fora das buscas
// (robots.txt + noindex). Abre um consultório inventado de 20 pacientes SÓ NA MEMÓRIA do navegador:
// nada vai para o disco, para uma conta Google/Outlook ou para a nuvem, e some ao fechar a aba.
export const CODIGO_DEMONSTRACAO = '7c30708f25c2e3becf497e65f3690f52';
export const PACIENTES_DEMONSTRACAO = 20;

/** A página foi aberta pelo endereço escondido (vale até a pessoa fechar a aba). */
export function pediuDemonstracao(): boolean {
  try {
    return new URLSearchParams(location.search).get('demo') === CODIGO_DEMONSTRACAO;
  } catch {
    return false;
  }
}

let ativa = false;
/** O banco aberto agora é o da demonstração. */
export const emDemonstracao = () => ativa;
export const ligarDemonstracao = () => {
  ativa = true;
};
export const desligarDemonstracao = () => {
  ativa = false;
};
