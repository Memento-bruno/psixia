// Página inicial do Psixia: troca de telas no tour e entrada suave das seções ao rolar.
// Sem JavaScript a página continua completa (só o tour fica na primeira tela).
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  // Tour: abas com setas do teclado, como manda o padrão de abas acessíveis.
  const abas = [...document.querySelectorAll('.abas [role="tab"]')];
  const painel = document.getElementById('painel-tour');
  const imagem = document.getElementById('tour-imagem');
  const titulo = document.getElementById('tour-titulo');
  const texto = document.getElementById('tour-texto');
  // Já baixa as outras telas, para a troca ser imediata.
  const carregar = () => {
    for (const a of abas) new Image().src = `./telas/${a.dataset.tela}.webp`;
  };
  if ('requestIdleCallback' in window) requestIdleCallback(carregar);
  else setTimeout(carregar, 1500);

  function escolher(aba, focar) {
    for (const a of abas) {
      const sim = a === aba;
      a.setAttribute('aria-selected', String(sim));
      a.tabIndex = sim ? 0 : -1;
    }
    painel.setAttribute('aria-labelledby', aba.id);
    titulo.textContent = aba.dataset.titulo;
    texto.textContent = aba.dataset.texto;
    imagem.classList.add('trocando');
    setTimeout(() => {
      imagem.src = `./telas/${aba.dataset.tela}.webp`;
      imagem.alt = `Tela do Psixia: ${aba.textContent}.`;
      imagem.classList.remove('trocando');
    }, 150);
    if (focar) aba.focus();
    aba.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }
  abas.forEach((aba, i) => {
    aba.tabIndex = i === 0 ? 0 : -1;
    aba.addEventListener('click', () => escolher(aba, false));
    aba.addEventListener('keydown', (e) => {
      const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (passo) {
        e.preventDefault();
        escolher(abas[(i + passo + abas.length) % abas.length], true);
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        escolher(abas[e.key === 'Home' ? 0 : abas.length - 1], true);
      }
    });
  });

  // Entrada suave das seções.
  const revelar = document.querySelectorAll('.revelar');
  if (!('IntersectionObserver' in window)) {
    for (const el of revelar) el.classList.add('visivel');
    return;
  }
  const olho = new IntersectionObserver(
    (itens) => {
      for (const i of itens) {
        if (i.isIntersecting) {
          i.target.classList.add('visivel');
          olho.unobserve(i.target);
        }
      }
    },
    { rootMargin: '0px 0px -10% 0px' },
  );
  for (const el of revelar) olho.observe(el);
});
