// Página inicial do Psixia: título que sobe, bolha que segue o mouse, funções que trocam ao rolar
// e entrada suave das seções. Sem JavaScript a página continua completa.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', () => {
  // O título da abertura sobe linha por linha assim que a página abre.
  const palco = document.querySelector('.palco');
  requestAnimationFrame(() => requestAnimationFrame(() => palco?.classList.add('carregada')));

  // A bolha e os cartões acompanham o mouse de leve (só com mouse e sem pedido de menos movimento).
  const arte = document.querySelector('.palco-arte');
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (arte && !calmo && matchMedia('(pointer: fine)').matches) {
    palco.addEventListener('pointermove', (e) => {
      const x = e.clientX / innerWidth - 0.5;
      const y = e.clientY / innerHeight - 0.5;
      arte.style.transform = `translate3d(${x * -18}px, ${y * -14}px, 0)`;
    });
  }
  // Com pedido de menos movimento, o vídeo do fundo fica parado no primeiro quadro.
  const video = document.querySelector('.video-fundo');
  if (video && calmo) {
    video.removeAttribute('autoplay');
    video.pause();
  }
  // Manifesto: o vídeo do fundo fica parado com pedido de menos movimento e pausa fora da tela.
  const videoManifesto = document.querySelector('.mf-video');
  if (videoManifesto && calmo) {
    videoManifesto.removeAttribute('autoplay');
    videoManifesto.pause();
  } else if (videoManifesto && 'IntersectionObserver' in window) {
    new IntersectionObserver(([item]) => {
      if (item.isIntersecting) videoManifesto.play().catch(() => {});
      else videoManifesto.pause();
    }).observe(videoManifesto);
  }
  // Quando a abertura sai da tela, o vídeo e as animações dela param, para a rolagem ficar leve.
  if (palco && 'IntersectionObserver' in window) {
    new IntersectionObserver(([item]) => {
      const visivel = item.isIntersecting;
      palco.classList.toggle('parado', !visivel);
      if (!video || calmo) return;
      if (visivel) video.play().catch(() => {});
      else video.pause();
    }).observe(palco);
  }
  // O vídeo da chamada final só carrega e toca quando a seção aparece, e para quando sai.
  const videoChamada = document.querySelector('.video-chamada');
  if (videoChamada && !calmo && 'IntersectionObserver' in window) {
    new IntersectionObserver(([item]) => {
      if (item.isIntersecting) videoChamada.play().catch(() => {});
      else videoChamada.pause();
    }).observe(videoChamada);
  }
  // "Cifrado": o texto do lado do Drive fica se embaralhando enquanto a seção está na tela.
  const embaralhado = document.querySelector('.cifra-embaralhado');
  if (embaralhado && !calmo && 'IntersectionObserver' in window) {
    const linhas = embaralhado.dataset.cifra.split('|');
    const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789#$%&@!?';
    const sortear = (t) =>
      [...t]
        .map((c) => (c === ' ' ? ' ' : letras[Math.floor(Math.random() * letras.length)]))
        .join('');
    let relogio = 0;
    const desenhar = () => {
      embaralhado.replaceChildren();
      linhas.forEach((l, i) => {
        if (i) embaralhado.append(document.createElement('br'));
        embaralhado.append(sortear(l));
      });
    };
    new IntersectionObserver(([item]) => {
      clearInterval(relogio);
      if (item.isIntersecting) relogio = setInterval(desenhar, 140);
    }).observe(embaralhado);
  }
  // Funções em sequência: no computador, a tela parada troca quando cada texto chega ao meio da tela.
  const passos = [...document.querySelectorAll('.passo-historia')];
  const imagem = document.getElementById('historia-imagem');
  const tituloJanela = document.getElementById('historia-titulo');
  const pontos = [...document.querySelectorAll('.historia-pontos li')];
  const carregar = () => {
    for (const p of passos) new Image().src = `./telas/${p.dataset.tela}.webp`;
  };
  if ('requestIdleCallback' in window) requestIdleCallback(carregar);
  else setTimeout(carregar, 1500);
  let atual = passos[0]?.dataset.tela;
  function ativar(passo) {
    for (const p of passos) p.classList.toggle('ativo', p === passo);
    for (const d of pontos) d.classList.toggle('ativo', d.dataset.tela === passo.dataset.tela);
    if (!imagem || passo.dataset.tela === atual) return;
    atual = passo.dataset.tela;
    imagem.classList.add('trocando');
    setTimeout(() => {
      imagem.src = `./telas/${atual}.webp`;
      if (tituloJanela)
        tituloJanela.textContent = passo.querySelector('.passo-num span').textContent;
      imagem.classList.remove('trocando');
    }, 200);
  }
  if (passos.length && 'IntersectionObserver' in window) {
    const meio = new IntersectionObserver(
      (itens) => {
        for (const i of itens) if (i.isIntersecting) ativar(i.target);
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    for (const p of passos) meio.observe(p);
    ativar(passos[0]);
  }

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
