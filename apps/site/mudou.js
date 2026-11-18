// Mudança para o domínio próprio (18/11, publicar/dominio.md). O mesmo Worker serve o endereço
// antigo (workers.dev) e o novo, então o redirecionamento das páginas do site é feito aqui, só no
// endereço antigo. NOVO fica null até a virada; aí vira 'https://psixia.com.br'.
(() => {
  const NOVO = null;
  if (NOVO && location.hostname.endsWith('.workers.dev'))
    location.replace(NOVO + location.pathname + location.search + location.hash);
})();
