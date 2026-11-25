// A página de administração do Psixia (pedido do Bruno, 13/11): só no endereço secreto
// (/api/admin/<ADMIN_CAMINHO>/), fora dos buscadores (X-Robots-Tag), sem nada externo (CSP), e
// só abre com a senha (segredo ADMIN_SENHA) e o código do Google Authenticator.
// Nela: tempo do teste grátis, licenças grátis por e-mail, desligar o código de quem perdeu o
// celular, vendas e o registro do que foi feito.

export const ADMIN_HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<title>Administração</title>
<link rel="stylesheet" href="admin.css">
<script src="admin.js" defer></script>
</head>
<body>
<main>
  <div class="marca"><img src="/logo.svg" alt="" width="40" height="40"><h1>Administração do Psixia</h1></div>

  <section id="entrar" hidden>
    <form id="form-entrar" autocomplete="on">
      <input type="text" name="username" value="administracao" autocomplete="username" hidden>
      <label>Senha<input id="senha" type="password" autocomplete="current-password" required></label>
      <div id="cadastro" hidden>
        <p>Primeiro acesso: abra o <strong>Google Authenticator</strong>, toque em <strong>+</strong> e em <strong>Ler código QR</strong>.</p>
        <div id="qr" class="qr"></div>
        <p class="suave">Sem câmera? Toque em "Inserir chave de configuração" e digite: <code id="segredo"></code></p>
      </div>
      <label>Código de 6 números do autenticador<input id="codigo" inputmode="numeric" autocomplete="one-time-code" placeholder="000 000"></label>
      <p class="suave">Perdeu o celular? Use um dos códigos de reserva no lugar do código.</p>
      <button type="submit">Entrar</button>
      <p id="erro-entrar" class="erro" role="alert"></p>
    </form>
  </section>

  <section id="reserva" hidden>
    <h2>Guarde os códigos de reserva</h2>
    <p>Cada um entra uma vez, no lugar do código do celular, se você perder o aparelho. Guarde num lugar seguro (o gerenciador de senhas do Google serve). Eles não aparecem de novo.</p>
    <pre id="lista-reserva"></pre>
    <button id="guardei">Guardei, continuar</button>
  </section>

  <section id="painel" hidden>
    <div class="topo"><p class="suave" id="atualizado"></p><button id="sair" class="secundario">Sair</button></div>
    <div class="cartoes" id="cartoes"></div>

    <h2>Feedbacks <span id="fb-contagem" class="suave"></span></h2>
    <p class="suave">Relatos de bug, sugestões e dúvidas mandados pela página /suporte e pelo app. Os não lidos ficam no topo.</p>
    <div id="feedbacks" class="feedbacks"></div>

    <h2>Uso e limites</h2>
    <p class="suave">Quanto do plano grátis já foi usado. Amarelo a partir de 70%, vermelho a partir de 90%.</p>
    <div id="uso-aviso" class="aviso" role="status" hidden></div>
    <div id="uso" class="medidores"></div>
    <p class="suave" id="uso-rodape"></p>

    <h2>Teste grátis</h2>
    <form id="form-dias" class="linha">
      <label>Dias de teste para todo mundo<input id="dias" type="number" min="0" max="3650" required></label>
      <button type="submit">Salvar</button>
    </form>
    <p class="suave">Vale para todos, contado do primeiro login de cada pessoa (quem já está no teste também ganha ou perde a diferença).</p>

    <h2>Liberar licença grátis</h2>
    <form id="form-cortesia">
      <label>E-mail da conta Google ou Outlook<input id="c-email" type="email" required autocomplete="off"></label>
      <div class="linha">
        <label>Até<input id="c-ate" type="date"></label>
        <label class="caixa"><input id="c-sem-prazo" type="checkbox"> Sem prazo</label>
      </div>
      <label>Anotação (só você vê)<input id="c-nota" maxlength="200" autocomplete="off"></label>
      <button type="submit">Liberar</button>
      <p id="msg-cortesia" class="suave" role="status"></p>
    </form>

    <h2>Pessoas</h2>
    <form id="form-busca" class="linha"><input id="busca" type="search" placeholder="Buscar e-mail"><button type="submit" class="secundario">Buscar</button></form>
    <div class="tabela"><table><thead><tr><th>E-mail</th><th>Cadastro</th><th>Último acesso</th><th>Uso (30 dias)</th><th>Situação</th><th>Até</th><th>Código</th><th></th></tr></thead><tbody id="pessoas"></tbody></table></div>

    <h2>Vendas</h2>
    <div class="tabela"><table><thead><tr><th>Data</th><th>E-mail</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Pagamento</th></tr></thead><tbody id="vendas"></tbody></table></div>

    <h2>Registro</h2>
    <ul id="registro" class="registro"></ul>
  </section>
</main>
</body>
</html>`;

export const ADMIN_CSS = `
/* Mesmo estilo "Clínico" do app e do site (packages/ui/src/tokens.css): fundo cinza-claro, cartões
   brancos, Inter, azul Psixia. Claro e escuro seguem o aparelho, ou a escolha feita no app
   (admin.js lê psixia.tema e põe data-tema). A Inter vem do próprio site (/fonte/). */
@font-face { font-family: "Inter Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("/fonte/inter-latin-wght-normal.woff2") format("woff2-variations"); }
:root { color-scheme: light; --fundo:#f3f5f9; --superficie:#e9edf4; --cartao:#ffffff; --borda:#e5e7eb; --texto:#111827; --suave:#4b5563; --cor:#2549b8; --cor-forte:#1a3587; --sobre-cor:#ffffff; --perigo:#b42318; --perigo-fundo:#fde8e6; --aviso:#7a4b00; --aviso-fundo:#fdf0d5; --sombra:0 1px 2px rgb(0 0 0 / .08); }
@media (prefers-color-scheme: dark) { :root:not([data-tema="claro"]) { color-scheme: dark; --fundo:#0f1115; --superficie:#1a1d24; --cartao:#15181e; --borda:#262a33; --texto:#e7e9ee; --suave:#9aa1ad; --cor:#8eaaff; --cor-forte:#b5c7ff; --sobre-cor:#0b1530; --perigo:#ff8a7a; --perigo-fundo:#44201c; --aviso:#f5cf7a; --aviso-fundo:#3a2e12; --sombra:none; } }
:root[data-tema="escuro"] { color-scheme: dark; --fundo:#0f1115; --superficie:#1a1d24; --cartao:#15181e; --borda:#262a33; --texto:#e7e9ee; --suave:#9aa1ad; --cor:#8eaaff; --cor-forte:#b5c7ff; --sobre-cor:#0b1530; --perigo:#ff8a7a; --perigo-fundo:#44201c; --aviso:#f5cf7a; --aviso-fundo:#3a2e12; --sombra:none; }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin:0; background:var(--fundo); color:var(--texto); font:15px/1.5 "Inter Variable", system-ui, -apple-system, "Segoe UI", sans-serif; }
main { width: 100%; padding: 24px 16px 64px; }
@media (min-width: 900px) { main { padding: 28px 40px 64px; } }
#entrar, #reserva { max-width: 480px; margin-left: auto; margin-right: auto; }
.marca { display:flex; align-items:center; gap:12px; margin: 0 0 20px; }
.marca img { width: 40px; height: 40px; border-radius: 50%; display:block; }
h1 { font-size: 22px; font-weight: 650; letter-spacing: -.01em; margin: 0; }
h2 { font-size: 17px; font-weight: 650; margin: 28px 0 8px; }
section { background: var(--cartao); border:1px solid var(--borda); border-radius: 14px; padding: 18px; box-shadow: var(--sombra); }
label { display:flex; flex-direction:column; gap:4px; margin: 0 0 12px; font-weight: 600; font-size: 14px; }
input { font: inherit; height: 40px; padding: 0 12px; border:1px solid var(--borda); border-radius: 8px; background: var(--superficie); color: var(--texto); min-width: 0; }
input[type="checkbox"] { height: auto; accent-color: var(--cor); }
input:focus-visible, button:focus-visible, summary:focus-visible { outline: 2px solid var(--cor); outline-offset: 2px; }
button { font: inherit; font-weight: 600; height: 40px; padding: 0 16px; border-radius: 8px; border: 1px solid transparent; background: var(--cor); color: var(--sobre-cor); cursor: pointer; }
button:hover { background: var(--cor-forte); }
button.secundario { background: var(--cartao); color: var(--texto); border-color: var(--borda); }
button.secundario:hover { background: var(--superficie); }
button.perigo { background: transparent; color: var(--perigo); border-color: var(--borda); height: 32px; padding: 0 10px; font-size: 13px; }
button.perigo:hover { background: var(--perigo-fundo); }
.linha { display:flex; gap:12px; align-items:flex-end; flex-wrap: wrap; }
.linha label { flex: 1 1 180px; }
.caixa { flex-direction: row !important; align-items:center; font-weight: 500; }
.suave { color: var(--suave); font-size: 13px; margin: 4px 0 12px; }
.erro { color: var(--perigo); min-height: 1.5em; }
.qr { width: 220px; max-width: 100%; background:#fff; padding: 8px; border-radius: 8px; }
.qr svg { display:block; width:100%; height:auto; }
code, pre { font-family: ui-monospace, monospace; }
pre { background: var(--superficie); padding: 12px; border-radius: 8px; font-size: 16px; overflow-x: auto; }
.topo { display:flex; justify-content: space-between; align-items: center; }
.cartoes { display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.cartao { background: var(--superficie); border:1px solid var(--borda); border-radius: 12px; padding: 12px; }
.cartao b { display:block; font-size: 22px; font-weight: 650; }
.cartao span { color: var(--suave); font-size: 13px; }
.tabela { overflow-x: auto; }
table { width:100%; border-collapse: collapse; font-size: 14px; }
th, td { text-align:left; padding: 8px 6px; border-bottom: 1px solid var(--borda); white-space: nowrap; }
th { color: var(--suave); font-weight: 600; }
.aviso { border:1px solid var(--borda); border-left-width: 4px; border-radius: 10px; padding: 10px 12px; margin: 8px 0 12px; }
.aviso p { margin: 0; }
.aviso.atencao { border-left-color: var(--aviso); background: var(--aviso-fundo); }
.aviso.perigo { border-left-color: var(--perigo); background: var(--perigo-fundo); }
.medidores { display:grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 10px; }
.medidor { background: var(--superficie); border:1px solid var(--borda); border-radius: 12px; padding: 12px; }
.medidor h3 { font-size: 14px; margin: 0 0 2px; }
.medidor .valor { font-size: 20px; font-weight: 700; }
.medidor .valor small { font-size: 13px; font-weight: 500; color: var(--suave); }
.medidor progress { width:100%; height: 10px; margin: 6px 0; accent-color: var(--cor); }
.medidor.atencao progress { accent-color: var(--aviso); }
.medidor.perigo progress { accent-color: var(--perigo); }
.medidor .dias { display:flex; align-items:flex-end; gap:2px; height: 28px; margin-top: 6px; }
.medidor .dias i { flex:1; background: var(--cor); opacity:.55; min-height:1px; border-radius: 2px 2px 0 0; }
.medidor details summary { cursor:pointer; color: var(--suave); font-size: 13px; }
.registro { padding-left: 18px; color: var(--suave); font-size: 13px; }
.feedbacks { display:flex; flex-direction:column; gap:10px; }
.feedback { border:1px solid var(--borda); border-radius: 10px; padding: 12px 14px; background: var(--cartao); }
.feedback.novo { border-left: 4px solid var(--cor); }
.feedback .cab { display:flex; flex-wrap:wrap; gap:8px; align-items:center; font-size:13px; color: var(--suave); margin-bottom: 6px; }
.feedback .tipo { font-weight:600; padding:2px 8px; border-radius:999px; background: var(--superficie); color: var(--texto); }
.feedback .tipo.bug { background: var(--perigo-fundo); color: var(--perigo); }
.feedback p { margin: 0 0 8px; white-space: pre-wrap; overflow-wrap: anywhere; }
.feedback .anexos { display:flex; flex-wrap:wrap; gap:10px; margin: 0 0 8px; }
.feedback .anexos figure { margin:0; max-width: 260px; }
.feedback .anexos img, .feedback .anexos video { max-width:100%; max-height:200px; border-radius:8px; border:1px solid var(--borda); display:block; }
.feedback .anexos figcaption { font-size:12px; overflow-wrap:anywhere; }
.feedback .acoes { display:flex; gap:8px; flex-wrap:wrap; align-items:center; }
.feedback .acoes button { height:32px; padding:0 10px; font-size:13px; }
`;

export const ADMIN_JS = `
(() => {
  const $ = (id) => document.getElementById(id);
  // Mesma escolha de tema do app (claro/escuro), guardada neste mesmo site; sem escolha, segue o aparelho.
  try { const t = localStorage.getItem('psixia.tema'); if (t === 'claro' || t === 'escuro') document.documentElement.setAttribute('data-tema', t); } catch (e) { /* segue o aparelho */ }
  const mostrar = (id) => { for (const s of ['entrar', 'reserva', 'painel']) $(s).hidden = s !== id; };
  const data = (ms) => ms ? new Date(ms).toLocaleDateString('pt-BR') : '';
  const dinheiro = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const SEM_PRAZO = Date.UTC(2100, 0, 1);
  const NOMES = { teste: 'Teste grátis', pago: 'Pago', cortesia: 'Grátis (cortesia)' };
  const SITUACOES = { criada: 'Aberta', pendente: 'Esperando', aprovada: 'Aprovada', recusada: 'Recusada', estornada: 'Estornada', cancelada: 'Cancelada', valor_errado: 'Valor errado' };

  async function api(acao, corpo) {
    const r = await fetch(acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}), credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.mensagem || 'Falha (' + r.status + ').'); e.status = r.status; throw e; }
    return j;
  }

  const GRUPOS = { cloudflare: 'Cloudflare', google: 'Google', microsoft: 'Microsoft' };
  const numero = (v) => v.toLocaleString('pt-BR');
  const tamanho = (v) => (v >= 1073741824 ? (v / 1073741824).toFixed(2) + ' GB' : v >= 1048576 ? (v / 1048576).toFixed(1) + ' MB' : numero(v) + ' bytes');

  function desenharUso(u) {
    const avisos = [];
    const caixa = $('uso');
    const cartoes = [];
    if (!u.cloudflare.ligado) avisos.push(['atencao', u.cloudflare.motivo]);
    else if (u.cloudflare.erro) avisos.push(['perigo', 'Não consegui ler o Cloudflare: ' + u.cloudflare.erro]);
    for (const m of u.medidores) {
      if (m.limite && m.nivel !== 'ok') avisos.push([m.nivel, m.nome + ': ' + Math.round((m.uso / m.limite) * 100) + '% do limite grátis. ' + m.nota]);
      const c = document.createElement('div');
      c.className = 'medidor ' + m.nivel;
      const h = document.createElement('h3');
      h.textContent = GRUPOS[m.grupo] + ' · ' + m.nome;
      const v = document.createElement('div');
      v.className = 'valor';
      const eBytes = m.id === 'cf-do-armazenamento';
      v.textContent = eBytes ? tamanho(m.uso) : numero(m.uso);
      if (m.limite) { const s = document.createElement('small'); s.textContent = ' de ' + (eBytes ? tamanho(m.limite) : numero(m.limite)) + ' (' + Math.round((m.uso / m.limite) * 1000) / 10 + '%)'; v.append(s); }
      c.append(h, v);
      if (m.limite) { const p = document.createElement('progress'); p.max = m.limite; p.value = Math.min(m.uso, m.limite); c.append(p); }
      const per = document.createElement('div');
      per.className = 'suave';
      per.textContent = m.periodo;
      c.append(per);
      if (m.dias && m.dias.some((d) => d.valor > 0)) {
        const g = document.createElement('div');
        g.className = 'dias';
        const maior = Math.max(...m.dias.map((d) => d.valor), 1);
        for (const d of m.dias) { const b = document.createElement('i'); b.title = d.dia + ': ' + numero(d.valor); b.style.height = Math.max(1, Math.round((d.valor / maior) * 28)) + 'px'; g.append(b); }
        c.append(g);
      }
      const det = document.createElement('details');
      const sum = document.createElement('summary');
      sum.textContent = 'O que é isso';
      const nota = document.createElement('p');
      nota.className = 'suave';
      nota.textContent = m.nota;
      det.append(sum, nota);
      c.append(det);
      cartoes.push(c);
    }
    caixa.replaceChildren(...cartoes);
    const av = $('uso-aviso');
    av.hidden = avisos.length === 0;
    const pior = avisos.some((a) => a[0] === 'perigo') ? 'perigo' : 'atencao';
    av.className = 'aviso ' + pior;
    av.replaceChildren(...avisos.map(([, texto]) => { const p = document.createElement('p'); p.textContent = texto; return p; }));
    const abertos = u.aberturasPorDia.slice(-7).reduce((a, d) => a + d.valor, 0);
    $('uso-rodape').textContent = (u.cloudflare.ligado && u.cloudflare.scripts.length ? 'Workers hoje: ' + u.cloudflare.scripts.map((s) => s.nome + ' ' + numero(s.pedidos)).join(', ') + '. ' : '')
      + 'Aberturas do app nos últimos 7 dias (contadas pelos aparelhos): ' + numero(abertos) + '. '
      + (u.ultimaRemessa ? 'Última contagem recebida do app: ' + new Date(u.ultimaRemessa).toLocaleString('pt-BR') + '.' : 'Ainda nenhum aparelho mandou a contagem do Google/Microsoft.');
  }

  function frequencia(u) {
    if (!u.dias30) return 'Parada (sem uso em 30 dias)';
    const rotulo = u.dias7 >= 5 ? 'Quase todo dia' : u.dias7 >= 2 ? 'Algumas vezes por semana' : u.dias30 >= 4 ? 'Uma vez por semana' : 'Raramente';
    return rotulo + ' · ' + u.dias30 + ' de 30 dias';
  }

  const TIPOS_FB = { bug: 'Bug', sugestao: 'Sugestão', duvida: 'Dúvida', outro: 'Outro' };
  async function carregarFeedbacks() {
    let f;
    try { f = await api('feedbacks'); } catch (e) { $('feedbacks').textContent = 'Não consegui carregar: ' + e.message; return; }
    $('fb-contagem').textContent = f.naoLidos ? '(' + f.naoLidos + ' não lido' + (f.naoLidos > 1 ? 's' : '') + ')' : '(nada novo)';
    if (!f.itens.length) { const p = document.createElement('p'); p.className = 'suave'; p.textContent = 'Ainda nenhum relato.'; $('feedbacks').replaceChildren(p); return; }
    $('feedbacks').replaceChildren(...f.itens.map((x) => {
      const c = document.createElement('div');
      c.className = 'feedback' + (x.lido ? '' : ' novo');
      const cab = document.createElement('div');
      cab.className = 'cab';
      const tipo = document.createElement('span');
      tipo.className = 'tipo ' + x.tipo;
      tipo.textContent = TIPOS_FB[x.tipo] || x.tipo;
      const quando = document.createElement('span');
      quando.textContent = new Date(x.criado).toLocaleString('pt-BR') + (x.origem === 'app' ? ' · pelo app' : '') + (x.versao ? ' · versão ' + x.versao : '');
      cab.append(tipo, quando);
      const msg = document.createElement('p');
      msg.textContent = x.mensagem;
      const midia = document.createElement('div');
      midia.className = 'anexos';
      for (const a of x.anexos || []) {
        const url = 'anexo?id=' + a.id;
        const fig = document.createElement('figure');
        const el = document.createElement(a.tipo.startsWith('video/') ? 'video' : 'img');
        el.src = url;
        if (el.tagName === 'VIDEO') { el.controls = true; el.preload = 'none'; } else { el.loading = 'lazy'; el.alt = a.nome; }
        const leg = document.createElement('figcaption');
        const link = document.createElement('a');
        link.href = url; link.target = '_blank'; link.rel = 'noreferrer';
        link.textContent = a.nome + ' (' + tamanho(a.tamanho) + ')';
        leg.append(link);
        fig.append(el, leg);
        midia.append(fig);
      }
      const acoes = document.createElement('div');
      acoes.className = 'acoes';
      if (x.contato) { const a = document.createElement('a'); a.href = 'mailto:' + x.contato; a.textContent = 'Responder: ' + x.contato; a.rel = 'noreferrer'; acoes.append(a); }
      const lido = document.createElement('button');
      lido.className = 'secundario';
      lido.textContent = x.lido ? 'Marcar como não lido' : 'Marcar como lido';
      lido.onclick = async () => { await api('feedback-lido', { id: x.id, lido: !x.lido }); carregarFeedbacks(); };
      const apagar = document.createElement('button');
      apagar.className = 'perigo';
      apagar.textContent = 'Apagar';
      apagar.onclick = async () => { if (confirm('Apagar este relato?')) { await api('feedback-apagar', { id: x.id }); carregarFeedbacks(); } };
      acoes.append(lido, apagar);
      c.append(cab, msg, midia, acoes);
      return c;
    }));
  }

  function celula(texto) { const td = document.createElement('td'); td.textContent = texto; return td; }

  async function carregar(busca) {
    let d;
    try { d = await api('dados', { busca: busca || '' }); }
    catch (e) { if (e.status === 401) { mostrar('entrar'); return; } throw e; }
    mostrar('painel');
    $('atualizado').textContent = 'Atualizado às ' + new Date().toLocaleTimeString('pt-BR');
    const r = d.resumo;
    $('dias').value = r.diasTeste;
    const cartoes = [['Pessoas', r.usuarios], ['Usaram hoje', r.ativosHoje], ['Usaram em 7 dias', r.ativos7], ['Usaram em 30 dias', r.ativos30], ['No teste', r.emTeste], ['Pagantes', r.pagantes], ['Grátis', r.cortesias], ['Vendas', r.vendas], ['Recebido', dinheiro(r.recebido)]];
    $('cartoes').replaceChildren(...cartoes.map(([n, v]) => { const c = document.createElement('div'); c.className = 'cartao'; const b = document.createElement('b'); b.textContent = v; const s = document.createElement('span'); s.textContent = n; c.append(b, s); return c; }));
    const agora = Date.now();
    $('pessoas').replaceChildren(...d.usuarios.map((u) => {
      const tr = document.createElement('tr');
      const vencida = u.ate < agora;
      tr.append(celula(u.email), celula(data(u.cadastro)), celula(u.ultimoAcesso ? data(u.ultimoAcesso) : ''), celula(frequencia(u)), celula(vencida ? 'Vencida' : NOMES[u.tipo]), celula(u.ate >= SEM_PRAZO ? 'Sem prazo' : data(u.ate)), celula(u.doisFatores ? 'Ligado' : ''));
      const acoes = document.createElement('td');
      if (u.cortesiaAte) { const b = document.createElement('button'); b.className = 'perigo'; b.textContent = 'Tirar grátis'; b.onclick = async () => { if (confirm('Tirar a licença grátis de ' + u.email + '?')) { await api('cortesia', { email: u.email, ate: null }); carregar($('busca').value); } }; acoes.append(b); }
      if (u.doisFatores) { const b = document.createElement('button'); b.className = 'perigo'; b.textContent = 'Desligar código'; b.onclick = async () => { if (confirm('Desligar o código do autenticador de ' + u.email + '? Faça só se a própria pessoa pediu (perdeu o celular).')) { await api('desligar2fa', { email: u.email }); carregar($('busca').value); } }; acoes.append(' ', b); }
      tr.append(acoes);
      return tr;
    }));
    $('vendas').replaceChildren(...d.compras.map((c) => { const tr = document.createElement('tr'); tr.append(celula(data(c.criada)), celula(c.email), celula(c.anos + (c.anos > 1 ? ' anos' : ' ano')), celula(dinheiro(c.valor)), celula(SITUACOES[c.situacao] || c.situacao), celula(c.pagamento || '')); return tr; }));
    carregarFeedbacks();
    api('uso').then(desenharUso).catch((e) => { $('uso').textContent = 'Não consegui carregar o uso: ' + e.message; });
    $('registro').replaceChildren(...r.registro.map((x) => { const li = document.createElement('li'); li.textContent = new Date(x.quando).toLocaleString('pt-BR') + ': ' + x.oQue; return li; }));
  }

  $('form-entrar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('erro-entrar').textContent = '';
    try {
      const r = await api('entrar', { senha: $('senha').value, codigo: $('codigo').value.replace(/\\s/g, '') });
      if (r.cadastrar) {
        $('cadastro').hidden = false;
        $('qr').innerHTML = r.qr;
        $('segredo').textContent = r.segredo;
        $('codigo').required = true;
        $('codigo').focus();
        return;
      }
      $('senha').value = ''; $('codigo').value = '';
      if (r.reserva) { $('lista-reserva').textContent = r.reserva.join('\\n'); mostrar('reserva'); return; }
      await carregar();
    } catch (e) { $('erro-entrar').textContent = e.message; }
  });
  $('guardei').addEventListener('click', () => { $('lista-reserva').textContent = ''; carregar(); });
  $('sair').addEventListener('click', async () => { await api('sair'); mostrar('entrar'); });
  $('form-dias').addEventListener('submit', async (ev) => { ev.preventDefault(); await api('dias', { dias: Number($('dias').value) }); carregar(); });
  $('c-sem-prazo').addEventListener('change', () => { $('c-ate').disabled = $('c-sem-prazo').checked; });
  $('form-cortesia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const semPrazo = $('c-sem-prazo').checked;
    const dia = $('c-ate').value;
    if (!semPrazo && !dia) { $('msg-cortesia').textContent = 'Escolha a data ou marque Sem prazo.'; return; }
    try {
      await api('cortesia', { email: $('c-email').value, ate: semPrazo ? 'sem_prazo' : new Date(dia + 'T23:59:59-03:00').getTime(), nota: $('c-nota').value });
      $('msg-cortesia').textContent = 'Liberada para ' + $('c-email').value + '. A pessoa recebe ao abrir o Psixia com essa conta.';
      $('c-email').value = ''; $('c-nota').value = '';
      carregar();
    } catch (e) { $('msg-cortesia').textContent = e.message; }
  });
  $('form-busca').addEventListener('submit', (ev) => { ev.preventDefault(); carregar($('busca').value); });
  carregar().catch((e) => { mostrar('entrar'); $('erro-entrar').textContent = e.message; });
})();
`;
