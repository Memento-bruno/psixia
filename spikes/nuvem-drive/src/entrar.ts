// Entrar na conta Google ou Microsoft sem biblioteca de terceiros e sem servidor nosso.
// A página vai até a tela de login do provedor e volta para o mesmo endereço com o acesso.
// - Google: fluxo "implícito" (o token volta no fim do endereço, depois do #). Não precisa de
//   chave secreta. Vale 1 hora; o app de verdade renova pela biblioteca oficial do Google.
// - Microsoft: código + PKCE, o fluxo indicado para páginas sem servidor. Troca o código pelo token
//   direto no servidor da Microsoft e recebe também um token de renovação.
// Os tokens ficam só nesta aba (sessionStorage) e vão embora ao fechá-la.

export type Provedor = 'google' | 'microsoft';

const ESCOPO_GOOGLE = 'https://www.googleapis.com/auth/drive.appdata';
const ESCOPO_MICROSOFT = 'https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access';
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0';

/** O endereço de volta precisa ser cadastrado igualzinho no Google Cloud e no Entra. */
export const enderecoDeVolta = () => `${location.origin}${location.pathname}`;

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const aleatorio = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function irParaLogin(provedor: Provedor, clientId: string): Promise<void> {
  const estado = aleatorio();
  sessionStorage.setItem('prova2-estado', JSON.stringify({ provedor, estado, clientId }));
  let url: URL;
  if (provedor === 'google') {
    url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('response_type', 'token');
    url.searchParams.set('scope', ESCOPO_GOOGLE);
  } else {
    const verificador = aleatorio();
    sessionStorage.setItem('prova2-pkce', verificador);
    const desafio = base64url(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))),
    );
    url = new URL(`${MS}/authorize`);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('response_mode', 'query');
    url.searchParams.set('scope', ESCOPO_MICROSOFT);
    url.searchParams.set('code_challenge', desafio);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  // Sempre mostra a lista de contas: no celular a Microsoft entrava sozinha com uma conta de
  // trabalho antiga que estava salva no aparelho.
  url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', enderecoDeVolta());
  url.searchParams.set('state', estado);
  location.assign(url);
}

export const tokenSalvo = (provedor: Provedor) =>
  sessionStorage.getItem(`prova2-token-${provedor}`);

export function sair(provedor: Provedor) {
  sessionStorage.removeItem(`prova2-token-${provedor}`);
}

/**
 * Ao voltar do login, guarda o token e limpa o endereço.
 * Devolve o provedor que acabou de entrar, ou null se a página não veio de um login.
 */
export async function concluirLogin(): Promise<Provedor | null> {
  const salvo = sessionStorage.getItem('prova2-estado');
  const hash = new URLSearchParams(location.hash.slice(1));
  const consulta = new URLSearchParams(location.search);
  const resposta = hash.has('state') ? hash : consulta.has('state') ? consulta : null;
  if (!resposta) return null;
  history.replaceState(null, '', enderecoDeVolta());
  sessionStorage.removeItem('prova2-estado');
  if (!salvo) throw new Error('Login sem pedido desta aba. Tente de novo.');
  const { provedor, estado, clientId } = JSON.parse(salvo) as {
    provedor: Provedor;
    estado: string;
    clientId: string;
  };
  if (resposta.get('state') !== estado)
    throw new Error('Resposta de login não confere. Tente de novo.');
  const erro = resposta.get('error');
  if (erro)
    throw new Error(`O ${provedor} recusou: ${erro} ${resposta.get('error_description') ?? ''}`);

  let token: string | null;
  if (provedor === 'google') {
    token = resposta.get('access_token');
  } else {
    const r = await fetch(`${MS}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code: resposta.get('code') ?? '',
        redirect_uri: enderecoDeVolta(),
        code_verifier: sessionStorage.getItem('prova2-pkce') ?? '',
        scope: ESCOPO_MICROSOFT,
      }),
    });
    sessionStorage.removeItem('prova2-pkce');
    const j = (await r.json()) as { access_token?: string; error_description?: string };
    if (!r.ok) throw new Error(`Microsoft recusou o código: ${j.error_description ?? r.status}`);
    token = j.access_token ?? null;
  }
  if (!token) throw new Error(`O ${provedor} não devolveu o acesso.`);
  sessionStorage.setItem(`prova2-token-${provedor}`, token);
  return provedor;
}
