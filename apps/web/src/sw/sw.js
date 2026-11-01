// Service worker do Psixia: deixa o app abrir sem internet (Fase 3). Gerado no build por
// vite.config.ts, que põe no lugar a versão e a lista dos arquivos do build.
// - Arquivos de assets/ têm o hash no nome: vêm do cache e nunca mudam.
// - As páginas (index.html, entrar/) vêm da rede quando há internet, para pegar a versão nova,
//   e do cache quando não há.
// Os dados dos pacientes não passam por aqui: ficam no banco cifrado do navegador.
const CACHE = 'psixia-__VERSAO__';
const ARQUIVOS = __ARQUIVOS__;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(ARQUIVOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            // psieasy-: caches de antes do nome novo (ADR 0023).
            .filter((n) => (n.startsWith('psixia-') || n.startsWith('psieasy-')) && n !== CACHE)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// A página é guardada pelo endereço SEM o que vem depois do "?": a volta do login (entrar/) chega
// com o código do Google ou da Microsoft no endereço, e ele não deve ficar no cache (nem virar uma
// cópia nova da página a cada login).
const semBusca = (url) => {
  const u = new URL(url);
  u.search = '';
  u.hash = '';
  return u.href;
};

async function pagina(pedido) {
  const cache = await caches.open(CACHE);
  try {
    const resposta = await fetch(pedido);
    if (resposta.ok && !resposta.redirected)
      await cache.put(semBusca(pedido.url), resposta.clone());
    return resposta;
  } catch (erro) {
    const guardada =
      (await cache.match(pedido, { ignoreSearch: true })) ??
      (await cache.match(new URL('./', self.registration.scope).href));
    if (guardada) return guardada;
    throw erro;
  }
}

async function arquivo(pedido) {
  const cache = await caches.open(CACHE);
  const guardado = await cache.match(pedido);
  if (guardado) return guardado;
  const resposta = await fetch(pedido);
  // O compilador de PDF (11 MB) não vai no pacote inicial: fica guardado no primeiro uso.
  if (resposta.ok && new URL(pedido.url).pathname.includes('/assets/')) {
    await cache.put(pedido, resposta.clone());
  }
  return resposta;
}

self.addEventListener('fetch', (e) => {
  const pedido = e.request;
  const url = new URL(pedido.url);
  // /api/ é a ponte do Google (servidor/ponte.ts): sempre direto ao servidor.
  if (pedido.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  e.respondWith(pedido.mode === 'navigate' ? pagina(pedido) : arquivo(pedido));
});
