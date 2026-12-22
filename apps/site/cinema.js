// Página inicial "Cinema" do Psixia (layout novo, 22/12/2026): o topo que acompanha a rolagem, as
// seções que entram ao rolar, o cofre que abre e o texto que se embaralha. Sem JavaScript a
// página continua completa (o que fica escondido só existe sob a classe "js").
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const temObservador = 'IntersectionObserver' in window;

  // O menu em pílula solta do alto e acompanha a rolagem.
  const topo = document.querySelector('.topo');
  const soltar = () => topo?.classList.toggle('solta', scrollY > 40);
  addEventListener('scroll', soltar, { passive: true });
  soltar();

  // Telas que aparecem em dois lugares: a montagem do site põe cada uma dentro da página uma vez
  // só (data-tela) e deixa a repetição como arquivo. Se a rede barrar o arquivo, vale a cópia de
  // dentro da página.
  for (const img of document.querySelectorAll('img[src*="/telas/"]')) {
    const nome = img.getAttribute('src').match(/\/telas\/([\w-]+)\.webp$/)?.[1];
    const copia = nome && document.querySelector(`img[data-tela="${nome}"]`);
    if (!copia) continue;
    const trocar = () => {
      img.src = copia.src;
    };
    if (img.complete && !img.naturalWidth) trocar();
    else img.addEventListener('error', trocar, { once: true });
  }

  // As seções entram quando chegam à tela.
  const revelar = [...document.querySelectorAll('[data-rv]')];
  if (temObservador) {
    const olho = new IntersectionObserver(
      (itens) => {
        for (const item of itens) {
          if (!item.isIntersecting) continue;
          item.target.classList.add('visto');
          olho.unobserve(item.target);
        }
      },
      { threshold: 0.12 },
    );
    for (const el of revelar) olho.observe(el);
  } else for (const el of revelar) el.classList.add('visto');

  // Os vídeos de fundo só tocam enquanto estão na tela; com pedido de menos movimento, ficam
  // parados na primeira imagem.
  for (const video of document.querySelectorAll('video')) {
    if (calmo || !temObservador) {
      video.removeAttribute('autoplay');
      video.pause();
      continue;
    }
    new IntersectionObserver(([item]) => {
      if (item.isIntersecting) video.play().catch(() => {});
      else video.pause();
    }).observe(video);
  }

  // O cofre: abre com um toque (ou Enter) e sozinho quando a pessoa rola até ele.
  const cofre = document.querySelector('.cofre');
  const porta = cofre?.querySelector('.cofre-porta');
  if (cofre && porta) {
    const abrir = () => cofre.classList.add('aberto');
    porta.addEventListener('click', abrir);
    porta.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      abrir();
    });
    cofre
      .querySelector('.fechar')
      ?.addEventListener('click', () => cofre.classList.remove('aberto'));
    if (temObservador) {
      // O primeiro aviso do observador diz como a página abriu. Se o cofre já estava na tela,
      // espera o toque (ou a pessoa sair e voltar); rolando até ele, abre sozinho.
      let primeiro = true;
      const olho = new IntersectionObserver(
        ([item]) => {
          const jaEstava = primeiro && item.isIntersecting;
          primeiro = false;
          if (jaEstava || !item.isIntersecting) return;
          setTimeout(abrir, 500);
          olho.disconnect();
        },
        // Uma faixa no meio da tela: vale para o cofre baixo do computador e para o alto do celular.
        { rootMargin: '-45% 0px -45% 0px' },
      );
      olho.observe(cofre);
    }
  }

  // "Cifrado": o texto do lado do Drive fica se embaralhando enquanto está na tela.
  const embaralhado = document.querySelector('[data-cifra]');
  if (embaralhado && !calmo && temObservador) {
    const linhas = embaralhado.dataset.cifra.split('|');
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789#$%&@!?';
    const sortear = (texto) =>
      [...texto]
        .map((c) => (c === ' ' ? ' ' : letras[Math.floor(Math.random() * letras.length)]))
        .join('');
    let relogio = 0;
    const desenhar = () => {
      embaralhado.replaceChildren();
      linhas.forEach((linha, i) => {
        if (i) embaralhado.append(document.createElement('br'));
        embaralhado.append(sortear(linha));
      });
    };
    new IntersectionObserver(([item]) => {
      clearInterval(relogio);
      if (item.isIntersecting) relogio = setInterval(desenhar, 140);
    }).observe(embaralhado);
  }
});
