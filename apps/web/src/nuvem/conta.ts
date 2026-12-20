// Entrar na conta Google ou Microsoft do psicólogo, sem servidor nosso e sem chave secreta
// (fluxos da prova 2). O login abre numa janela à parte, que volta para /app/entrar/ e devolve o
// acesso a esta aba por um BroadcastChannel: assim o app não recarrega.
// Onde janelas não funcionam, dá para entrar "nesta janela": a página vai ao login e volta.
// No iPhone, o Psixia instalado na tela inicial e o Safari não enxergam o armazenamento um do
// outro: se o login voltar no Safari, a página de volta deixa o código com a ponte (recado, em
// servidor/ponte.ts) e o Psixia que pediu o busca lá. Desde 06/11 (ADR 0018), só depois de a
// psicóloga confirmar no Safari, que mostra um código de 6 números para ela digitar no Psixia: sem
// ele, a ponte não entrega o recado (um golpista que mandasse o link de um login começado por ele
// não tem como saber o código).
//
// O acesso dá permissão só à pasta do app na nuvem (Drive: drive.appdata; OneDrive:
// Files.ReadWrite.AppFolder), vale cerca de 1 hora e fica só na MEMÓRIA desta aba. Até 06/11 ficava
// no sessionStorage, que o Chrome grava no disco do perfil, com a renovação junto: quem copiasse o
// perfil levava o acesso a tudo. As renovações ficam só no banco cifrado (app/conta.ts).
// Exceção (26/10): para a Agenda do Google, se a ponte do Cloudflare (servidor/ponte.ts) tiver a
// chave secreta, o login troca o código por uma renovação, e o acesso se renova sozinho.
// Renovação que dura (Bruno, 26/11: "esse entre novamente não pode acontecer"): o Google só manda a
// renovação quando o login pede "consent"; o app pedia só no primeiro login, e todo login seguinte
// (reabrir, religar a agenda) voltava sem ela e vencia em 1 hora. Agora pede sempre que este
// aparelho não tem uma renovação que funcione (temRenovacao). E a Microsoft dá ao login feito só
// pelo navegador (SPA) uma renovação que morre em 24 horas, sem jeito de esticar: com a ponte da
// Microsoft ligada (servidor/ponte.ts, /api/microsoft/), o login volta em <app>/entrar/microsoft/,
// cadastrado no Entra como app de celular e computador, e a ponte troca o código e renova. Essa
// renovação dura 90 dias e recomeça a cada uso: quem usa o app não entra de novo.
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
   * Renova o acesso sem abrir o login de novo. Microsoft: pela ponte, 90 dias que recomeçam a cada
   * uso (começa com PREFIXO_PONTE_MS); só pelo navegador, 24 horas. Google (pela ponte): vale até a
   * psicóloga tirar a permissão (eram 7 dias enquanto o projeto do Google estava "em teste";
   * publicado, não vence mais).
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
/**
 * O Google já verificou o app? Sem a verificação, as permissões sensíveis (ler a agenda, editar
 * eventos, enviar pelo Gmail) mostram a tela "O Google não verificou este app" e valem para no
 * máximo 100 pessoas. Até lá (publicação de 18/11, sem domínio próprio), entrar pela conta Google
 * pede só a pasta do app (drive.appdata, não sensível): qualquer pessoa entra sem aviso e sem
 * teto. A agenda e o e-mail das campanhas continuam, cada um no seu login à parte, com o aviso.
 * Quando o Google verificar o app, trocar para true: a conta volta a ligar a agenda junto
 * (pedido do Bruno em 28/10).
 */
export const GOOGLE_VERIFICADO = false;
/** O que dizer antes de um login do Google que ainda mostra a tela de app não verificado. */
export const AVISO_GOOGLE_NAO_VERIFICADO =
  'O Google ainda está verificando o Psixia e pode mostrar a tela “O Google não verificou este app”. É esperado: toque em “Avançado” e depois no link “Acessar … (não seguro)”.';
// Cada permissão do Google num texto inteiro (20/12): a revisão do Google procura os escopos no
// código pelo endereço completo e, com os três juntos numa linha só, achou apenas o gmail.send.
const AGENDA_CRIADA = 'https://www.googleapis.com/auth/calendar.app.created';
const AGENDA_LER = 'https://www.googleapis.com/auth/calendar.readonly';
const AGENDA_EDITAR = 'https://www.googleapis.com/auth/calendar.events';
const AGENDA_GOOGLE = [AGENDA_CRIADA, AGENDA_LER, AGENDA_EDITAR].join(' ');
const ESCOPOS: Record<Finalidade, Record<Provedor, string>> = {
  nuvem: {
    google: 'https://www.googleapis.com/auth/drive.appdata',
    microsoft: 'https://graph.microsoft.com/Files.ReadWrite.AppFolder offline_access',
  },
  agenda: {
    // Criar a agenda "Psixia" e ler as outras, para os compromissos aparecerem na Agenda. E (31/10)
    // editar os eventos, para cancelar um compromisso pelo Psixia: opcional (ver EDITAR_EVENTOS).
    google: AGENDA_GOOGLE,
    microsoft: 'https://graph.microsoft.com/Calendars.ReadWrite offline_access',
  },
  // Campanhas (30/10): enviar e-mail pela conta da psicóloga, um por paciente. Só enviar: o app
  // não lê a caixa de entrada.
  email: {
    google: 'https://www.googleapis.com/auth/gmail.send',
    microsoft: 'https://graph.microsoft.com/Mail.Send offline_access',
  },
  conta: {
    google: GOOGLE_VERIFICADO
      ? `https://www.googleapis.com/auth/drive.appdata ${AGENDA_GOOGLE}`
      : 'https://www.googleapis.com/auth/drive.appdata',
    microsoft:
      'https://graph.microsoft.com/Files.ReadWrite.AppFolder https://graph.microsoft.com/Calendars.ReadWrite offline_access',
  },
};
/** As permissões que o login pede (exportado para os testes). */
export const escoposDoLogin = (finalidade: Finalidade, provedor: Provedor) =>
  ESCOPOS[finalidade][provedor];
/**
 * Editar os eventos do Google (cancelar um compromisso pela Agenda, 31/10). Opcional: quem ligou a
 * agenda antes não tem, e quem desmarcar a caixa continua com a agenda funcionando; só o cancelar
 * de um evento do Google pede para entrar de novo.
 */
export const EDITAR_EVENTOS = AGENDA_EDITAR;
const OPCIONAIS = ['offline_access', EDITAR_EVENTOS];
const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0';
const PONTE = '/api/google';
const PONTE_MS = '/api/microsoft';
/**
 * A renovação da Microsoft que veio pela ponte só se renova pela ponte (a Microsoft recusa a do
 * navegador e vice-versa). Ela fica guardada com esta marca na frente; a ponte recebe sem a marca.
 */
export const PREFIXO_PONTE_MS = 'ponte:';
const pontes = new Map<string, Promise<boolean>>();
async function perguntarPonte(caminho: string): Promise<boolean> {
  let p = pontes.get(caminho);
  if (!p) {
    p = fetch(`${caminho}/estado`, { cache: 'no-store' })
      .then(async (r) => r.ok && ((await r.json()) as { pronto?: boolean }).pronto === true)
      .catch(() => false);
    pontes.set(caminho, p);
  }
  const pronta = await p;
  // Fora do ar agora (ou sem internet): pergunta de novo no próximo login.
  if (!pronta) pontes.delete(caminho);
  return pronta;
}
/** A ponte do Google existe neste site e já tem a chave secreta? */
export const pontePronta = () => perguntarPonte(PONTE);
/** A ponte da Microsoft está ligada (o endereço de volta dela já está cadastrado no Entra)? */
export const ponteMicrosoftPronta = () => perguntarPonte(PONTE_MS);

/**
 * Este aparelho tem uma renovação desta conta que ainda funciona? Só uma marca ("1"), nunca a
 * renovação em si, que fica só no banco cifrado. Sem a marca, o login do Google pede "consent",
 * o único jeito de ele mandar uma renovação nova.
 */
const chaveRenovacao = (provedor: Provedor, finalidade: Finalidade) =>
  `psixia.renovacao.${provedor}.${finalidade === 'conta' ? 'nuvem' : finalidade}`;
export function temRenovacao(provedor: Provedor, finalidade: Finalidade): boolean {
  if (typeof localStorage === 'undefined') return false;
  return lerJson<number>(localStorage, chaveRenovacao(provedor, finalidade)) === 1;
}
export function marcarRenovacao(provedor: Provedor, finalidade: Finalidade, tem: boolean) {
  if (typeof localStorage === 'undefined') return;
  gravar(localStorage, chaveRenovacao(provedor, finalidade), tem ? 1 : null);
}
/**
 * Sem a ponte, o Google só entrega o acesso no próprio endereço de volta (#access_token=…), que
 * fica no histórico do navegador (revisão de segurança, 06/11). No app publicado, sem a ponte o
 * login do Google fica fora do ar; o atalho antigo vale só no servidor de desenvolvimento e no build
 * dos testes de tela, que não têm a ponte.
 */
const LOGIN_SEM_PONTE = import.meta.env.DEV || __TESTE__;
export const LOGIN_FORA_DO_AR = 'O login está fora do ar agora. Tente de novo em alguns minutos.';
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

/**
 * O endereço cadastrado no Google Cloud e no Microsoft Entra: <app>/entrar/. Com a ponte da
 * Microsoft, <app>/entrar/microsoft/, cadastrado no Entra como "celular e computador" (o
 * <app>/entrar/ é "aplicativo de página única", cuja renovação morre em 24 horas).
 */
export function enderecoDeVolta(sub?: 'microsoft'): string {
  const caminho = location.pathname
    .replace(/entrar\/(microsoft\/)?(index\.html)?$/, '')
    .replace(/[^/]*$/, '');
  return `${location.origin}${caminho}entrar/${sub ? `${sub}/` : ''}`;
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
 * tem como revogar a partir do navegador (o acesso vence sozinho em 1 hora; a renovação some com o
 * banco deste aparelho, e a psicóloga pode tirar a permissão em account.microsoft.com).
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
  /** O código vai para a ponte da Microsoft (o login voltou em <app>/entrar/microsoft/). */
  ponte?: boolean;
  /** O endereço de volta deste login (a troca do código tem de mandar o mesmo). */
  volta?: string;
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
    if (!LOGIN_SEM_PONTE) throw new Error(LOGIN_FORA_DO_AR);
    url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('response_type', 'token');
    url.searchParams.set('scope', escoposDoLogin(finalidade, 'google'));
  } else {
    pedido.verificador = aleatorio();
    const desafio = base64url(
      new Uint8Array(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pedido.verificador)),
      ),
    );
    if (comPonte) {
      url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.searchParams.set('scope', escoposDoLogin(finalidade, 'google'));
      url.searchParams.set('access_type', 'offline');
      // Sem "consent", o Google só manda a renovação no primeiro login. Para abrir o app de novo
      // (reconectar) com a renovação já guardada neste aparelho, entra direto; sem ela (nunca veio,
      // ou o Google recusou), pede, senão o acesso vence em 1 hora e pede o login de novo.
      if (!reconectar || !temRenovacao('google', finalidade)) prompt.push('consent');
    } else {
      url = new URL(`${MS}/authorize`);
      url.searchParams.set('response_mode', 'query');
      url.searchParams.set('scope', escoposDoLogin(finalidade, 'microsoft'));
      if (await ponteMicrosoftPronta()) {
        pedido.ponte = true;
        pedido.volta = enderecoDeVolta('microsoft');
      }
    }
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('code_challenge', desafio);
    url.searchParams.set('code_challenge_method', 'S256');
  }
  if (mostrarListaDeContas(provedor, finalidade, reconectar)) prompt.push('select_account');
  if (prompt.length) url.searchParams.set('prompt', prompt.join(' '));
  url.searchParams.set('client_id', ID[provedor]);
  url.searchParams.set('redirect_uri', pedido.volta ?? enderecoDeVolta());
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

type ConteudoRecado = { codigo?: string; erro?: string; descricao?: string };

/** Uma olhada na ponte: o login de `estado` deixou recado? (O conteúdo só sai com o código.) */
async function recadoChegou(estado: string): Promise<boolean> {
  try {
    const r = await fetch(`${RECADO}?estado=${encodeURIComponent(estado)}`, { cache: 'no-store' });
    if (!r.ok || !r.headers.get('Content-Type')?.includes('application/json')) return false;
    return ((await r.json()) as { chegou?: boolean }).chegou === true;
  } catch {
    return false;
  }
}

/** Como termina a espera pelo código: o recado aberto, ou o login desistido (com o motivo). */
type FimDoCodigo = { recado: ConteudoRecado } | { erro: string };
/** Os logins cujo recado chegou e que esperam a psicóloga digitar o código que o Safari mostrou. */
const esperandoCodigo = new Map<string, (fim: FimDoCodigo | null) => void>();
const ouvintesCodigo = new Set<() => void>();
let primeiroEsperando: string | null = null;
function mudouEsperandoCodigo() {
  primeiroEsperando = esperandoCodigo.keys().next().value ?? null;
  for (const f of ouvintesCodigo) f();
}
/** O login que espera o código agora (o `state`), ou null. Para o useSyncExternalStore. */
export const loginEsperandoCodigo = (): string | null => primeiroEsperando;
export function ouvirLoginEsperandoCodigo(f: () => void): () => void {
  ouvintesCodigo.add(f);
  return () => ouvintesCodigo.delete(f);
}
function terminarEspera(estado: string, fim: FimDoCodigo | null) {
  const ok = esperandoCodigo.get(estado);
  if (!ok) return;
  esperandoCodigo.delete(estado);
  mudouEsperandoCodigo();
  ok(fim);
}
function esperarCodigo(estado: string, sinal: AbortSignal): Promise<FimDoCodigo | null> {
  return new Promise((ok) => {
    esperandoCodigo.set(estado, ok);
    mudouEsperandoCodigo();
    sinal.addEventListener('abort', () => terminarEspera(estado, null), { once: true });
  });
}

/** A psicóloga desistiu de digitar o código: o login termina sem acesso. */
export function desistirDoCodigo(estado: string) {
  terminarEspera(estado, { erro: 'O login foi cancelado.' });
}

const ERRO_CODIGO_ACABOU =
  'O código foi digitado errado muitas vezes ou o login venceu. Por segurança, este login foi cancelado. Entre de novo.';

/**
 * Manda à ponte o código que o Safari mostrou. `null` quando deu certo (o login continua sozinho)
 * ou acabou; senão, o texto a mostrar perto do campo.
 */
export async function enviarCodigoDoLogin(
  estado: string,
  digitado: string,
): Promise<string | null> {
  if (!esperandoCodigo.has(estado)) return null;
  const numero = digitado.replace(/\D/g, '');
  if (numero.length !== DIGITOS_DO_CODIGO) return 'O código tem 6 números. Confira no Safari.';
  let r: Response;
  let j: ConteudoRecado & { error?: string; restam?: number };
  try {
    r = await fetch(`${RECADO}/abrir?estado=${encodeURIComponent(estado)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numero }),
    });
    j = (await r.json()) as typeof j;
  } catch {
    return 'Não deu para conferir o código. Confira a internet e tente de novo.';
  }
  if (r.ok && (j.codigo || j.erro)) {
    terminarEspera(estado, { recado: j });
    return null;
  }
  if (r.status === 429) return 'Muitas tentativas seguidas. Espere um minuto e tente de novo.';
  if (r.status === 403 && j.error === 'numero' && (j.restam ?? 0) > 0)
    return `Código errado. Confira o código no Safari e digite de novo (${
      j.restam === 1 ? 'resta 1 tentativa' : `restam ${j.restam} tentativas`
    }).`;
  terminarEspera(estado, { erro: ERRO_CODIGO_ACABOU });
  return null;
}

/**
 * Espera o recado do login `estado` na ponte (só olha com o app na tela, a cada 2 a 5 segundos);
 * quando chega, pede o código que o Safari mostrou e transforma o recado em acesso com o
 * verificador guardado aqui. `null` se desistiu ou se o pedido sumiu.
 */
async function esperarRecado(estado: string, sinal: AbortSignal): Promise<Resposta | null> {
  if (!(await recadoDisponivel())) return null;
  const inicio = Date.now();
  while (!sinal.aborted) {
    if (document.visibilityState === 'visible' && (await recadoChegou(estado))) {
      const fim = await esperarCodigo(estado, sinal);
      if (!fim) return null;
      const pedido = lerJson<Pedido>(localStorage, pedidoGuardado(estado));
      gravar(localStorage, pedidoGuardado(estado), null);
      if (!pedido) return null;
      if ('erro' in fim) return { estado, erro: fim.erro };
      return responder(pedido, estado, new URLSearchParams(semVazios(fim.recado)));
    }
    // No primeiro meio minuto (quando o login costuma voltar), a cada 2 s; depois, a cada 5 s.
    await dormir(Date.now() - inicio < 30_000 ? 2000 : 5000, sinal);
  }
  return null;
}

const semVazios = (r: ConteudoRecado) => {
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
  if (acesso.renovacao) marcarRenovacao(acesso.provedor, finalidade, true);
  if (finalidade === 'nuvem') gravar(localStorage, CHAVE_PROVEDOR, acesso.provedor);
}

export async function renovarMicrosoft(
  renovacao: string,
  finalidade: Finalidade,
): Promise<Acesso | null> {
  const novo = await renovarMicrosoftSemMarcar(renovacao, finalidade);
  if (!novo) marcarRenovacao('microsoft', finalidade, false);
  return novo;
}

async function renovarMicrosoftSemMarcar(
  renovacao: string,
  finalidade: Finalidade,
): Promise<Acesso | null> {
  if (renovacao.startsWith(PREFIXO_PONTE_MS)) {
    const j = await pedirPonteMicrosoft({
      tipo: 'renovar',
      renovacao: renovacao.slice(PREFIXO_PONTE_MS.length),
      escopo: ESCOPOS[finalidade].microsoft,
    });
    const acesso = lerTokenMicrosoft(j, renovacao);
    if (acesso) return acesso;
    // Fora do ar, ocupada, ou a ponte desligada (503): passageiro, a renovação continua guardada.
    if (j.status === 429 || j.status >= 500 || j.status === 0)
      throw new Error(`A ponte da Microsoft não respondeu agora (${j.error ?? j.status}).`);
    // A Microsoft recusou (permissão tirada, senha trocada, 90 dias sem usar): entrar de novo.
    return null;
  }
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

/**
 * Pede à ponte da Microsoft (troca do código, ou renovação). Sem internet, status 0 (passageiro).
 */
async function pedirPonteMicrosoft(
  corpo:
    | { tipo: 'codigo'; codigo: string; verificador: string; volta: string; escopo: string }
    | { tipo: 'renovar'; renovacao: string; escopo: string },
): Promise<RespostaToken & { status: number }> {
  let r: Response;
  try {
    r = await fetch(`${PONTE_MS}/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    return { status: 0, error: 'sem_internet' };
  }
  return { ...((await r.json().catch(() => ({}))) as RespostaToken), status: r.status };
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
export async function renovarGoogle(
  renovacao: string,
  finalidade: Finalidade,
): Promise<Acesso | null> {
  const j = await pedirPonte({ tipo: 'renovar', renovacao });
  const acesso = lerTokenGoogle(j, renovacao);
  if (acesso) return acesso;
  // Só "invalid_grant" é recusa do Google (permissão tirada, ou a renovação venceu). O resto é
  // passageiro e não pode apagar a renovação de quem renovar naquela hora: a ponte sem o segredo
  // (503, numa troca do segredo), o Google fora do ar (temporarily_unavailable), pedidos demais
  // (429). Tenta de novo depois.
  if (j.error === 'invalid_grant') {
    marcarRenovacao('google', finalidade, false);
    return null;
  }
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
          : await renovarGoogle(a.renovacao, finalidade);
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

/**
 * `pelaPonte`: veio da ponte da Microsoft (a renovação nova ganha a marca; sem renovação nova,
 * fica a que já havia). Sem ele, veio direto do navegador.
 */
function lerTokenMicrosoft(j: RespostaToken, pelaPonte?: string | true): Acesso | null {
  if (!j.access_token) return null;
  const nova = j.refresh_token
    ? `${pelaPonte ? PREFIXO_PONTE_MS : ''}${j.refresh_token}`
    : typeof pelaPonte === 'string'
      ? pelaPonte
      : undefined;
  return {
    provedor: 'microsoft',
    token: j.access_token,
    expiraEm: Date.now() + (j.expires_in ?? 3600) * 1000,
    ...(nova ? { renovacao: nova } : {}),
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
  } else if (pedido.ponte) {
    const j = await pedirPonteMicrosoft({
      tipo: 'codigo',
      codigo: resposta.get('code') ?? '',
      verificador: pedido.verificador ?? '',
      volta: pedido.volta ?? enderecoDeVolta('microsoft'),
      escopo: ESCOPOS[pedido.finalidade ?? 'nuvem'].microsoft,
    });
    const acesso = lerTokenMicrosoft(j, true);
    if (acesso) r.acesso = acesso;
    else if (j.status === 0)
      r.erro = 'Não deu para falar com a Microsoft. Confira a internet e tente de novo.';
    else r.erro = `A Microsoft recusou: ${j.error_description ?? j.error ?? j.status}`;
  } else {
    try {
      const t = await fetch(`${MS}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: ID.microsoft,
          grant_type: 'authorization_code',
          code: resposta.get('code') ?? '',
          redirect_uri: pedido.volta ?? enderecoDeVolta(),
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

const DIGITOS_DO_CODIGO = 6;
const ESTADO_VALIDO = /^[A-Za-z0-9_-]{43}$/;

/** SHA-256 de "state:código", em hexadecimal: o mesmo cálculo de servidor/ponte.ts. */
export async function provaDoCodigo(estado: string, codigo: string): Promise<string> {
  const resumo = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`${estado}:${codigo}`),
  );
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 6 números sorteados, todos com a mesma chance. */
export function sortearCodigo(): string {
  const teto = 4_294_000_000; // o maior múltiplo de 1.000.000 abaixo de 2³²
  const v = new Uint32Array(1);
  do crypto.getRandomValues(v);
  while ((v[0] ?? teto) >= teto);
  return String((v[0] ?? 0) % 1_000_000).padStart(DIGITOS_DO_CODIGO, '0');
}

/**
 * O recado só existe para o iPhone e o iPad: lá, o Psixia instalado e o Safari não enxergam o
 * armazenamento um do outro. O iPad se apresenta como Mac, mas tem tela de toque.
 */
export function navegadorDoIphone(ua: string, toques: number): 'iPhone' | 'iPad' | null {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && toques > 1)) return 'iPad';
  if (/iPhone|iPod/.test(ua)) return 'iPhone';
  return null;
}

export const RECUSA_OUTRO_NAVEGADOR =
  'Este login não foi começado neste navegador. Feche esta página. Se alguém lhe mandou este link, não continue.';

/** O que a página de volta mostra. Com `confirmar`, `texto` é o aviso e há um botão. */
export type FimDoLogin = {
  texto: string;
  confirmar?: () => Promise<{ codigo: string } | { erro: string }>;
};

/**
 * O pedido não está aqui: no iPhone, em geral, o login voltou no Safari em vez do Psixia da tela
 * inicial. Mas é assim também que chega o golpe: um login começado por outra pessoa e mandado como
 * link (revisão de segurança, 06/11). Nada vai para a ponte sem a psicóloga confirmar, e só no
 * iPhone ou no iPad. Ao confirmar, o código do login vai para a ponte junto com o resumo de um
 * código de 6 números sorteado aqui, que aparece na tela para ela digitar no Psixia. Tokens nunca
 * vão.
 */
export function voltaSemPedido(
  estado: string,
  resposta: URLSearchParams,
  ua: string,
  toques: number,
): FimDoLogin {
  const codigo = resposta.get('code');
  if (!ESTADO_VALIDO.test(estado) || (!codigo && !resposta.has('error')))
    return { texto: 'Este login não foi pedido pelo Psixia. Feche esta janela e tente de novo.' };
  const aparelho = navegadorDoIphone(ua, toques);
  if (!aparelho) return { texto: RECUSA_OUTRO_NAVEGADOR };
  if (!codigo)
    return { texto: 'O login não terminou. Volte ao Psixia, toque em Cancelar e tente de novo.' };
  return {
    texto: `Só continue se você acabou de tocar em Entrar no Psixia instalado neste ${aparelho}. Nunca passe o código abaixo para ninguém, nem por WhatsApp.`,
    confirmar: () => deixarRecado(estado, codigo),
  };
}

async function deixarRecado(
  estado: string,
  codigo: string,
): Promise<{ codigo: string } | { erro: string }> {
  const numero = sortearCodigo();
  try {
    const r = await fetch(`${RECADO}?estado=${encodeURIComponent(estado)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codigo, prova: await provaDoCodigo(estado, numero) }),
    });
    if (!r.ok) throw new Error(String(r.status));
  } catch {
    return {
      erro: 'O login terminou num navegador diferente do Psixia e não deu para avisá-lo. Volte ao Psixia e tente de novo.',
    };
  }
  return { codigo: numero };
}

/**
 * Roda na página /entrar/, na volta do login: troca o código pelo acesso (Microsoft) e devolve à
 * aba do app. Devolve o que mostrar na página.
 */
export async function concluirLogin(): Promise<FimDoLogin> {
  const hash = new URLSearchParams(location.hash.slice(1));
  const consulta = new URLSearchParams(location.search);
  const resposta = hash.has('state') ? hash : consulta;
  const estado = resposta.get('state') ?? '';
  history.replaceState(null, '', location.pathname);
  const pedido = lerJson<Pedido>(localStorage, pedidoGuardado(estado));
  gravar(localStorage, pedidoGuardado(estado), null);
  if (!pedido)
    return voltaSemPedido(estado, resposta, navigator.userAgent, navigator.maxTouchPoints);

  if (pedido.modo === 'aqui') {
    // O acesso não passa pelo sessionStorage (vai para o disco): o app troca o código ao abrir.
    const v: Volta = { estado, pedido, resposta: Object.fromEntries(resposta) };
    gravar(sessionStorage, CHAVE_VOLTOU, v);
    const caminho = lerJson<string>(sessionStorage, CHAVE_VOLTA) ?? '';
    gravar(sessionStorage, CHAVE_VOLTA, null);
    // De <app>/entrar/ ou de <app>/entrar/microsoft/, volta a <app>/.
    location.replace(`${enderecoDeVolta().replace(/entrar\/$/, '')}${caminho}`);
    return { texto: 'Voltando ao Psixia…' };
  }
  const r = await responder(pedido, estado, resposta);
  const canal = new BroadcastChannel(CANAL);
  canal.postMessage(r);
  canal.close();
  if (r.erro) return { texto: r.erro };
  window.setTimeout(() => window.close(), 300);
  return { texto: 'Pronto. Pode fechar esta janela e voltar ao Psixia.' };
}
