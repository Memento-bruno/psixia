// Página pública da agenda (ADR 0028): trocar de semana, avisar quando o fuso do visitante não é o
// de Brasília e abrir o pedido. A página já funciona sem este arquivo (mostra todas as semanas).
// Não fala com ninguém além deste site. Só guarda algo se a pessoa entrar com a conta (fase 7): o
// nome e o e-mail dela ficam nesta aba (sessionStorage), para preencher a ficha, e somem ao fechar.
(() => {
  // Personalização pedida na URL (incorporação no site da psicóloga; ver embutir.js). Tudo validado
  // aqui, nada vai ao servidor: tema, cor, fundo, raio, fonte, densidade e o que mostrar.
  try {
    const q = new URLSearchParams(location.search);
    const raiz = document.documentElement;
    const hex = (v) => (/^[0-9a-fA-F]{6}$/.test(v || '') ? `#${v.toLowerCase()}` : null);
    const tema = q.get('tema');
    if (tema === 'claro' || tema === 'escuro') raiz.classList.add(`t-${tema}`);
    const cor = hex(q.get('cor'));
    if (cor) {
      raiz.style.setProperty('--cor', cor);
      raiz.style.setProperty('--primaria', cor);
      raiz.style.setProperty('--destaque', `color-mix(in srgb, ${cor} 16%, transparent)`);
    }
    const fundo = q.get('fundo');
    if (fundo === 'padrao') raiz.classList.add('e-fundo');
    else if (hex(fundo)) {
      raiz.style.setProperty('--fundo', hex(fundo));
      raiz.classList.add('e-fundo');
    }
    const raio = Number(q.get('raio'));
    if (q.get('raio') !== null && Number.isInteger(raio) && raio >= 0 && raio <= 32) {
      raiz.style.setProperty('--raio', `${raio}px`);
      raiz.classList.add('e-raio');
    }
    const fontes = {
      sistema: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      serifa: 'Georgia, "Times New Roman", serif',
    };
    if (fontes[q.get('fonte')]) {
      raiz.style.setProperty('--fonte', fontes[q.get('fonte')]);
      raiz.classList.add('e-fonte');
    }
    const dens = q.get('dens');
    if (dens === 'compacta' || dens === 'ampla') raiz.classList.add(`e-${dens}`);
    if (q.get('cab') === '0') raiz.classList.add('e-sem-cab');
    if (q.get('login') === '0') raiz.classList.add('e-sem-conta');
    if (q.get('leg') === '0') raiz.classList.add('e-sem-leg');
    if (q.get('tit') === '0') raiz.classList.add('e-sem-tit');
  } catch {}
  // Incorporada no site da psicóloga (iframe): o Google, a Microsoft e o WhatsApp não abrem dentro
  // de iframe, então esses links vão para uma aba nova; e a página avisa o site da altura dela,
  // para o script de incorporação (/_/embutir.js) ajustar o quadro sem barra de rolagem.
  if (window.self !== window.top) {
    document.documentElement.classList.add('embutida');
    document
      .querySelectorAll(
        'a.entrar, a[href^="/paciente"], a[href^="/_/privacidade"], a[href^="https://wa.me"]',
      )
      .forEach((a) => {
        a.target = '_blank';
        a.rel = 'noopener';
      });
    const pagina = document.querySelector('.pagina');
    let ultima = 0;
    const avisar = () => {
      const h = Math.ceil((pagina || document.body).getBoundingClientRect().height);
      if (h === ultima) return;
      ultima = h;
      try {
        window.parent.postMessage({ psixia: 'altura', altura: h }, '*');
      } catch {}
    };
    avisar();
    if ('ResizeObserver' in window) new ResizeObserver(avisar).observe(pagina || document.body);
    window.addEventListener('load', avisar);
  }
  const semanas = [...document.querySelectorAll('.semana')];
  const nav = document.getElementById('navegar');
  // Hoje (em Brasília, como os horários) em destaque na grade, como na Agenda do app.
  try {
    const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    for (const d of document.querySelectorAll(`.dia[data-data="${hoje}"]`)) d.classList.add('hoje');
  } catch {}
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

  // O ⓘ do fuso: no celular abre ao tocar e fecha ao tocar fora (no PC também abre ao passar o mouse).
  const dica = document.querySelector('.dica');
  const botaoDica = dica ? dica.querySelector('.info') : null;
  if (dica && botaoDica) {
    const marcar = (aberta) => {
      dica.classList.toggle('aberta', aberta);
      botaoDica.setAttribute('aria-expanded', String(aberta));
    };
    botaoDica.addEventListener('click', () => marcar(!dica.classList.contains('aberta')));
    document.addEventListener('click', (e) => {
      if (!dica.contains(e.target)) marcar(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') marcar(false);
    });
  }

  // Pedido: a ficha (com a libsodium, que sela no navegador) só carrega quando a pessoa toca num
  // horário livre.
  const dialogo = document.getElementById('pedido');
  const quando = document.getElementById('pedido-quando');
  let dados = null;
  try {
    dados = JSON.parse(document.getElementById('dados').textContent);
  } catch {}
  // ─── Conta do paciente (fase 7) ──────────────────────────────────────────────────────────
  const chave = dados ? `psixia.conta.${dados.apelido}` : '';
  let conta = null;
  let vista = null;
  const lerFragmento = () => {
    const m = /#entrou=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (!m || !chave) return;
    const t = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(t + '='.repeat((4 - (t.length % 4)) % 4)), (c) =>
      c.charCodeAt(0),
    );
    const j = JSON.parse(new TextDecoder().decode(bytes));
    sessionStorage.setItem(
      chave,
      JSON.stringify({ nome: String(j.n || ''), email: String(j.e || '') }),
    );
    history.replaceState(null, '', location.pathname + location.search);
  };
  try {
    lerFragmento();
    if (chave) conta = JSON.parse(sessionStorage.getItem(chave) || 'null');
  } catch {}

  const caixaConta = document.getElementById('conta');
  const textoConta = document.getElementById('conta-texto');
  const reservasConta = document.getElementById('conta-reservas');
  const textoOriginal = textoConta ? textoConta.innerHTML : '';
  const DIAS = [
    'domingo',
    'segunda-feira',
    'terça-feira',
    'quarta-feira',
    'quinta-feira',
    'sexta-feira',
    'sábado',
  ];
  const p2 = (n) => String(n).padStart(2, '0');
  const quandoDe = (data, min) => {
    const [a, m, d] = data.split('-').map(Number);
    const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    return `${DIAS[dia]}, ${p2(d)}/${p2(m)}, às ${p2(Math.floor(min / 60))}:${p2(min % 60)}`;
  };
  const el = (tag, texto, attrs = {}) => {
    const e = document.createElement(tag);
    if (texto) e.textContent = texto;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const ficha = () => import('/_/ficha.js');

  function sair() {
    try {
      sessionStorage.removeItem(chave);
    } catch {}
    conta = null;
    vista = null;
    if (textoConta) textoConta.innerHTML = textoOriginal;
    if (reservasConta) {
      reservasConta.hidden = true;
      reservasConta.replaceChildren();
    }
  }

  function mostrarConta() {
    if (!textoConta || !reservasConta || !conta || !vista) return;
    const botaoSair = el('button', 'Sair', { type: 'button', class: 'sair' });
    botaoSair.addEventListener('click', () => {
      fetch(`/api/agendas/${encodeURIComponent(dados.apelido)}/sair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: '{}',
      }).finally(sair);
    });
    const regra = vista.reservaLigada
      ? `Toque num horário livre para reservar na hora.${vista.regras.cancelarHoras ? ` Você pode cancelar por aqui até ${vista.regras.cancelarHoras} h antes.` : ''}`
      : vista.liberada
        ? 'A reserva por esta página está desligada no momento. Peça o horário pela ficha.'
        : 'O primeiro horário é combinado pelo WhatsApp. Depois do primeiro atendimento, a reserva por aqui é liberada.';
    textoConta.replaceChildren(
      `Você entrou como ${conta.nome || conta.email || 'paciente'}. `,
      botaoSair,
      el('span', ` ${regra}`, { class: 'regra' }),
    );
    reservasConta.replaceChildren();
    if (!vista.reservas.length) {
      reservasConta.hidden = true;
      return;
    }
    const lista = el('ul', '', { class: 'minhas' });
    for (const r of vista.reservas) {
      const li = el('li', quandoDe(r.data, r.min));
      if (Date.now() < r.cancelaAte) {
        const cancelar = el('button', 'Cancelar', {
          type: 'button',
          'aria-label': `Cancelar ${quandoDe(r.data, r.min)}`,
        });
        cancelar.addEventListener('click', () => {
          cancelar.disabled = true;
          ficha()
            .then((m) => m.cancelarReserva(dados, r.id))
            .then(() => {
              location.reload();
            })
            .catch((e) => {
              cancelar.disabled = false;
              li.append(el('span', ` ${e.message}`, { class: 'erro', role: 'alert' }));
            });
        });
        li.append(' ', cancelar);
      } else if (vista.whatsapp) {
        li.append(
          ' ',
          el('a', 'Para cancelar, fale pelo WhatsApp', {
            href: `https://wa.me/${vista.whatsapp}`,
            rel: 'noopener',
          }),
        );
      }
      lista.append(li);
    }
    reservasConta.append(el('h3', 'Seus horários'), lista);
    reservasConta.hidden = false;
  }

  async function atualizarConta() {
    if (!conta || !dados || !caixaConta) return;
    try {
      const r = await fetch(`/api/agendas/${encodeURIComponent(dados.apelido)}/eu`, {
        credentials: 'same-origin',
      });
      if (r.status === 401) return sair();
      if (!r.ok) return;
      vista = await r.json();
      mostrarConta();
    } catch {}
  }
  void atualizarConta();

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
    ficha()
      .then((m) =>
        vista?.reservaLigada
          ? m.abrirReserva(dialogo, dados, escolha, vista.regras.cancelarHoras, () => {
              b.classList.replace('livre', 'indisp');
              b.disabled = true;
              void atualizarConta();
            })
          : m.abrirPedido(dialogo, dados, escolha, conta),
      )
      .catch(() => {
        if (quando)
          quando.textContent = 'Não deu para abrir a ficha. Confira a internet e toque de novo.';
      });
  });
})();
