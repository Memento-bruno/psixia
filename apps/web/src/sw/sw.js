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

// Quantas versões anteriores ficam guardadas. Cada publicação nova muda o nome dos arquivos de
// assets/ e o servidor só tem os da versão atual. Uma aba aberta antes da publicação ainda pede os
// arquivos antigos (o gerador de PDF, por exemplo, só é carregado no primeiro uso): sem a cópia da
// versão anterior, o pedido falhava com "Failed to fetch dynamically imported module" (02/11).
const VERSOES_ANTERIORES = 3;

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nomes) => {
        // psieasy-: caches de antes do nome novo (ADR 0023). caches.keys() vem na ordem em que
        // foram criados: ficam as últimas versões anteriores, o resto sai.
        const antigos = nomes.filter(
          (n) => (n.startsWith('psixia-') || n.startsWith('psieasy-')) && n !== CACHE,
        );
        return Promise.all(antigos.slice(0, -VERSOES_ANTERIORES).map((n) => caches.delete(n)));
      })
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
  const ehAsset = new URL(pedido.url).pathname.includes('/assets/');
  // Arquivo de uma versão anterior (aba aberta antes da publicação) ou o compilador de PDF já
  // baixado por outra versão: o nome tem o hash, então o conteúdo é o mesmo.
  if (ehAsset) {
    const deOutraVersao = await caches.match(pedido);
    if (deOutraVersao) {
      await cache.put(pedido, deOutraVersao.clone());
      return deOutraVersao;
    }
  }
  const resposta = await fetch(pedido);
  // O compilador de PDF (11 MB) não vai no pacote inicial: fica guardado no primeiro uso.
  if (resposta.ok && ehAsset) {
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

// Chave do banco para o F5 não pedir a conta (app/sessao.tsx): fica só na memória deste service
// worker, nunca no disco, com o prazo do bloqueio por inatividade, e sai na primeira leitura. Se o
// navegador encerrar o service worker, ela some junto (e o F5 pede a digital ou a conta). Vem com o
// número da aba que a guardou e só volta para ela: outra aba (aberta logo depois de fechar aquela)
// não entra sem a conta.
let chaveDaAba = null;
let prazoDaChave = 0;
let abaDaChave = null;

const esquecerChave = () => {
  if (chaveDaAba) new Uint8Array(chaveDaAba).fill(0);
  chaveDaAba = null;
  prazoDaChave = 0;
  abaDaChave = null;
};

self.addEventListener('message', (e) => {
  // Só as páginas do próprio Psixia (o navegador já não entrega mensagem de outra origem).
  if (e.origin !== self.location.origin) return;
  // E só as páginas do app (/app/...): as provas e o site, no mesmo endereço, não falam com a chave.
  const de = e.source && 'url' in e.source ? new URL(e.source.url).pathname : '';
  if (!de.startsWith(new URL(self.registration.scope).pathname)) return;
  // A página do paciente (responder/, ADR 0026) mostra conteúdo que veio de fora pelo link: mesmo
  // sendo do mesmo endereço, ela nunca fala com a chave.
  if (de.startsWith(new URL('./responder/', self.registration.scope).pathname)) return;
  const r = e.data ?? {};
  const responder = (chave) => e.ports[0]?.postMessage({ chave }, chave ? [chave] : []);
  switch (r.tipo) {
    case 'psixia-chave':
      esquecerChave();
      if (
        r.chave instanceof ArrayBuffer &&
        typeof r.ate === 'number' &&
        typeof r.aba === 'string'
      ) {
        chaveDaAba = r.chave;
        prazoDaChave = r.ate;
        abaDaChave = r.aba;
      }
      break;
    case 'psixia-toque':
      if (chaveDaAba && typeof r.ate === 'number' && r.aba === abaDaChave) prazoDaChave = r.ate;
      break;
    case 'psixia-ler-chave': {
      // Outra aba: nada (e a chave continua com a dona, que pode estar aberta e dar F5).
      if (!chaveDaAba || typeof r.aba !== 'string' || r.aba !== abaDaChave) {
        responder(null);
        break;
      }
      const valida = Date.now() < prazoDaChave ? chaveDaAba : null;
      chaveDaAba = null;
      prazoDaChave = 0;
      abaDaChave = null;
      responder(valida);
      break;
    }
    case 'psixia-esquecer':
      esquecerChave();
      responder(null);
      break;
    // 'psixia-vivo' só mantém o service worker acordado enquanto o app está aberto.
  }
});
