// Entrar na conta Google ou Microsoft do psicólogo, sem servidor nosso e sem chave secreta
// (fluxos da prova 2). O login abre numa janela à parte, que volta para /app/entrar/ e devolve o
// acesso a esta aba por um BroadcastChannel: assim o app não recarrega e não pede a senha de novo.
// Onde janelas não funcionam (app instalado no iPhone), dá para entrar "nesta janela": a página vai
// ao login e volta, e aí o app pede a senha do Psixia de novo.
//
// O acesso dá permissão só à pasta do app na nuvem (Drive: drive.appdata; OneDrive:
// Files.ReadWrite.AppFolder), vale cerca de 1 hora e fica só nesta aba (sessionStorage).
// Exceção (26/10): para a Agenda do Google, se a ponte do Cloudflare (servidor/ponte.ts) tiver a
// chave secreta, o login troca o código por uma renovação, e o acesso se renova sozinho.
// A Agenda (redesign, 2026-10-23) pede um acesso à parte, só para a agenda "Psixia" que o app cria
// (Google: calendar.app.created; Microsoft: Calendars.ReadWrite): dá para guardar os dados no
// Drive e a agenda no Outlook, ou só um dos dois.
import type { Provedor } from '../banco/protocolo';

export type Acesso = {
  provedor: Provedor;
  token: string;
  /** ms desde 1970. */
  expiraEm: number;
  /**
   * Renova o acesso sem abrir o login de novo. Microsoft: vale 24 horas. Google (só a Agenda, pela
   * ponte): vale até a psicóloga tirar a permissão (7 dias enquanto o app estiver "em teste").
   */
  renovacao?: string;
};

// Os IDs de cliente são públicos (aparecem no endereço de login).
const ID = {
  google: '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com',
  microsoft: '977b9d38-27c7-4a94-95bf-40ed054935f4',
} as const;
/** Para que é o acesso: os dados cifrados na nuvem, ou a agenda. */
export type Finalidade = 'nuvem' | 'agenda';
const ESCOPOS: Record<Finalidade, Record<Provedor, string>> = {
  nuvem: {
    google: 'https://www.googleapis.com/auth/drive.appdata',
    microsoft: 'https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access',
  },
  agenda: {
    // Criar a agenda "Psixia" e ler as outras, para os compromissos aparecerem na Agenda.
    google:
      'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly',
    microsoft: 'https://graph.microsoft.com/Calendars.ReadWrite offline_access',
  },
};
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const PONTE = '/api/google';
let ponte: Promise<boolean> | null = null;
/** A ponte do Google existe neste site e já tem a chave secreta? (Sem ela, login de 1 hora.) */
export function pontePronta(): Promise<boolean> {
  ponte ??= fetch(`${PONTE}/estado`, { cache: 'no-store' })
    .then(async (r) => r.ok && ((await r.json()) as { pronto?: boolean }).pronto === true)
    .catch(() => false);
  return ponte;
}
const CANAL = 'psieasy-entrar';
const CHAVE_ACESSO: Record<Finalidade, string> = {
  nuvem: 'psieasy.nuvem.acesso',
  agenda: 'psieasy.agenda.acesso',
};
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
export const esquecerAcesso = (finalidade: Finalidade = 'nuvem') =>
  gravar(sessionStorage, CHAVE_ACESSO[finalidade], null);

type Pedido = {
  provedor: Provedor;
  verificador?: string;
  modo: 'janela' | 'aqui';
  /** Sem ela (pedidos de antes da Agenda), é a nuvem. */
  finalidade?: Finalidade;
};
export type Resposta = { estado: string; acesso?: Acesso; erro?: string };

async function montarLogin(
  provedor: Provedor,
  modo: Pedido['modo'],
  reconectar: boolean,
  finalidade: Finalidade,
) {
  const estado = aleatorio();
  const pedido: Pedido = { provedor, modo, finalidade };
  let url: URL;
  const comPonte = provedor === 'google' && finalidade === 'agenda' && (await pontePronta());
  const prompt: string[] = [];
  if (provedor === 'google' && !comPonte) {
    url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('response_type', 'token');
    url.searchParams.set('scope', ESCOPOS[finalidade].google);
  } else {
    pedido.verificador = aleatorio();
    const desafio = base64url(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pedido.verificador)),
      ),
    );
    if (comPonte) {
      url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.searchParams.set('scope', ESCOPOS[finalidade].google);
      url.searchParams.set('access_type', 'offline');
      // Sem "consent", o Google só manda a renovação no primeiro login.
      prompt.push('consent');
    } else {
      url = new URL(`${MS}/authorize`);
      url.searchParams.set('response_mode', 'query');
      url.searchParams.set('scope', ESCOPOS[finalidade].microsoft);
    }
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('code_challenge', desafio);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  // Na primeira vez, sempre mostra a lista de contas (no celular a Microsoft entrava sozinha com
  // uma conta de trabalho antiga). Para renovar, deixa o provedor entrar direto.
  if (!reconectar) prompt.push('select_account');
  if (prompt.length) url.searchParams.set('prompt', prompt.join(' '));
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
export async function entrarNaNuvem(
  provedor: Provedor,
  reconectar = false,
  finalidade: Finalidade = 'nuvem',
): Promise<Acesso> {
  // A janela abre já, ainda dentro do toque, e só depois recebe o endereço do login: o Safari do
  // iPhone bloqueia a janela aberta depois de qualquer espera (Bruno, 28/10).
  const janela = window.open('', 'psieasy-entrar', 'popup,width=480,height=680');
  if (!janela) throw new Error('janela_bloqueada');
  let url: URL;
  let estado: string;
  try {
    ({ url, estado } = await montarLogin(provedor, 'janela', reconectar, finalidade));
  } catch (e) {
    janela.close();
    throw e;
  }
  janela.location.href = url.toString();
  const canal = new BroadcastChannel(CANAL);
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
        guardarAcesso(ev.data.acesso, finalidade);
        ok(ev.data.acesso);
      } else {
        falhar(new Error(ev.data.erro ?? 'O login não terminou.'));
      }
    };
  });
}

/** Vai ao login nesta mesma janela (o app recarrega na volta e pede a senha do Psixia). */
export async function entrarNestaJanela(
  provedor: Provedor,
  reconectar = false,
  finalidade: Finalidade = 'nuvem',
): Promise<void> {
  const { url } = await montarLogin(provedor, 'aqui', reconectar, finalidade);
  gravar(sessionStorage, CHAVE_VOLTA, location.hash);
  location.assign(url);
}

export function guardarAcesso(acesso: Acesso, finalidade: Finalidade = 'nuvem') {
  gravar(sessionStorage, CHAVE_ACESSO[finalidade], acesso);
  if (finalidade === 'nuvem') gravar(localStorage, CHAVE_PROVEDOR, acesso.provedor);
}

async function renovarMicrosoft(renovacao: string, finalidade: Finalidade): Promise<Acesso | null> {
  const r = await fetch(`${MS}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: ID.microsoft,
      grant_type: 'refresh_token',
      refresh_token: renovacao,
      scope: ESCOPOS[finalidade].microsoft,
    }),
  });
  if (!r.ok) return null;
  return lerTokenMicrosoft((await r.json()) as RespostaToken);
}

/** Pede à ponte o acesso do Google (troca do código, ou renovação). Lança se não der para falar. */
async function pedirPonte(
  corpo:
    | { tipo: 'codigo'; codigo: string; verificador: string; volta: string }
    | { tipo: 'renovar'; renovacao: string },
): Promise<RespostaToken & { status: number }> {
  const r = await fetch(`${PONTE}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  return { ...((await r.json().catch(() => ({}))) as RespostaToken), status: r.status };
}

function lerTokenGoogle(j: RespostaToken, renovacao?: string): Acesso | null {
  if (!j.access_token) return null;
  const nova = j.refresh_token ?? renovacao;
  return {
    provedor: 'google',
    token: j.access_token,
    expiraEm: Date.now() + (j.expires_in ?? 3600) * 1000,
    ...(nova ? { renovacao: nova } : {}),
  };
}

/**
 * Renova o acesso do Google pela ponte. `null` quando o Google recusou (permissão tirada, ou a
 * renovação venceu): aí é preciso entrar de novo. Lança sem internet.
 */
export async function renovarGoogle(renovacao: string): Promise<Acesso | null> {
  const j = await pedirPonte({ tipo: 'renovar', renovacao });
  if (j.status >= 500 && j.status !== 503) throw new Error('A ponte do Google falhou.');
  return lerTokenGoogle(j, renovacao);
}

/** Acesso ainda válido (renovado se der), ou null: aí é preciso entrar de novo. */
export async function acessoValido(finalidade: Finalidade = 'nuvem'): Promise<Acesso | null> {
  const a = lerJson<Acesso>(sessionStorage, CHAVE_ACESSO[finalidade]);
  if (!a) return null;
  if (a.expiraEm - 120_000 > Date.now()) return a;
  if (a.renovacao) {
    try {
      const novo =
        a.provedor === 'microsoft'
          ? await renovarMicrosoft(a.renovacao, finalidade)
          : await renovarGoogle(a.renovacao);
      if (novo) {
        guardarAcesso(novo, finalidade);
        return novo;
      }
    } catch {
      // Sem internet: tenta de novo na próxima rodada.
      return null;
    }
  }
  esquecerAcesso(finalidade);
  return null;
}

type RespostaToken = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  /** As permissões que a pessoa deu (no Google dá para desmarcar algumas na tela de login). */
  scope?: string;
  error?: string;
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
 * No Google, a tela de login deixa desmarcar permissões. Sem a de ler as agendas, os compromissos
 * não aparecem na Agenda do Psixia (Bruno, 27/10): avisa já no login, em vez de falhar calado.
 */
function faltaPermissao(dadas: string | undefined, finalidade: Finalidade | undefined) {
  if (dadas === undefined) return undefined;
  const faltam = ESCOPOS[finalidade ?? 'nuvem'].google.split(' ').filter((e) => !dadas.includes(e));
  if (!faltam.length) return undefined;
  return finalidade === 'agenda'
    ? 'Faltou marcar uma permissão na tela do Google. Entre de novo e marque as duas caixas (criar a agenda do Psixia e ver suas agendas).'
    : 'Faltou marcar a permissão na tela do Google. Entre de novo e marque a caixa.';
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
  if (!pedido) return 'Este login não foi pedido pelo Psixia. Feche esta janela e tente de novo.';

  let r: Resposta = { estado };
  const erro = resposta.get('error');
  if (erro) {
    r.erro =
      erro === 'access_denied'
        ? 'A permissão não foi dada.'
        : `O login recusou: ${resposta.get('error_description') ?? erro}`;
  } else if (pedido.provedor === 'google' && resposta.has('code')) {
    try {
      const j = await pedirPonte({
        tipo: 'codigo',
        codigo: resposta.get('code') ?? '',
        verificador: pedido.verificador ?? '',
        volta: enderecoDeVolta(),
      });
      const acesso = lerTokenGoogle(j);
      const falta = faltaPermissao(j.scope, pedido.finalidade);
      if (!acesso) r.erro = `O Google recusou: ${j.error_description ?? j.error ?? j.status}`;
      else if (falta) r.erro = falta;
      else r.acesso = acesso;
    } catch (e) {
      r = { estado, erro: `Não deu para falar com o Google: ${(e as Error).message}` };
    }
  } else if (pedido.provedor === 'google') {
    const token = resposta.get('access_token');
    const falta = faltaPermissao(resposta.get('scope') ?? undefined, pedido.finalidade);
    if (falta) r.erro = falta;
    else if (token) {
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
          scope: ESCOPOS[pedido.finalidade ?? 'nuvem'].microsoft,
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
    if (r.acesso) guardarAcesso(r.acesso, pedido.finalidade ?? 'nuvem');
    const volta = lerJson<string>(sessionStorage, CHAVE_VOLTA) ?? '';
    gravar(sessionStorage, CHAVE_VOLTA, null);
    location.replace(`../${volta}`);
    return r.erro ?? 'Voltando ao Psixia…';
  }
  const canal = new BroadcastChannel(CANAL);
  canal.postMessage(r);
  canal.close();
  if (r.erro) return r.erro;
  window.setTimeout(() => window.close(), 300);
  return 'Pronto. Pode fechar esta janela e voltar ao Psixia.';
}
