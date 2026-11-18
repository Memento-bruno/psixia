// Endereço próprio do Psixia (Bruno, 18/11: psixia.com.br, no registro.br). Enquanto DOMINIO for null, tudo continua
// no workers.dev e nada aqui muda o app. Na virada (o Bruno comprou e o domínio está ligado aos
// Workers), basta pôr o domínio aqui e seguir a lista de publicar/dominio.md:
// - o app no endereço antigo mostra "O Psixia mudou de endereço" e só oferece ir para o novo
//   depois de tudo estar salvo na nuvem (o banco do navegador é preso ao endereço);
// - a agenda pública passa a ser agenda.<domínio>;
// - os links antigos da agenda e as páginas do site redirecionam (servidor/agenda, apps/site/mudou.js).

/** O domínio do Psixia, sem https:// (ex.: 'psixia.com.br'), ou null antes da virada. */
export const DOMINIO: string | null = null;

/** O endereço antigo do app e da agenda, no workers.dev do Cloudflare. */
const AGENDA_ANTIGA = 'https://psixia-agenda.brunofelixf.workers.dev';

/** O Worker da agenda pública (outra origem; ADR 0028, item 1). */
export const AGENDA_URL = DOMINIO ? `https://agenda.${DOMINIO}` : AGENDA_ANTIGA;

/** O app no endereço novo, ou null antes da virada. */
export const APP_NOVO = DOMINIO ? `https://${DOMINIO}/app/` : null;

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
