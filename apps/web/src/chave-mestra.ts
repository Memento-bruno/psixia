// Parte PÚBLICA da chave mestra do suporte (ver packages/crypto/src/mestra.ts). Não é segredo: só
// tranca, não abre. A parte secreta fica só com o Bruno, fora do computador do dia a dia.
// Enquanto for null, o app não faz a cópia (a recuperação pelo suporte fica desligada).
// Nos testes de ponta a ponta (`vite build --mode e2e`), entra uma chave inventada pelos testes.
const PUBLICA: string | null = null;

export const CHAVE_MESTRA_PUBLICA: string | null =
  PUBLICA ?? ((import.meta.env.MODE === 'e2e' && import.meta.env.VITE_CHAVE_MESTRA_TESTE) || null);
