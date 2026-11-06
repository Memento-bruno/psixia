// Entrar na conta Google ou Microsoft do psicólogo, sem servidor nosso e sem chave secreta
// (fluxos da prova 2). O login abre numa janela à parte, que volta para /app/entrar/ e devolve o
// acesso a esta aba por um BroadcastChannel: assim o app não recarrega.
// Onde janelas não funcionam, dá para entrar "nesta janela": a página vai ao login e volta.
// No iPhone, o Psixia instalado na tela inicial e o Safari não enxergam o armazenamento um do
// outro: se o login voltar no Safari, a página de volta deixa o código com a ponte (recado, em
// servidor/ponte.ts) e o Psixia que pediu o busca lá. O código só vale com o verificador (PKCE),
// que nunca sai deste aparelho.
//
// O acesso dá permissão só à pasta do app na nuvem (Drive: drive.appdata; OneDrive:
// Files.ReadWrite.AppFolder), vale cerca de 1 hora e fica só na MEMÓRIA desta aba. Até 06/11 ficava
// no sessionStorage, que o Chrome grava no disco do perfil, com a renovação junto: quem copiasse o
// perfil levava o acesso a tudo. As renovações ficam só no banco cifrado (app/conta.ts).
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
  /** As permissões dadas (o Google deixa desmarcar algumas na tela de login). */
  escopos?: string;
};

// Os IDs de cliente são públicos (aparecem no endereço de login).
const ID = {
  google: '488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com',
  microsoft: '977b9d38-27c7-4a94-95bf-40ed054935f4',
} as const;
/**
 * Para que é o acesso: os dados cifrados na nuvem, a agenda, ou os dois juntos ("conta": entrar no
 * Psixia pela conta Google ou Microsoft já liga a agenda, pedido do Bruno em 28/10).
 */
export type Finalidade = 'nuvem' | 'agenda' | 'conta' | 'email';
const ESCOPOS: Record<Finalidade, Record<Provedor, string>> = {
  nuvem: {
    google: 'https://www.googleapis.com/auth/drive.appdata',
    microsoft: 'https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access',
  },
  agenda: {
    // Criar a agenda "Psixia" e ler as outras, para os compromissos aparecerem na Agenda. E (31/10)
    // editar os eventos, para cancelar um compromisso pelo Psixia: opcional (ver EDITAR_EVENTOS).
    google:
      'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
    microsoft: 'https://graph.microsoft.com/Calendars.ReadWrite offline_access',
  },
  // Campanhas (30/10): enviar e-mail pela conta da psicóloga, um por paciente. Só enviar: o app
  // não lê a caixa de entrada.
  email: {
    google: 'https://www.googleapis.com/auth/gmail.send',
    microsoft: 'https://graph.microsoft.com/Mail.Send offline_access',
  },
  conta: {
    google:
      'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/calendar.events',
    microsoft:
      'https://graph.microsoft.com/Files.ReadWrite.AppFolder https://graph.microsoft.com/Calendars.ReadWrite offline_access',
  },
};
/**
 * Editar os eventos do Google (cancelar um compromisso pela Agenda, 31/10). Opcional: quem ligou a
 * agenda antes não tem, e quem desmarcar a caixa continua com a agenda funcionando; só o cancelar
 * de um evento do Google pede para entrar de novo.
 */
export const EDITAR_EVENTOS = 'https://www.googleapis.com/auth/calendar.events';
const OPCIONAIS = ['offline_access', EDITAR_EVENTOS];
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
const CANAL = 'psixia-entrar';
const RECADO = '/api/recado';
/** Logins "nesta janela" ainda sem resposta: o recado pode chegar pela ponte. */
const CHAVE_PENDENTES = 'psixia.entrar.pendentes';
const VALIDADE_PEDIDO_MS = 10 * 60_000;
/**
 * O acesso da aba: um para a nuvem e, de cada conta (Google e Outlook juntos), um para a agenda e
 * um para o e-mail das campanhas. São também os nomes com que, até 06/11, ficavam no sessionStorage.
 */
const chaveAcesso = (finalidade: Exclude<Finalidade, 'conta'>, provedor: Provedor) =>
  finalidade === 'nuvem' ? 'psixia.nuvem.acesso' : `psixia.${finalidade}.acesso.${provedor}`;
const PROVEDORES: readonly Provedor[] = ['google', 'microsoft'];
/** Os acessos desta aba, só na memória: somem no F5, no bloqueio e ao fechar a aba. */
const acessos = new Map<string, Acesso>();
const CHAVE_PROVEDOR = 'psixia.nuvem.provedor';
const CHAVE_VOLTA = 'psixia.nuvem.volta';
/** O login "nesta janela" acabou de voltar com acesso (a tela que pediu continua sozinha). */
const CHAVE_VOLTOU = 'psixia.entrar.voltou';
const pedidoGuardado = (estado: string) => `psixia.entrar.${estado}`;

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
/** Sem `provedor`, esquece o das duas contas. */
export function esquecerAcesso(
  finalidade: Exclude<Finalidade, 'conta'> = 'nuvem',
  provedor?: Provedor,
) {
  for (const p of provedor ? [provedor] : PROVEDORES) acessos.delete(chaveAcesso(finalidade, p));
}

/** Bloquear, Sair e Sair e limpar: esquece da memória todos os acessos desta aba. */
export function esquecerAcessos() {
  acessos.clear();
}

/** Os acessos do Google que esta aba tem na memória (para revogar ao sair e limpar). */
export const tokensDoGoogle = () =>
  [...acessos.values()]
    .filter((a) => a.provedor === 'google')
    .flatMap((a) => [a.token, ...(a.renovacao ? [a.renovacao] : [])]);

/**
 * Até 06/11 os acessos (com a renovação) ficavam no sessionStorage, que vai para o disco: saem de
 * lá na primeira abertura desta versão.
 */
export function apagarAcessosAntigos() {
  for (const f of ['nuvem', 'agenda', 'email'] as const)
    for (const p of PROVEDORES) gravar(sessionStorage, chaveAcesso(f, p), null);
}

/**
 * Sair e limpar: tira do Google a permissão dada ao Psixia (renovação e acesso). Sem esperar mais
 * que uns segundos e sem falhar: a limpeza do navegador nunca para por causa disto. A Microsoft não
 * tem como revogar a partir do navegador (o acesso vence sozinho em 1 hora, a renovação em 24).
 */
export async function revogarNoGoogle(tokens: readonly string[]): Promise<void> {
  const revogar = async (token: string) => {
    try {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        // A resposta não importa: sem CORS, o pedido vai do mesmo jeito.
        mode: 'no-cors',
        cache: 'no-store',
        body: new URLSearchParams({ token }),
      });
    } catch {
      // Sem internet, ou o Google fora do ar: a limpeza segue.
    }
  };
  const prazo = new Promise<void>((ok) => setTimeout(ok, 4000));
  await Promise.race([Promise.all([...new Set(tokens)].map(revogar)), prazo]);
}

/** Esquece desta aba todo acesso com este token (de uma conta que não é a do consultório). */
export function esquecerToken(token: string) {
  for (const [chave, a] of acessos) if (a.token === token) acessos.delete(chave);
}

type Pedido = {
  provedor: Provedor;
  verificador?: string;
  modo: 'janela' | 'aqui';
  /** Sem ela (pedidos de antes da Agenda), é a nuvem. */
  finalidade?: Finalidade;
  criadoEm?: number;
};
export type Resposta = { estado: string; acesso?: Acesso; erro?: string };

/**
 * O login mostra a lista de contas, em vez de entrar direto na que o navegador lembra? Sempre na
 * primeira vez (no celular a Microsoft entrava sozinha com uma conta de trabalho antiga). Ao ligar
 * a agenda ou o e-mail, e em qualquer login da Microsoft, também ao reconectar: a Microsoft levava
 * direto para a conta da antiga empresa do Bruno (31/10). Só o Google, ao reabrir o app com a conta
 * de sempre, entra direto.
 */
export function mostrarListaDeContas(
  provedor: Provedor,
  finalidade: Finalidade,
  reconectar: boolean,
): boolean {
  if (!reconectar) return true;
  if (provedor === 'microsoft') return true;
  return finalidade === 'agenda' || finalidade === 'email';
}

async function montarLogin(
  provedor: Provedor,
  modo: Pedido['modo'],
  reconectar: boolean,
  finalidade: Finalidade,
) {
  const estado = aleatorio();
  const pedido: Pedido = { provedor, modo, finalidade, criadoEm: Date.now() };
  let url: URL;
  // Com a ponte, o Google também usa código + verificador (e o acesso se renova sozinho).
  const comPonte = provedor === 'google' && (await pontePronta());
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
      // Sem "consent", o Google só manda a renovação no primeiro login. Para abrir o app de novo
      // (reconectar), a renovação já está guardada: entra direto.
      if (!reconectar) prompt.push('consent');
    } else {
      url = new URL(`${MS}/authorize`);
      url.searchParams.set('response_mode', 'query');
      url.searchParams.set('scope', ESCOPOS[finalidade].microsoft);
    }
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('code_challenge', desafio);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  if (mostrarListaDeContas(provedor, finalidade, reconectar)) prompt.push('select_account');
  if (prompt.length) url.searchParams.set('prompt', prompt.join(' '));
  url.searchParams.set('client_id', ID[provedor]);
  url.searchParams.set('redirect_uri', enderecoDeVolta());
  url.searchParams.set('state', estado);
  limparPedidosVencidos();
  gravar(localStorage, pedidoGuardado(estado), pedido);
  return { url, estado };
}

/**
 * Login abandonado (janela fechada antes de terminar) deixava o pedido, com o verificador, no
 * localStorage para sempre. Ao pedir um login novo, os vencidos saem.
 */
function limparPedidosVencidos() {
  try {
    const prefixo = pedidoGuardado('');
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const chave = localStorage.key(i);
      if (!chave?.startsWith(prefixo) || chave === CHAVE_PENDENTES || chave === CHAVE_VOLTOU)
        continue;
      const p = lerJson<Pedido>(localStorage, chave);
      if (!p || Date.now() - (p.criadoEm ?? 0) >= VALIDADE_PEDIDO_MS)
        localStorage.removeItem(chave);
    }
  } catch {
    // Sem localStorage: nada guardado, nada a limpar.
  }
}

/**
 * Abre o login numa janela e espera o acesso. Precisa ser chamado direto de um toque (o navegador
 * bloqueia janelas abertas sozinhas).
 */
export async function entrarNaNuvem(
  provedor: Provedor,
  reconectar = false,
  finalidade: Finalidade = 'nuvem',
  cancelar?: AbortSignal,
): Promise<Acesso> {
  // A janela abre já, ainda dentro do toque, e só depois recebe o endereço do login: o Safari do
  // iPhone bloqueia a janela aberta depois de qualquer espera (Bruno, 28/10).
  const janela = window.open('', 'psixia-entrar', 'popup,width=480,height=680');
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
  const parar = new AbortController();
  return new Promise<Acesso>((ok, falhar) => {
    const desistir = window.setTimeout(() => {
      terminar();
      falhar(new Error('O login demorou demais. Tente de novo.'));
    }, VALIDADE_PEDIDO_MS);
    function terminar() {
      window.clearTimeout(desistir);
      cancelar?.removeEventListener('abort', aoCancelar);
      canal.close();
      parar.abort();
    }
    // Fechou a janela sem entrar (teste geral, 03/11): o "Cancelar" da tela solta os botões. O
    // navegador nem sempre conta que a janela fechou (COOP do Google), por isso o botão.
    function aoCancelar() {
      terminar();
      try {
        janela?.close();
      } catch {
        // Janela de outro site: fechar pode ser recusado; já não importa.
      }
      falhar(new Error('cancelado'));
    }
    cancelar?.addEventListener('abort', aoCancelar);
    function receber(r: Resposta) {
      terminar();
      if (r.acesso) {
        guardarAcesso(r.acesso, finalidade);
        ok(r.acesso);
      } else {
        falhar(new Error(r.erro ?? 'O login não terminou.'));
      }
    }
    canal.onmessage = (ev: MessageEvent<Resposta>) => {
      if (ev.data.estado === estado) receber(ev.data);
    };
    // O login pode ter voltado em outro navegador (iPhone): aí a resposta vem pela ponte.
    void esperarRecado(estado, parar.signal).then((r) => r && receber(r));
  });
}

/** Vai ao login nesta mesma janela (o app recarrega na volta, e a tela que pediu continua). */
export async function entrarNestaJanela(
  provedor: Provedor,
  reconectar = false,
  finalidade: Finalidade = 'nuvem',
): Promise<void> {
  const { url, estado } = await montarLogin(provedor, 'aqui', reconectar, finalidade);
  gravar(sessionStorage, CHAVE_VOLTA, location.hash);
  gravar(localStorage, CHAVE_PENDENTES, [...pendentes(), estado]);
  location.assign(url);
}

function pendentes(): string[] {
  const lista = lerJson<string[]>(localStorage, CHAVE_PENDENTES) ?? [];
  return lista.filter((e) => {
    const p = lerJson<Pedido>(localStorage, pedidoGuardado(e));
    return p && Date.now() - (p.criadoEm ?? 0) < VALIDADE_PEDIDO_MS;
  });
}

const dormir = (ms: number, sinal?: AbortSignal) =>
  new Promise<void>((ok) => {
    const t = window.setTimeout(ok, ms);
    sinal?.addEventListener('abort', () => {
      window.clearTimeout(t);
      ok();
    });
  });

/** Uma olhada na ponte: o login de `estado` deixou recado? */
async function lerRecado(estado: string): Promise<{
  codigo?: string;
  erro?: string;
  descricao?: string;
} | null> {
  try {
    const r = await fetch(`${RECADO}?estado=${encodeURIComponent(estado)}`, { cache: 'no-store' });
    if (!r.ok || !r.headers.get('Content-Type')?.includes('application/json')) return null;
    const j = (await r.json()) as { codigo?: string; erro?: string; descricao?: string };
    return j.codigo || j.erro ? j : null;
  } catch {
    return null;
  }
}

/**
 * Espera o recado do login `estado` na ponte (só olha com o app na tela, a cada 2 a 5 segundos), e o
 * transforma em acesso com o verificador guardado aqui. `null` se desistiu ou se o pedido sumiu.
 */
async function esperarRecado(estado: string, sinal: AbortSignal): Promise<Resposta | null> {
  if (!(await recadoDisponivel())) return null;
  const inicio = Date.now();
  while (!sinal.aborted) {
    if (document.visibilityState === 'visible') {
      const r = await lerRecado(estado);
      if (r) {
        const pedido = lerJson<Pedido>(localStorage, pedidoGuardado(estado));
        gravar(localStorage, pedidoGuardado(estado), null);
        if (!pedido) return null;
        return responder(pedido, estado, new URLSearchParams(semVazios(r)));
      }
    }
    // No primeiro meio minuto (quando o login costuma voltar), a cada 2 s; depois, a cada 5 s.
    await dormir(Date.now() - inicio < 30_000 ? 2000 : 5000, sinal);
  }
  return null;
}

const semVazios = (r: { codigo?: string; erro?: string; descricao?: string }) => {
  const p: Record<string, string> = {};
  if (r.codigo) p.code = r.codigo;
  if (r.erro) p.error = r.erro;
  if (r.descricao) p.error_description = r.descricao;
  return p;
};

let comRecado: Promise<boolean> | null = null;
/** A ponte deste site guarda recados? (Nos testes e fora do Cloudflare, não.) */
function recadoDisponivel(): Promise<boolean> {
  comRecado ??= fetch(`${RECADO}?estado=${'0'.repeat(43)}`, { cache: 'no-store' })
    .then((r) => r.headers.get('Content-Type')?.includes('application/json') === true)
    .catch(() => false);
  return comRecado;
}

/**
 * A volta de um login "nesta janela": a página /entrar/ deixa aqui só o pedido e a resposta do
 * login (o código, que vale uma vez e só com o verificador), nunca o acesso, e o app faz a troca
 * ao abrir.
 */
type Volta = { estado: string; pedido: Pedido; resposta: Record<string, string> };
let volta: Promise<(Resposta & { finalidade: Finalidade }) | null> | null = null;
let voltaEntregue = false;

/** Troca (uma vez por abertura da página) o código do login "nesta janela" que acabou de voltar. */
function trocarVolta() {
  volta ??= (async () => {
    const v = lerJson<Volta>(sessionStorage, CHAVE_VOLTOU);
    gravar(sessionStorage, CHAVE_VOLTOU, null);
    // Sem `pedido`: o formato de antes de 06/11, com o acesso no sessionStorage (já apagado).
    if (!v?.pedido || !v.estado) return null;
    const finalidade = v.pedido.finalidade ?? 'nuvem';
    const r = await responder(v.pedido, v.estado, new URLSearchParams(v.resposta));
    if (r.acesso) guardarAcesso(r.acesso, finalidade);
    return { ...r, finalidade };
  })().catch(() => null);
  return volta;
}

/**
 * O resultado de um login "nesta janela" que acabou de voltar (uma vez só): a tela que pediu
 * continua de onde parou. Sem isso, a tela de bloqueio abriria sozinha com um acesso antigo da aba.
 */
export async function acessoQueVoltou(finalidade: Finalidade): Promise<Resposta | null> {
  const r = await trocarVolta();
  if (!r || r.finalidade !== finalidade || voltaEntregue) return null;
  voltaEntregue = true;
  return r;
}

/** Avisado quando um login "nesta janela" termina pela ponte (o app não recarregou). */
export const EVENTO_ACESSO = 'psixia-acesso';

/**
 * Ao abrir o app: um login "nesta janela" que voltou em outro navegador deixou recado na ponte.
 * Busca enquanto o pedido valer e guarda o acesso como se o login tivesse voltado aqui.
 */
export async function retomarLogins(): Promise<void> {
  void trocarVolta();
  const lista = pendentes();
  gravar(localStorage, CHAVE_PENDENTES, lista.length ? lista : null);
  for (const estado of lista) {
    const pedido = lerJson<Pedido>(localStorage, pedidoGuardado(estado));
    if (!pedido) continue;
    const parar = new AbortController();
    window.setTimeout(
      () => parar.abort(),
      Math.max(0, (pedido.criadoEm ?? 0) + VALIDADE_PEDIDO_MS - Date.now()),
    );
    void esperarRecado(estado, parar.signal).then((r) => {
      gravar(
        localStorage,
        CHAVE_PENDENTES,
        pendentes().filter((e) => e !== estado),
      );
      if (!r) return;
      if (r.acesso) guardarAcesso(r.acesso, pedido.finalidade ?? 'nuvem');
      window.dispatchEvent(
        new CustomEvent<Resposta & { finalidade: Finalidade }>(EVENTO_ACESSO, {
          detail: { ...r, finalidade: pedido.finalidade ?? 'nuvem' },
        }),
      );
    });
  }
}

/** O login pela conta deu também a permissão da agenda? */
export const deuAgenda = (a: Acesso) =>
  a.escopos === undefined ||
  ESCOPOS.agenda[a.provedor]
    .split(' ')
    .filter((e) => !OPCIONAIS.includes(e))
    .every((e) => a.escopos?.includes(e));

export function guardarAcesso(acesso: Acesso, finalidade: Finalidade = 'nuvem') {
  if (finalidade === 'conta') {
    guardarAcesso(acesso, 'nuvem');
    if (deuAgenda(acesso)) guardarAcesso(acesso, 'agenda');
    return;
  }
  acessos.set(chaveAcesso(finalidade, acesso.provedor), acesso);
  if (finalidade === 'nuvem') gravar(localStorage, CHAVE_PROVEDOR, acesso.provedor);
}

export async function renovarMicrosoft(
  renovacao: string,
  finalidade: Finalidade,
): Promise<Acesso | null> {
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
  // Fora do ar ou ocupada: passageiro, a renovação continua guardada e vale na próxima tentativa.
  if (r.status === 429 || r.status >= 500) {
    throw new Error(`A Microsoft não respondeu agora (código ${r.status}).`);
  }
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
    ...(j.scope ? { escopos: j.scope } : {}),
  };
}

/**
 * Renova o acesso do Google pela ponte. `null` quando o Google recusou (permissão tirada, ou a
 * renovação venceu): aí é preciso entrar de novo. Lança sem internet.
 */
export async function renovarGoogle(renovacao: string): Promise<Acesso | null> {
  const j = await pedirPonte({ tipo: 'renovar', renovacao });
  const acesso = lerTokenGoogle(j, renovacao);
  if (acesso) return acesso;
  // Só "invalid_grant" é recusa do Google (permissão tirada, ou a renovação venceu). O resto é
  // passageiro e não pode apagar a renovação de quem renovar naquela hora: a ponte sem o segredo
  // (503, numa troca do segredo), o Google fora do ar (temporarily_unavailable), pedidos demais
  // (429). Tenta de novo depois.
  if (j.error === 'invalid_grant') return null;
  throw new Error(
    j.status === 429
      ? 'A ponte do Google pediu para esperar um pouco.'
      : `A ponte do Google falhou (${j.error ?? j.status}).`,
  );
}

/** O acesso guardado nesta aba, se ainda vale por mais 2 minutos (sem renovar, sem internet). */
export function acessoGuardado(
  finalidade: Exclude<Finalidade, 'conta'>,
  provedor: Provedor = 'google',
): Acesso | null {
  const a = acessos.get(chaveAcesso(finalidade, provedor));
  return a && a.expiraEm - 120_000 > Date.now() ? a : null;
}

/** Acesso ainda válido (renovado se der), ou null: aí é preciso entrar de novo. */
export async function acessoValido(
  finalidade: Exclude<Finalidade, 'conta'> = 'nuvem',
  provedor: Provedor = 'google',
): Promise<Acesso | null> {
  // Um login "nesta janela" pode estar voltando agora: espera a troca do código.
  await trocarVolta();
  const a = acessos.get(chaveAcesso(finalidade, provedor));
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
  esquecerAcesso(finalidade, a.provedor);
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
    ...(j.scope ? { escopos: j.scope } : {}),
  };
}

/**
 * No Google, a tela de login deixa desmarcar permissões. Sem a de ler as agendas, os compromissos
 * não aparecem na Agenda do Psixia (Bruno, 27/10): avisa já no login, em vez de falhar calado.
 */
function faltaPermissao(dadas: string | undefined, finalidade: Finalidade | undefined) {
  if (dadas === undefined) return undefined;
  // Pela conta, só a pasta do app é obrigatória; sem a agenda, o Psixia funciona sem ela.
  const exigidos =
    finalidade === 'conta' ? ESCOPOS.nuvem.google : ESCOPOS[finalidade ?? 'nuvem'].google;
  const faltam = exigidos.split(' ').filter((e) => !OPCIONAIS.includes(e) && !dadas.includes(e));
  if (!faltam.length) return undefined;
  if (finalidade === 'email')
    return 'Faltou marcar a permissão de enviar e-mail na tela do Google. Entre de novo e marque a caixa.';
  return finalidade === 'agenda'
    ? 'Faltou marcar uma permissão na tela do Google. Entre de novo e marque as duas caixas (criar a agenda do Psixia e ver suas agendas).'
    : finalidade === 'conta'
      ? 'Faltou marcar a permissão do Google Drive na tela do Google: é lá que o Psixia guarda os dados, cifrados. Entre de novo e marque a caixa.'
      : 'Faltou marcar a permissão na tela do Google. Entre de novo e marque a caixa.';
}

/** Transforma a volta do login (código, acesso ou erro) em acesso, com o verificador guardado. */
async function responder(
  pedido: Pedido,
  estado: string,
  resposta: URLSearchParams,
): Promise<Resposta> {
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
      const escopos = resposta.get('scope');
      r.acesso = {
        provedor: 'google',
        token,
        expiraEm: Date.now() + Number(resposta.get('expires_in') ?? 3600) * 1000,
        ...(escopos ? { escopos } : {}),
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

  return r;
}

/**
 * O pedido não está aqui: em geral, o login voltou num navegador diferente do Psixia que pediu
 * (no iPhone, o Safari em vez do Psixia da tela inicial). Deixa o código com a ponte para o
 * Psixia buscar. Tokens nunca vão: só o código, que sem o verificador não abre nada.
 */
async function deixarRecado(estado: string, resposta: URLSearchParams): Promise<string> {
  const codigo = resposta.get('code');
  const erro = resposta.get('error');
  if (!estado || (!codigo && !erro)) {
    return 'Este login não foi pedido pelo Psixia. Feche esta janela e tente de novo.';
  }
  try {
    const r = await fetch(`${RECADO}?estado=${encodeURIComponent(estado)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(codigo ? { codigo } : {}),
        ...(erro ? { erro, descricao: resposta.get('error_description') ?? undefined } : {}),
      }),
    });
    if (!r.ok) throw new Error(String(r.status));
  } catch {
    return 'O login terminou num navegador diferente do Psixia e não deu para avisá-lo. Volte ao Psixia e tente de novo.';
  }
  return erro
    ? 'O login não terminou. Volte ao Psixia e tente de novo.'
    : 'Pronto. Volte ao Psixia (pelo ícone na tela inicial): o login continua lá sozinho.';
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
  if (!pedido) return deixarRecado(estado, resposta);

  if (pedido.modo === 'aqui') {
    // O acesso não passa pelo sessionStorage (vai para o disco): o app troca o código ao abrir.
    const v: Volta = { estado, pedido, resposta: Object.fromEntries(resposta) };
    gravar(sessionStorage, CHAVE_VOLTOU, v);
    const caminho = lerJson<string>(sessionStorage, CHAVE_VOLTA) ?? '';
    gravar(sessionStorage, CHAVE_VOLTA, null);
    location.replace(`../${caminho}`);
    return 'Voltando ao Psixia…';
  }
  const r = await responder(pedido, estado, resposta);
  const canal = new BroadcastChannel(CANAL);
  canal.postMessage(r);
  canal.close();
  if (r.erro) return r.erro;
  window.setTimeout(() => window.close(), 300);
  return 'Pronto. Pode fechar esta janela e voltar ao Psixia.';
}
