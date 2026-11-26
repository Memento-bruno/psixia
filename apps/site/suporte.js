// Formulário de suporte (/suporte): manda o relato para /api/suporte e, em seguida, cada anexo
// (só imagem e vídeo) para /api/suporte/anexo. A página confere tipo e tamanho para avisar logo;
// quem decide de verdade é o servidor (extensão, tipo e conteúdo do arquivo).
// Só vai o que a pessoa digita, a versão do app (se veio do app, em ?v=) e o tempo que a página
// ficou aberta (contra robôs).
const aberta = Date.now();
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const versao = (params.get('v') || '').slice(0, 40);
const origem = params.get('o') === 'app' ? 'app' : 'site';

const MAX_ANEXOS = 3;
const MB = 1024 * 1024;
const LIMITE = { imagem: 8 * MB, video: 25 * MB };
const TOTAL = 40 * MB;
// Extensão → categoria. Igual à lista do servidor (servidor/anexos.ts); SVG fica de fora.
const EXT = {
  jpg: 'imagem',
  jpeg: 'imagem',
  png: 'imagem',
  gif: 'imagem',
  webp: 'imagem',
  avif: 'imagem',
  heic: 'imagem',
  heif: 'imagem',
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  '3gp': 'video',
  webm: 'video',
};
const SO_IMAGEM_VIDEO =
  'Só imagens (JPG, PNG, GIF, WebP, AVIF, HEIC) e vídeos (MP4, MOV, WebM, 3GP) podem ser anexados.';

/** @type {{arquivo: File, categoria: string, url: string}[]} */
let anexos = [];

const tamanho = (n) =>
  n >= MB ? `${(n / MB).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

function categoriaDe(f) {
  const ext = (f.name.split('.').pop() || '').toLowerCase();
  const cat = f.name.includes('.') ? EXT[ext] : undefined;
  if (!cat) return null;
  const t = (f.type || '').toLowerCase();
  if (
    t &&
    t !== 'application/octet-stream' &&
    !t.startsWith(cat === 'imagem' ? 'image/' : 'video/')
  )
    return null;
  if (t === 'image/svg+xml') return null;
  return cat;
}

$('mensagem').addEventListener('input', () => {
  $('contador').textContent = `${$('mensagem').value.length} de 3000`;
});

function dizer(texto, tipo) {
  const s = $('status');
  s.textContent = texto;
  s.className = tipo || '';
}

/** Imagem grande demais (comum em foto de celular): reduz para JPEG, se o navegador souber. */
async function encolher(f) {
  if (f.size <= 3 * MB || !/^image\/(jpeg|png|webp)$/.test(f.type)) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2200 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], `${f.name.replace(/\.[^.]+$/, '')}.jpg`, { type: 'image/jpeg' });
  } catch {
    return f;
  }
}

function desenhar(erro) {
  const ul = $('lista-anexos');
  ul.replaceChildren(
    ...anexos.map((a, i) => {
      const li = document.createElement('li');
      let mini;
      if (a.categoria === 'imagem' && /^image\/(jpeg|png|gif|webp|avif)$/.test(a.arquivo.type)) {
        mini = document.createElement('img');
        mini.src = a.url;
        mini.alt = '';
      } else {
        mini = document.createElement('span');
        mini.textContent = a.categoria === 'video' ? 'VÍDEO' : 'IMG';
      }
      mini.className = 'su-mini';
      const info = document.createElement('div');
      info.className = 'su-info';
      const nome = document.createElement('b');
      nome.textContent = a.arquivo.name;
      const det = document.createElement('span');
      det.textContent = `${a.categoria === 'video' ? 'Vídeo' : 'Imagem'} · ${tamanho(a.arquivo.size)}`;
      info.append(nome, det);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'su-tirar';
      x.textContent = 'Tirar';
      x.setAttribute('aria-label', `Tirar ${a.arquivo.name}`);
      x.onclick = () => {
        URL.revokeObjectURL(a.url);
        anexos.splice(i, 1);
        desenhar();
      };
      li.append(mini, info, x);
      return li;
    }),
  );
  if (erro) dizer(erro, 'erro');
}

async function adicionar(lista) {
  let erro = '';
  for (const original of lista) {
    if (anexos.length >= MAX_ANEXOS) {
      erro = `No máximo ${MAX_ANEXOS} anexos por relato.`;
      break;
    }
    const cat = categoriaDe(original);
    if (!cat) {
      erro = `“${original.name}”: ${SO_IMAGEM_VIDEO}`;
      continue;
    }
    const arquivo = cat === 'imagem' ? await encolher(original) : original;
    if (arquivo.size > LIMITE[cat]) {
      erro = `“${arquivo.name}” passa do limite (${cat === 'imagem' ? '8 MB por imagem' : '25 MB por vídeo'}).`;
      continue;
    }
    if (anexos.reduce((t, a) => t + a.arquivo.size, 0) + arquivo.size > TOTAL) {
      erro = 'Os anexos passam de 40 MB no total.';
      continue;
    }
    anexos.push({ arquivo, categoria: cat, url: URL.createObjectURL(arquivo) });
  }
  if (!erro) dizer('');
  desenhar(erro);
}

$('escolher').addEventListener('click', () => $('arquivos').click());
$('arquivos').addEventListener('change', async (ev) => {
  const lista = [...ev.target.files];
  ev.target.value = '';
  await adicionar(lista);
});
const soltar = $('soltar');
for (const nome of ['dragenter', 'dragover']) {
  soltar.addEventListener(nome, (ev) => {
    ev.preventDefault();
    soltar.classList.add('sobre');
  });
}
for (const nome of ['dragleave', 'drop']) {
  soltar.addEventListener(nome, (ev) => {
    ev.preventDefault();
    soltar.classList.remove('sobre');
  });
}
soltar.addEventListener('drop', (ev) => adicionar([...ev.dataTransfer.files]));

/** Sem rede, o fetch falha com o texto do navegador em inglês ("Failed to fetch"). */
const SEM_INTERNET = 'Sem conexão com a internet. Confira e tente de novo.';
const mensagemDe = (e) => (e instanceof TypeError ? SEM_INTERNET : e.message);

async function mandarAnexo(a, id, chave) {
  const q = new URLSearchParams({ relato: String(id), chave, nome: a.arquivo.name });
  const r = await fetch(`/api/suporte/anexo?${q}`, {
    method: 'POST',
    headers: { 'Content-Type': a.arquivo.type || 'application/octet-stream' },
    body: a.arquivo,
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    throw new Error(j.mensagem || 'não deu para enviar');
  }
}

$('form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const mensagem = $('mensagem').value.trim();
  if (mensagem.length < 10) {
    dizer('Conte um pouco mais (pelo menos 10 letras).', 'erro');
    $('mensagem').focus();
    return;
  }
  $('enviar').disabled = true;
  dizer('Enviando…');
  try {
    const r = await fetch('/api/suporte', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: new FormData($('form')).get('tipo'),
        mensagem,
        contato: $('contato').value.trim(),
        site: $('site').value,
        versao,
        origem,
        aberta: Date.now() - aberta,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.mensagem || 'Não deu para enviar agora. Tente de novo.');
    const falhas = [];
    if (j.id && j.chave) {
      for (const [i, a] of anexos.entries()) {
        dizer(`Enviando anexo ${i + 1} de ${anexos.length}…`);
        try {
          await mandarAnexo(a, j.id, j.chave);
        } catch (e) {
          falhas.push(`“${a.arquivo.name}”: ${mensagemDe(e)}`);
        }
      }
    }
    for (const a of anexos) URL.revokeObjectURL(a.url);
    anexos = [];
    desenhar();
    $('form').reset();
    $('contador').textContent = '0 de 3000';
    if (falhas.length)
      dizer(
        `Recebemos o seu relato, mas ${falhas.join('; ')}. Mande de novo pelo formulário se for importante.`,
        'erro',
      );
    else dizer('Recebemos o seu relato. Obrigado por ajudar a melhorar o Psixia!', 'ok');
  } catch (e) {
    dizer(mensagemDe(e), 'erro');
  } finally {
    $('enviar').disabled = false;
  }
});
