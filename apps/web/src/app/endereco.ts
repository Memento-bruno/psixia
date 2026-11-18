// Endereço próprio do Psixia (Bruno, 18/11: psixia.com.br, no registro.br). Virada feita em 18/11
// ("Todas as páginas do aplicativo precisam estar em psixia.com.br"), seguindo publicar/dominio.md:
// - a agenda pública passa a ser agenda.<domínio>;
// - os links antigos da agenda e as páginas do site redirecionam (servidor/agenda, apps/site/mudou.js);
// - o app no endereço antigo mostra "O Psixia mudou de endereço" e só oferece ir para o novo
//   depois de tudo estar salvo na nuvem (o banco do navegador é preso ao endereço). Esse aviso
//   espera LOGIN_NO_DOMINIO: sem os endereços novos cadastrados no Google e na Microsoft, o login
//   no domínio falha (redirect_uri_mismatch) e ninguém deve ser mandado para lá.

/** O domínio do Psixia, sem https:// (ex.: 'psixia.com.br'), ou null antes da virada. */
export const DOMINIO: string | null = 'psixia.com.br';

/**
 * O login com Google e Microsoft já funciona no domínio (o Bruno cadastrou os endereços de volta;
 * conferido em 18/11 09h45 UTC: o Google aceita psixia.com.br/app/entrar/)?
 * Só então o app no endereço antigo manda as pessoas para o novo. Conferir com
 * https://accounts.google.com/o/oauth2/v2/auth?client_id=…&redirect_uri=https://psixia.com.br/app/entrar/
 * (não pode dar redirect_uri_mismatch).
 */
export const LOGIN_NO_DOMINIO = true;

/** O endereço antigo do app e da agenda, no workers.dev do Cloudflare. */
const AGENDA_ANTIGA = 'https://psixia-agenda.brunofelixf.workers.dev';

/** O Worker da agenda pública (outra origem; ADR 0028, item 1). */
export const AGENDA_URL = DOMINIO ? `https://agenda.${DOMINIO}` : AGENDA_ANTIGA;

/** O app no endereço novo, ou null antes da virada. */
export const APP_NOVO = DOMINIO && LOGIN_NO_DOMINIO ? `https://${DOMINIO}/app/` : null;

/** Este navegador abriu o app no endereço antigo, e o Psixia já mudou? */
export function noEnderecoAntigo(
  host: string = location.hostname,
  dominio: string | null = DOMINIO,
): boolean {
  return dominio !== null && host.endsWith('.workers.dev');
}

export type SituacaoMudanca =
  /** Sem sincronização: os dados estão só neste navegador. Precisa de um backup para levar. */
  | 'sem_nuvem'
  /** Ainda há alterações deste aparelho para subir (ou a sincronização está rodando). */
  | 'salvando'
  /** A última sincronização deu erro ou pediu login: resolver antes de mudar. */
  | 'parado'
  /** Tudo na nuvem: pode abrir o endereço novo e entrar com a mesma conta. */
  | 'pronto';

/** Pode ir para o endereço novo sem perder nada que estava só neste navegador? */
export function situacaoDaMudanca(
  s: { ligada: boolean; pendentes: number } | undefined,
  rodada: { tipo: string },
): SituacaoMudanca {
  if (!s?.ligada) return 'sem_nuvem';
  if (rodada.tipo === 'rodando') return 'salvando';
  if (rodada.tipo !== 'ok' && rodada.tipo !== 'parado') return 'parado';
  return s.pendentes > 0 ? 'salvando' : 'pronto';
}
