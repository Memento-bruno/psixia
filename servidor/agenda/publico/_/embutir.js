// Incorpora a agenda pública do Psixia no site da psicóloga. Uso:
//   <div data-psixia-agenda="seu-endereco"></div>
//   <script async src="https://agenda.psixia.com.br/_/embutir.js"></script>
// (para um link específico: data-psixia-agenda="seu-endereco/codigo"). Cria o quadro (iframe) da
// agenda e ajusta a altura dele sozinho. O visual se personaliza com atributos na mesma div:
//   data-tema="claro|escuro"  data-cor="2549b8"  data-fundo="transparente|padrao|rrggbb"
//   data-raio="0..32"  data-fonte="inter|sistema|serifa"  data-dens="compacta|normal|ampla"
//   data-cab="0"  data-login="0"  data-leg="0"  data-tit="0"   (0 = esconder)
// Sem atributos, usa o visual padrão do Psixia. Não lê nada do site e não guarda nada: só recebe da página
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
    const opcoes = new URLSearchParams();
    for (const k of [
      'tema',
      'cor',
      'fundo',
      'raio',
      'fonte',
      'dens',
      'cab',
      'login',
      'leg',
      'tit',
    ]) {
      const v = lugar.getAttribute(`data-${k}`);
      if (v) opcoes.set(k, v);
    }
    q.src = `${BASE}/${caminho}${opcoes.size ? `?${opcoes}` : ''}`;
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
