// Política de privacidade e termos: monta o sumário ("Nesta página") com os títulos das seções e
// marca a seção que está na tela. Sem JavaScript a página continua completa, só sem o sumário.
document.addEventListener('DOMContentLoaded', () => {
  const main = document.querySelector('main');
  const titulos = [...main.querySelectorAll(':scope > h2')];
  if (!titulos.length) return;
  const nav = document.createElement('nav');
  nav.className = 'sumario';
  nav.setAttribute('aria-label', 'Nesta página');
  const rotulo = document.createElement('p');
  rotulo.textContent = 'Nesta página';
  const lista = document.createElement('ol');
  const links = new Map();
  titulos.forEach((h, i) => {
    if (!h.id) h.id = `secao-${i + 1}`;
    const a = document.createElement('a');
    a.href = `#${h.id}`;
    a.textContent = h.textContent.replace(/^\d+\.\s*/, '');
    const li = document.createElement('li');
    li.append(a);
    lista.append(li);
    links.set(h, a);
  });
  nav.append(rotulo, lista);
  const pagina = document.createElement('div');
  pagina.className = 'pagina';
  main.before(pagina);
  pagina.append(nav, main);

  const olho = new IntersectionObserver(
    (itens) => {
      for (const i of itens) {
        if (!i.isIntersecting) continue;
        for (const a of links.values()) a.removeAttribute('aria-current');
        links.get(i.target)?.setAttribute('aria-current', 'true');
      }
    },
    { rootMargin: '0px 0px -75% 0px' },
  );
  for (const h of titulos) olho.observe(h);
});
