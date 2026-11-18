// Mudança para o domínio próprio (18/11, publicar/dominio.md). O mesmo Worker serve o endereço
// antigo (workers.dev) e o novo, então o redirecionamento das páginas do site é feito aqui, só no
// endereço antigo. Virada em 18/11: tudo em https://psixia.com.br.
(() => {
  const NOVO = 'https://psixia.com.br';
  // www.psixia.com.br serve o mesmo site: manda para o endereço sem www (um endereço só).
  if (location.hostname.startsWith('www.'))
    location.replace(
      `https://${location.hostname.slice(4)}${location.pathname}${location.search}${location.hash}`,
    );
  else if (NOVO && location.hostname.endsWith('.workers.dev'))
    location.replace(NOVO + location.pathname + location.search + location.hash);
})();
