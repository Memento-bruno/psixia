// Página pública da agenda (ADR 0028): trocar de semana, avisar quando o fuso do visitante não é o
// de Brasília e abrir o pedido. A página já funciona sem este arquivo (mostra todas as semanas).
// Não guarda nada no aparelho e não fala com ninguém além deste site.
(() => {
  const semanas = [...document.querySelectorAll('.semana')];
  const nav = document.getElementById('navegar');
  if (semanas.length && nav) {
    document.documentElement.classList.add('js');
    const qual = document.getElementById('qual');
    const anterior = document.getElementById('anterior');
    const proxima = document.getElementById('proxima');
    let atual = 0;
    const mostrar = (i) => {
      atual = Math.max(0, Math.min(semanas.length - 1, i));
      semanas.forEach((s, k) => {
        s.classList.toggle('atual', k === atual);
      });
      qual.textContent = semanas[atual].querySelector('h3').textContent;
      anterior.disabled = atual === 0;
      proxima.disabled = atual === semanas.length - 1;
    };
    // Começa na primeira semana com horário livre.
    const comLivre = semanas.findIndex((s) => s.querySelector('.livre'));
    mostrar(comLivre < 0 ? 0 : comLivre);
    nav.hidden = semanas.length < 2;
    anterior.addEventListener('click', () => mostrar(atual - 1));
    proxima.addEventListener('click', () => mostrar(atual + 1));
  }

  // Fuso: os horários são de Brasília; quem está em outro fuso é avisado.
  const fuso = document.getElementById('fuso');
  try {
    const daqui = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const fmt = (tz) =>
      new Intl.DateTimeFormat('pt-BR', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(
        new Date(),
      );
    if (fuso && daqui && fmt(daqui) !== fmt('America/Sao_Paulo'))
      fuso.textContent = `Horários de Brasília (agora são ${fmt('America/Sao_Paulo')} lá; aí são ${fmt(daqui)}).`;
  } catch {}

  // Pedido: a ficha (com a libsodium, que sela no navegador) só carrega quando a pessoa toca num
  // horário livre.
  const dialogo = document.getElementById('pedido');
  const quando = document.getElementById('pedido-quando');
  let dados = null;
  try {
    dados = JSON.parse(document.getElementById('dados').textContent);
  } catch {}
  document.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.h.livre[data-data]') : null;
    if (!b || !dialogo || typeof dialogo.showModal !== 'function') return;
    const escolha = {
      data: b.getAttribute('data-data'),
      min: Number(b.getAttribute('data-min')),
      quando: b.getAttribute('aria-label').replace(/, livre$/, ''),
    };
    if (quando) quando.textContent = `${escolha.quando}. Abrindo a ficha…`;
    if (!dialogo.open) dialogo.showModal();
    if (!dados) return;
    import('/_/ficha.js')
      .then((m) => m.abrirPedido(dialogo, dados, escolha))
      .catch(() => {
        if (quando)
          quando.textContent = 'Não deu para abrir a ficha. Confira a internet e toque de novo.';
      });
  });
})();
