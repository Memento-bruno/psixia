// Entrar na conta Google ou Microsoft do psicólogo, sem servidor nosso e sem chave secreta
// (fluxos da prova 2). O login abre numa janela à parte, que volta para /app/entrar/ e devolve o
// acesso a esta aba por um BroadcastChannel: assim o app não recarrega e não pede a senha de novo.
// Onde janelas não funcionam (app instalado no iPhone), dá para entrar "nesta janela": a página vai
// ao login e volta, e aí o app pede a senha do PsiEasy de novo.
//
// O acesso dá permissão só à pasta do app na nuvem (Drive: drive.appdata; OneDrive:
// Files.ReadWrite.AppFolder), vale cerca de 1 hora e fica só nesta aba (sessionStorage).
import type { Provedor } from '../banco/protocolo';

export type Acesso = {
  provedor: Provedor;
  token: string;
  /** ms desde 1970. */
  expiraEm: number;
  /** Só Microsoft: renova o acesso sem abrir o login de novo (vale 24 horas). */
  renovacao?: string;
};

// Os IDs de cliente são públicos (aparecem no endereço de login).
const ID = {
  google: '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com',
  microsoft: '977b9d38-27c7-4a94-95bf-40ed054935f4',
} as const;
const ESCOPO_GOOGLE = 'https://www.googleapis.com/auth/drive.appdata';
const ESCOPO_MICROSOFT = 'https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access';
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const CANAL = 'psieasy-entrar';
const CHAVE_ACESSO = 'psieasy.nuvem.acesso';
const CHAVE_PROVEDOR = 'psieasy.nuvem.provedor';
const CHAVE_VOLTA = 'psieasy.nuvem.volta';
const pedidoGuardado = (estado: string) => `psieasy.entrar.${estado}`;

export const NOME_PROVEDOR: Record<Provedor, string> = {
  google: 'Google Drive',
  microsoft: 'OneDrive',
};

/** O endereço cadastrado no Google Cloud e no Microsoft Entra: <app>/entrar/. */
export function enderecoDeVolta(): string {
  const caminho = location.pathname.replace(/entrar\/(index\.html)?$/, '').replace(/[^/]*$/, '');
  return `${location.origin}${caminho}entrar/`;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const aleatorio = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

function lerJson<T>(armazenamento: Storage, chave: string): T | null {
  try {
    const v = armazenamento.getItem(chave);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

function gravar(armazenamento: Storage, chave: string, v: unknown) {
  try {
    if (v === null) armazenamento.removeItem(chave);
    else armazenamento.setItem(chave, JSON.stringify(v));
  } catch {
    // Sem armazenamento: o acesso vale só enquanto a página estiver aberta.
  }
}

export const provedorLembrado = () => lerJson<Provedor>(localStorage, CHAVE_PROVEDOR);
export const esquecerAcesso = () => gravar(sessionStorage, CHAVE_ACESSO, null);

type Pedido = { provedor: Provedor; verificador?: string; modo: 'janela' | 'aqui' };
export type Resposta = { estado: string; acesso?: Acesso; erro?: string };

async function montarLogin(provedor: Provedor, modo: Pedido['modo'], reconectar: boolean) {
  const estado = aleatorio();
  const pedido: Pedido = { provedor, modo };
  let url: URL;
  if (provedor === 'google') {
    url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('response_type', 'token');
    url.searchParams.set('scope', ESCOPO_GOOGLE);
  } else {
    pedido.verificador = aleatorio();
    const desafio = base64url(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pedido.verificador)),
      ),
    );
    url = new URL(`${MS}/authorize`);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('response_mode', 'query');
    url.searchParams.set('scope', ESCOPO_MICROSOFT);
    url.searchParams.set('code_challenge', desafio);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  // Na primeira vez, sempre mostra a lista de contas (no celular a Microsoft entrava sozinha com
  // uma conta de trabalho antiga). Para renovar, deixa o provedor entrar direto.
  if (!reconectar) url.searchParams.set('prompt', 'select_account');
  url.searchParams.set('client_id', ID[provedor]);
  url.searchParams.set('redirect_uri', enderecoDeVolta());
  url.searchParams.set('state', estado);
  gravar(localStorage, pedidoGuardado(estado), pedido);
  return { url, estado };
}

/**
 * Abre o login numa janela e espera o acesso. Precisa ser chamado direto de um toque (o navegador
 * bloqueia janelas abertas sozinhas).
 */
export async function entrarNaNuvem(provedor: Provedor, reconectar = false): Promise<Acesso> {
  const { url, estado } = await montarLogin(provedor, 'janela', reconectar);
  const canal = new BroadcastChannel(CANAL);
  const janela = window.open(url, 'psieasy-entrar', 'popup,width=480,height=680');
  if (!janela) {
    canal.close();
    throw new Error('janela_bloqueada');
  }
  return new Promise<Acesso>((ok, falhar) => {
    const desistir = window.setTimeout(() => {
      canal.close();
      falhar(new Error('O login demorou demais. Tente de novo.'));
    }, 10 * 60_000);
    canal.onmessage = (ev: MessageEvent<Resposta>) => {
      if (ev.data.estado !== estado) return;
      window.clearTimeout(desistir);
      canal.close();
      if (ev.data.acesso) {
        guardarAcesso(ev.data.acesso);
        ok(ev.data.acesso);
      } else {
        falhar(new Error(ev.data.erro ?? 'O login não terminou.'));
      }
    };
  });
}

/** Vai ao login nesta mesma janela (o app recarrega na volta e pede a senha do PsiEasy). */
export async function entrarNestaJanela(provedor: Provedor, reconectar = false): Promise<void> {
  const { url } = await montarLogin(provedor, 'aqui', reconectar);
  gravar(sessionStorage, CHAVE_VOLTA, location.hash);
  location.assign(url);
}

export function guardarAcesso(acesso: Acesso) {
  gravar(sessionStorage, CHAVE_ACESSO, acesso);
  gravar(localStorage, CHAVE_PROVEDOR, acesso.provedor);
}

async function renovarMicrosoft(renovacao: string): Promise<Acesso | null> {
  const r = await fetch(`${MS}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: ID.microsoft,
      grant_type: 'refresh_token',
      refresh_token: renovacao,
      scope: ESCOPO_MICROSOFT,
    }),
  });
  if (!r.ok) return null;
  return lerTokenMicrosoft((await r.json()) as RespostaToken);
}

/** Acesso ainda válido (renovado se der), ou null: aí é preciso entrar de novo. */
export async function acessoValido(): Promise<Acesso | null> {
  const a = lerJson<Acesso>(sessionStorage, CHAVE_ACESSO);
  if (!a) return null;
  if (a.expiraEm - 120_000 > Date.now()) return a;
  if (a.provedor === 'microsoft' && a.renovacao) {
    try {
      const novo = await renovarMicrosoft(a.renovacao);
      if (novo) {
        guardarAcesso(novo);
        return novo;
      }
    } catch {
      // Sem internet: tenta de novo na próxima rodada.
      return null;
    }
  }
  esquecerAcesso();
  return null;
}

type RespostaToken = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error_description?: string;
};

function lerTokenMicrosoft(j: RespostaToken): Acesso | null {
  if (!j.access_token) return null;
  return {
    provedor: 'microsoft',
    token: j.access_token,
    expiraEm: Date.now() + (j.expires_in ?? 3600) * 1000,
    ...(j.refresh_token ? { renovacao: j.refresh_token } : {}),
  };
}

/**
 * Roda na página /entrar/, na volta do login: troca o código pelo acesso (Microsoft) e devolve à
 * aba do app. Devolve o texto a mostrar na página.
 */
export async function concluirLogin(): Promise<string> {
  const hash = new URLSearchParams(location.hash.slice(1));
  const consulta = new URLSearchParams(location.search);
  const resposta = hash.has('state') ? hash : consulta;
  const estado = resposta.get('state') ?? '';
  history.replaceState(null, '', location.pathname);
  const pedido = lerJson<Pedido>(localStorage, pedidoGuardado(estado));
  gravar(localStorage, pedidoGuardado(estado), null);
  if (!pedido) return 'Este login não foi pedido pelo PsiEasy. Feche esta janela e tente de novo.';

  let r: Resposta = { estado };
  const erro = resposta.get('error');
  if (erro) {
    r.erro =
      erro === 'access_denied'
        ? 'A permissão não foi dada.'
        : `O login recusou: ${resposta.get('error_description') ?? erro}`;
  } else if (pedido.provedor === 'google') {
    const token = resposta.get('access_token');
    if (token) {
      r.acesso = {
        provedor: 'google',
        token,
        expiraEm: Date.now() + Number(resposta.get('expires_in') ?? 3600) * 1000,
      };
    } else r.erro = 'O Google não devolveu o acesso.';
  } else {
    try {
      const t = await fetch(`${MS}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: ID.microsoft,
          grant_type: 'authorization_code',
          code: resposta.get('code') ?? '',
          redirect_uri: enderecoDeVolta(),
          code_verifier: pedido.verificador ?? '',
          scope: ESCOPO_MICROSOFT,
        }),
      });
      const j = (await t.json()) as RespostaToken;
      const acesso = lerTokenMicrosoft(j);
      if (acesso) r.acesso = acesso;
      else r.erro = `A Microsoft recusou: ${j.error_description ?? t.status}`;
    } catch (e) {
      r = { estado, erro: `Não deu para falar com a Microsoft: ${(e as Error).message}` };
    }
  }

  if (pedido.modo === 'aqui') {
    if (r.acesso) guardarAcesso(r.acesso);
    const volta = lerJson<string>(sessionStorage, CHAVE_VOLTA) ?? '';
    gravar(sessionStorage, CHAVE_VOLTA, null);
    location.replace(`../${volta}`);
    return r.erro ?? 'Voltando ao PsiEasy…';
  }
  const canal = new BroadcastChannel(CANAL);
  canal.postMessage(r);
  canal.close();
  if (r.erro) return r.erro;
  window.setTimeout(() => window.close(), 300);
  return 'Pronto. Pode fechar esta janela e voltar ao PsiEasy.';
}
