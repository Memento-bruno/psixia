// Contagem das chamadas do app ao Google e à Microsoft (monitor de uso do Bruno, 15/11).
//
// As chamadas ao Drive, à Agenda, ao Gmail e ao Graph da Microsoft saem do navegador de cada
// psicóloga e não passam pelo nosso Worker; só o app sabe quantas foram. Aqui cada chamada é
// contada na memória (sem e-mail, sem endereço, sem nada da pessoa) e o total é mandado a
// /api/uso (servidor/uso.ts) de vez em quando: ao abrir o app, ao esconder a aba e depois de um
// bom número de chamadas. Não há relógio de repetição (ADR 0024: nada de consulta a cada X minutos).
//
// É "melhor esforço": se o envio falhar (sem internet, servidor fora do ar, limite de pedidos), o
// total fica guardado para a próxima vez e o app segue direto, sem nenhum aviso para a pessoa.
// Funciona também dentro do Worker do banco (sem localStorage).

export type ApiContada = 'drive' | 'agenda' | 'email' | 'msgraph' | 'abertura';
type Contagem = { n: number; recusadas: number; erros: number };
type Remessa = Partial<Record<ApiContada, Contagem>>;

const GUARDADA = 'psixia.uso.pendente';
const ABERTURA = 'psixia.uso.abertura';
/** Só manda no meio do uso depois de tantas chamadas e de tanto tempo desde o último envio. */
const CHAMADAS_PARA_ENVIAR = 40;
const INTERVALO_MINIMO_MS = 10 * 60_000;
const ENDERECO = '/api/uso';

/** De que API é a chamada; null = não conta (login, ponte nossa, outros sites). */
export function apiDaUrl(url: string): ApiContada | null {
  let u: URL;
  try {
    u = new URL(url, 'https://x.invalid');
  } catch {
    return null;
  }
  const h = u.hostname;
  if (h === 'graph.microsoft.com') return 'msgraph';
  if (h === 'gmail.googleapis.com') return 'email';
  if (h !== 'www.googleapis.com') return null;
  if (u.pathname.startsWith('/calendar/')) return 'agenda';
  if (u.pathname.startsWith('/gmail/')) return 'email';
  if (u.pathname.startsWith('/drive/') || u.pathname.startsWith('/upload/drive/')) return 'drive';
  return null;
}

let pendente: Remessa = lerGuardada();
let ultimoEnvio = 0;
let enviando = false;

function lerGuardada(): Remessa {
  try {
    if (typeof localStorage === 'undefined') return {};
    const j = JSON.parse(localStorage.getItem(GUARDADA) ?? '{}') as Remessa;
    return typeof j === 'object' && j ? j : {};
  } catch {
    return {};
  }
}

function guardar() {
  try {
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(GUARDADA, JSON.stringify(pendente));
  } catch {
    // sem armazenamento: fica só na memória
  }
}

function somar(api: ApiContada, campo: keyof Contagem, qtd = 1) {
  const c = pendente[api] ?? { n: 0, recusadas: 0, erros: 0 };
  c[campo] += qtd;
  pendente[api] = c;
}

const total = () => Object.values(pendente).reduce((a, c) => a + (c?.n ?? 0), 0);

/** Manda o que está pendente. Nunca lança e nunca espera por ninguém. */
export async function enviarUso(): Promise<boolean> {
  if (enviando || total() === 0) return false;
  enviando = true;
  const remessa = pendente;
  pendente = {};
  ultimoEnvio = Date.now();
  try {
    const r = await fetch(ENDERECO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ remessa }),
      keepalive: true,
      cache: 'no-store',
    });
    if (!r.ok) throw new Error(String(r.status));
    guardar();
    return true;
  } catch {
    // Devolve o que não foi: some com o que entrou nesse meio tempo.
    for (const [api, c] of Object.entries(remessa) as [ApiContada, Contagem][]) {
      somar(api, 'n', c.n);
      somar(api, 'recusadas', c.recusadas);
      somar(api, 'erros', c.erros);
    }
    guardar();
    return false;
  } finally {
    enviando = false;
  }
}

function talvezEnviar() {
  if (total() >= CHAMADAS_PARA_ENVIAR && Date.now() - ultimoEnvio > INTERVALO_MINIMO_MS)
    void enviarUso();
}

/**
 * Uma cópia do fetch que conta a chamada (e as respostas "muitas chamadas" do Google e da
 * Microsoft) e devolve a resposta sem mexer em nada.
 */
export function contarBusca(buscar: typeof fetch = fetch.bind(globalThis)): typeof fetch {
  return (async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const api = apiDaUrl(url);
    const r = await buscar(entrada, init);
    if (api) {
      somar(api, 'n');
      if (r.status === 429) somar(api, 'recusadas');
      else if (r.status >= 500) somar(api, 'erros');
      else if (r.status === 403 && api !== 'msgraph') {
        // O Google usa 403 para "cota estourada" (rateLimitExceeded, quotaExceeded).
        try {
          if (/ateLimitExceeded|quotaExceeded/.test(await r.clone().text()))
            somar(api, 'recusadas');
        } catch {
          // não deu para ler: conta só como chamada
        }
      }
      guardar();
      talvezEnviar();
    }
    return r;
  }) as typeof fetch;
}

/** Uma abertura por aparelho por dia (para saber quantos aparelhos usam o app). */
function contarAbertura() {
  const hoje = new Date().toISOString().slice(0, 10);
  try {
    if (localStorage.getItem(ABERTURA) === hoje) return;
    localStorage.setItem(ABERTURA, hoje);
  } catch {
    return;
  }
  somar('abertura', 'n');
  guardar();
}

let iniciado = false;
/** Ao abrir o app: conta a abertura e tenta mandar o que sobrou; ao esconder a aba, tenta de novo. */
export function iniciarUso() {
  if (iniciado || typeof document === 'undefined') return;
  iniciado = true;
  contarAbertura();
  void enviarUso();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && Date.now() - ultimoEnvio > INTERVALO_MINIMO_MS)
      void enviarUso();
  });
}
