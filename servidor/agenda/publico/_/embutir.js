// Incorpora a agenda pública do Psixia no site da psicóloga. Uso:
//   <div data-psixia-agenda="seu-endereco"></div>
//   <script async src="https://agenda.psixia.com.br/_/embutir.js"></script>
// (para um link específico: data-psixia-agenda="seu-endereco/codigo"). Cria o quadro (iframe) da
// agenda e ajusta a altura dele sozinho. Não lê nada do site e não guarda nada: só recebe da página
// da agenda a altura dela.
(() => {
  const BASE = 'https://agenda.psixia.com.br';
  const quadros = [];
  for (const lugar of document.querySelectorAll('[data-psixia-agenda]')) {
    const caminho = String(lugar.getAttribute('data-psixia-agenda') || '').trim();
    if (!/^[a-z0-9-]{3,40}(\/[a-z0-9]{6,12})?$/.test(caminho) || lugar.dataset.psixiaPronto)
      continue;
    lugar.dataset.psixiaPronto = '1';
    const q = document.createElement('iframe');
    q.src = `${BASE}/${caminho}`;
    q.title = 'Agenda de horários';
    q.loading = 'lazy';
    q.referrerPolicy = 'no-referrer';
    q.allow = '';
    q.style.cssText = 'width:100%;border:0;min-height:480px;display:block;color-scheme:normal';
    lugar.replaceChildren(q);
    quadros.push(q);
  }
  window.addEventListener('message', (ev) => {
    if (ev.origin !== BASE || !ev.data || ev.data.psixia !== 'altura') return;
    const q = quadros.find((x) => x.contentWindow === ev.source);
    const h = Number(ev.data.altura);
    if (q && h > 0 && h < 20000) q.style.height = `${Math.ceil(h)}px`;
  });
})();
