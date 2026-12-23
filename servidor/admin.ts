// A página de administração do Psixia (pedido do Bruno, 13/11): só no endereço secreto
// (/api/admin/<ADMIN_CAMINHO>/), fora dos buscadores (X-Robots-Tag), sem nada externo (CSP), e
// só abre com a senha (segredo ADMIN_SENHA) e o código do Google Authenticator.
// Nela: quem está usando, feedbacks, uso e limites do plano grátis, tempo do teste grátis,
// licenças grátis por e-mail, desligar o código de quem perdeu o celular, vendas e o registro
// do que foi feito.
//
// Layout novo (aprovado pelo Bruno em 23/12): seis partes num menu em pílula (no celular, a
// barra flutuante de baixo, como no app). A CSP da página não deixa estilo nem script dentro do
// HTML: tudo o que muda de tamanho (barras, trilhos) é posto pelo admin.js com style.setProperty,
// e todo texto que vem de fora (e-mails, relatos) entra com textContent, nunca como HTML.

const IC: Record<string, string> = {
  grade:
    '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  recado: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  pessoas:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  medidor: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  chave:
    '<path d="M2 18v3c0 .6.4 1 1 1h4v-3h3v-3h2l1.4-1.4a6.5 6.5 0 1 0-4-4Z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
  historia:
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  atualizar:
    '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  carta: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  visto: '<path d="M20 6 9 17l-5-5"/>',
  lixo: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  alerta:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  bug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3 3 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
  ideia:
    '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  duvida:
    '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  presente:
    '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
  cartao: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
  cadeado: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  escudo:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  seta: '<path d="m9 18 6-6-6-6"/>',
  mais: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  menos: '<path d="M5 12h14"/>',
  relogio: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
};
const ic = (n: string) =>
  `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n] ?? ''}</svg>`;

const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" aria-hidden="true"><circle cx="256" cy="256" r="256" fill="#0B0B0B"/><path fill="#fff" fill-rule="evenodd" transform="translate(139.5 97.3) scale(0.3890)" d="M85 807C174 798 280 749 340 689C372 656 391 623 400 584C404 568 404 523 400 509C392 478 379 452 357 428C332 401 306 382 250 353C199 326 186 317 163 296C148 281 140 270 133 256C120 230 119 197 130 170C150 122 197 84 248 74C259 71 290 70 303 72C362 79 414 114 428 158C438 187 435 228 422 268C408 308 387 335 355 352C347 357 347 358 353 360C377 369 430 371 464 365C504 357 568 335 582 324C600 310 591 267 560 221C540 191 500 146 448 94C397 45 354 21 294 10C279 8 229 8 213 11C97 32 15 125 9 240C8 253 8 353 8 520L8 780L11 785C17 798 26 805 42 807C51 808 73 808 85 807ZM327 197C338 193 343 186 345 175C348 155 336 140 316 140C294 140 280 159 288 180C290 186 298 196 304 198C310 200 321 199 327 197Z"/></svg>';
const MARCA = `<div class="marca">${LOGO}<span>Psixia</span><span class="marca-etq">Administração</span></div>`;

/** [chave, nome no menu, ícone, nome curto na barra do celular] */
const ABAS: [string, string, string, string][] = [
  ['geral', 'Visão geral', 'grade', 'Resumo'],
  ['feedbacks', 'Feedbacks', 'recado', 'Feedbacks'],
  ['pessoas', 'Pessoas', 'pessoas', 'Pessoas'],
  ['uso', 'Uso e limites', 'medidor', 'Uso'],
  ['licencas', 'Licenças', 'chave', 'Licenças'],
  ['registro', 'Registro', 'historia', 'Registro'],
];
const aba = ([k, nome, icone, curto]: [string, string, string, string], doca: boolean) =>
  `<button type="button" role="tab" data-ir="${k}" aria-selected="${k === 'geral'}"${doca ? ` aria-label="${nome}"` : ''}>${ic(icone)}${doca ? `<span class="n">${curto}</span>` : `<span>${nome}</span>`}${k === 'feedbacks' ? '<span class="conta" data-conta-fb data-zero>0</span>' : ''}</button>`;
const ajuda = (alvo: string, rotulo: string) =>
  `<button type="button" class="ajuda" aria-expanded="false" aria-controls="${alvo}" aria-label="${rotulo}">${ic('info')}</button>`;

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
<body data-estado="abrindo">

<div class="casca">
  <header class="topo">
    ${MARCA}
    <nav class="menu" role="tablist" aria-label="Partes da administração">${ABAS.map((a) => aba(a, false)).join('')}</nav>
    <span class="espaco"></span>
    <button type="button" class="botao leve" id="sair" aria-label="Sair">${ic('sair')}<span>Sair</span></button>
  </header>

  <div class="cabeca">
    <h1 class="titulo-tela">Administração <span id="hoje"></span></h1>
    <span class="espaco"></span>
    <span class="atualizado" id="atualizado" role="status"></span>
    <button type="button" class="botao leve redondo" id="atualizar" aria-label="Atualizar agora">${ic('atualizar')}</button>
  </div>

  <main>
  <section class="tela ativa" id="tela-geral" role="tabpanel" aria-label="Visão geral">
    <div class="grade">
      <section class="cartao noite c5" aria-labelledby="precisa-titulo">
        <span class="rotulo">Precisa de você</span>
        <h2 id="precisa-titulo">Carregando</h2>
        <div class="chips" id="precisa-chips"></div>
        <p class="em-dia" id="precisa-em-dia" hidden>${ic('visto')}<span>Nenhum relato novo, nenhum limite em atenção e nenhuma licença grátis perto do fim.</span></p>
      </section>
      <section class="cartao c7" aria-labelledby="h-usando">
        <header><h2 id="h-usando">Quem está usando</h2>${ajuda('n-usando', 'Como é contado')}<span class="espaco"></span><button type="button" class="elo" data-ir="pessoas">Ver as pessoas ${ic('seta')}</button></header>
        <div class="nota" id="n-usando"><div><p>Conta só quem entrou e em que dia, nunca o que a pessoa faz no app. As aberturas são contadas pelos aparelhos e chegam sem nome.</p></div></div>
        <div class="usando">
          <div>
            <div class="numero" id="n-pessoas">0</div>
            <div class="sub">pessoas cadastradas</div>
            <div class="trio"><div><span>Usaram hoje</span><b id="n-hoje">0</b></div><div><span>Em 7 dias</span><b id="n-7">0</b></div><div><span>Em 30 dias</span><b id="n-30">0</b></div></div>
          </div>
          <div class="lado-graf">
            <div class="legenda"><span id="aberturas-legenda">Aberturas do app por dia</span></div>
            <div id="aberturas" class="graf-caixa"></div>
          </div>
        </div>
      </section>

      <div class="faixa-numeros">
        <section class="cartao tijolo"><span class="rotulo">No teste</span><div class="numero" id="n-teste">0</div><span class="sub">teste grátis de <span data-dias-teste>0</span> dias</span></section>
        <section class="cartao tijolo"><span class="rotulo">Pagantes</span><div class="numero" id="n-pagantes">0</div><span class="sub">com licença paga em dia</span></section>
        <section class="cartao tijolo"><span class="rotulo">Grátis</span><div class="numero" id="n-gratis">0</div><span class="sub">licenças de cortesia</span></section>
        <section class="cartao tijolo"><span class="rotulo">Vendas</span><div class="numero" id="n-vendas">0</div><span class="sub">aprovadas</span></section>
        <section class="cartao tijolo"><span class="rotulo">Recebido</span><div class="numero"><span class="moeda">R$</span><span id="n-recebido">0</span><small id="n-recebido-centavos">,00</small></div><span class="sub">soma das vendas aprovadas</span></section>
      </div>

      <section class="cartao c7" aria-labelledby="h-cheios">
        <header><h2 id="h-cheios">Plano grátis: os mais cheios</h2><span class="espaco"></span><button type="button" class="elo" data-ir="uso"><span id="ver-medidores">Ver os medidores</span> ${ic('seta')}</button></header>
        <div class="linhas" id="cheios"></div>
      </section>
      <section class="cartao c5" aria-labelledby="geral-relatos-titulo">
        <header><h2 id="geral-relatos-titulo">Relatos novos</h2><span class="espaco"></span><button type="button" class="elo" data-ir="feedbacks">Abrir todos ${ic('seta')}</button></header>
        <ul class="lista" id="geral-relatos"></ul>
      </section>

      <section class="cartao c6" aria-labelledby="h-novas">
        <header><h2 id="h-novas">Chegaram nos últimos 7 dias</h2><span class="etq azul" id="novas-n">0</span><span class="espaco"></span><button type="button" class="elo" data-ir="pessoas">Ver as pessoas ${ic('seta')}</button></header>
        <ul class="lista" id="geral-novas"></ul>
      </section>
      <section class="cartao c6" aria-labelledby="h-ultimas">
        <header><h2 id="h-ultimas">Últimas ações</h2><span class="espaco"></span><button type="button" class="elo" data-ir="registro">Ver o registro ${ic('seta')}</button></header>
        <ul class="lista" id="geral-ultimas"></ul>
      </section>
    </div>
  </section>

  <section class="tela" id="tela-feedbacks" role="tabpanel" aria-label="Feedbacks">
    <div class="ferramentas">
      <div class="seg" id="fb-filtro" role="group" aria-label="Filtrar os relatos">
        <button type="button" data-filtro="todos" aria-pressed="true">Todos <b>0</b></button>
        <button type="button" data-filtro="novos" aria-pressed="false">Não lidos <b>0</b></button>
        <button type="button" data-filtro="bug" aria-pressed="false">Bugs <b>0</b></button>
        <button type="button" data-filtro="sugestao" aria-pressed="false">Sugestões <b>0</b></button>
        <button type="button" data-filtro="duvida" aria-pressed="false">Dúvidas <b>0</b></button>
        <button type="button" data-filtro="outro" aria-pressed="false">Outros <b>0</b></button>
      </div>
      ${ajuda('n-fb', 'De onde vêm os relatos')}
    </div>
    <div class="nota" id="n-fb"><div><p>Relatos de bug, sugestões e dúvidas mandados pela página /suporte e pelo app. Os não lidos ficam no topo.</p></div></div>
    <div class="fb" id="fb">
      <div class="fb-lista" id="fb-lista"></div>
      <div class="fb-leitura" id="fb-leitura"></div>
    </div>
    <p class="vazio" id="fb-vazio" hidden></p>
  </section>

  <section class="tela" id="tela-pessoas" role="tabpanel" aria-label="Pessoas">
    <form class="ferramentas" id="form-busca" role="search">
      <label class="busca">${ic('lupa')}<input id="busca" type="search" placeholder="Buscar e-mail" aria-label="Buscar e-mail" autocomplete="off"></label>
      <div class="seg" id="pessoas-filtro" role="group" aria-label="Filtrar por situação">
        <button type="button" data-filtro="todas" aria-pressed="true">Todas <b>0</b></button>
        <button type="button" data-filtro="teste" aria-pressed="false">No teste <b>0</b></button>
        <button type="button" data-filtro="pago" aria-pressed="false">Pagantes <b>0</b></button>
        <button type="button" data-filtro="cortesia" aria-pressed="false">Grátis <b>0</b></button>
        <button type="button" data-filtro="vencida" aria-pressed="false">Vencidas <b>0</b></button>
      </div>
      <span class="espaco"></span>
      <button type="button" class="botao" data-ir="licencas" data-foco="#c-email">${ic('presente')} Liberar licença grátis</button>
    </form>
    <section class="cartao" aria-label="Lista de pessoas">
      <table class="tabela tabela-pessoas">
        <thead><tr><th>E-mail</th><th>Cadastro</th><th>Último acesso</th><th>Uso em 30 dias</th><th>Situação</th><th>Até</th><th>Código</th><th><span class="so-leitor">Ações</span></th></tr></thead>
        <tbody id="pessoas"></tbody>
      </table>
      <p class="rodape-tabela" id="pessoas-rodape" role="status"></p>
    </section>
  </section>

  <section class="tela" id="tela-uso" role="tabpanel" aria-label="Uso e limites">
    <div class="aviso calmo" id="uso-aviso" role="status"></div>
    <div id="uso-grupos"></div>
    <div class="rodape-uso">
      <section class="cartao"><span class="rotulo">Workers hoje</span><div id="uso-workers" class="rodape-linhas"></div></section>
      <section class="cartao"><span class="rotulo">Aberturas do app em 7 dias</span><b id="uso-aberturas">0</b><span>contadas pelos aparelhos</span></section>
      <section class="cartao"><span class="rotulo">Última contagem recebida do app</span><b id="uso-remessa"></b><span>Google e Microsoft são contados em cada aparelho</span></section>
    </div>
  </section>

  <section class="tela" id="tela-licencas" role="tabpanel" aria-label="Licenças e vendas">
    <div class="grade">
      <section class="cartao c4" aria-labelledby="h-teste">
        <header><h2 id="h-teste">Teste grátis</h2>${ajuda('n-teste-nota', 'Como vale o teste grátis')}</header>
        <div class="nota" id="n-teste-nota"><div><p>Vale para todos, contado do primeiro login de cada pessoa (quem já está no teste também ganha ou perde a diferença).</p></div></div>
        <form id="form-dias" class="form-coluna">
          <span class="rotulo">Dias de teste para todo mundo</span>
          <div class="passo">
            <button type="button" class="botao leve redondo" data-passo-dias="-5" aria-label="Tirar 5 dias">${ic('menos')}</button>
            <div class="valor"><input id="dias" type="number" min="0" max="3650" required aria-label="Dias de teste para todo mundo"><span>dias</span></div>
            <button type="button" class="botao leve redondo" data-passo-dias="5" aria-label="Somar 5 dias">${ic('mais')}</button>
          </div>
          <p class="apoio" id="teste-agora"></p>
          <div class="fim folga"><button type="submit" class="botao">Salvar</button><span class="recado" id="recado-dias" role="status"></span></div>
        </form>
      </section>
      <section class="cartao c8" aria-labelledby="h-liberar">
        <header><h2 id="h-liberar">Liberar licença grátis</h2></header>
        <form id="form-cortesia" class="form-duplo">
          <label class="campo">E-mail da conta Google ou Outlook<input id="c-email" type="email" required autocomplete="off"></label>
          <div class="dupla">
            <label class="campo">Até<input id="c-ate" type="date"></label>
            <label class="chave"><input id="c-sem-prazo" type="checkbox" role="switch"><i></i> Sem prazo</label>
          </div>
          <label class="campo">Anotação (só você vê)<input id="c-nota" maxlength="200" autocomplete="off"></label>
          <div class="fim"><button type="submit" class="botao">${ic('presente')} Liberar</button><span class="recado" id="recado-cortesia" role="status"></span></div>
        </form>
      </section>
      <section class="cartao c5" aria-labelledby="h-cortesias">
        <header><h2 id="h-cortesias">Licenças grátis ativas</h2><span class="etq azul" id="cortesias-n">0</span></header>
        <ul class="lista cortesias" id="cortesias"></ul>
        <p class="rodape-tabela" id="cortesias-rodape" hidden></p>
      </section>
      <section class="cartao c7" aria-labelledby="h-vendas">
        <header><h2 id="h-vendas">Vendas</h2><span class="etq azul" id="vendas-aprovadas"></span><span class="etq" id="vendas-recebido"></span></header>
        <table class="tabela">
          <thead><tr><th>Data</th><th>E-mail</th><th>Plano</th><th>Valor</th><th>Situação</th><th>Pagamento</th></tr></thead>
          <tbody id="vendas"></tbody>
        </table>
        <p class="rodape-tabela" id="vendas-vazio" hidden>Ainda nenhuma venda.</p>
      </section>
    </div>
  </section>

  <section class="tela" id="tela-registro" role="tabpanel" aria-label="Registro">
    <section class="cartao estreito" aria-labelledby="h-registro">
      <header><h2 id="h-registro">Registro do que foi feito</h2>${ajuda('n-registro', 'O que entra no registro')}</header>
      <div class="nota" id="n-registro"><div><p>As 30 últimas ações: entradas na administração, mudanças no teste grátis, licenças grátis, códigos do autenticador e pagamentos.</p></div></div>
      <div id="registro"></div>
    </section>
  </section>
  </main>
</div>

<nav class="doca" role="tablist" aria-label="Partes da administração">${ABAS.map((a) => aba(a, true)).join('')}</nav>

<div class="cena">
  <div class="porta" data-passo="entrar">
    ${MARCA}
    <h1 id="entrar-titulo">Entrar</h1>
    <p class="abre" id="abre-entrar">Senha e o código do Google Authenticator.</p>
    <p class="abre" id="abre-primeiro" hidden>Abra o <strong>Google Authenticator</strong>, toque em <strong>+</strong> e em <strong>Ler código QR</strong>.</p>
    <form id="form-entrar" autocomplete="on">
      <input type="text" name="username" value="administracao" autocomplete="username" hidden>
      <label class="campo">Senha<input id="senha" type="password" autocomplete="current-password" required></label>
      <div class="qr-caixa" id="cadastro" hidden><div id="qr" class="qr"></div><p>Sem câmera? Toque em "Inserir chave de configuração" e digite:<code id="segredo"></code></p></div>
      <label class="campo">Código de 6 números do autenticador<input id="codigo" inputmode="numeric" autocomplete="one-time-code" placeholder="000 000"></label>
      <p class="dica" id="dica-reserva">Perdeu o celular? Use um dos códigos de reserva no lugar do código.</p>
      <button type="submit" class="botao">Entrar</button>
      <p id="erro-entrar" class="erro" role="alert"></p>
    </form>
  </div>
  <div class="porta" data-passo="reserva">
    ${MARCA}
    <h1>Guarde os códigos de reserva</h1>
    <p class="abre">Cada um entra uma vez, no lugar do código do celular, se você perder o aparelho. Guarde num lugar seguro (o gerenciador de senhas do Google serve). Eles não aparecem de novo.</p>
    <ul class="codigos" id="lista-reserva"></ul>
    <button type="button" class="botao" id="guardei">Guardei, continuar</button>
  </div>
</div>

<div class="torrada" id="torrada" role="status" aria-live="polite"><span class="certo">${ic('visto')}</span><span class="errado">${ic('alerta')}</span><span id="torrada-texto"></span></div>
</body>
</html>`;

export const ADMIN_CSS = `
/* O layout novo do app (packages/ui/src/tokens.css): Raven Black, Powder Blue, Midnight Navy,
   cartões brancos de raio 22, menu em pílula e a mesma curva de movimento. Claro e escuro seguem
   o aparelho, ou a escolha feita no app (admin.js lê psixia.tema e põe data-tema). As fontes vêm
   do próprio site (/fonte/), porque a CSP da página não deixa buscar nada fora. */
@font-face { font-family: "Inter Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("/fonte/inter-latin-wght-normal.woff2") format("woff2-variations"); }
@font-face { font-family: "Inter Tight Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("/fonte/inter-tight-latin-wght-normal.woff2") format("woff2-variations"); }
:root {
  --fonte: "Inter Variable", system-ui, -apple-system, "Segoe UI", sans-serif;
  --fonte-titulo: "Inter Tight Variable", "Inter Variable", system-ui, sans-serif;
  --curva: cubic-bezier(0.22, 1, 0.36, 1);
  --raio: 22px;
  --raio-ui: 14px;
}
:root, html[data-tema="claro"] {
  color-scheme: light;
  --fundo: #f1f6f9; --superficie: #e6eef3; --cartao: #ffffff; --borda: #dce5eb; --borda-suave: #edf2f5;
  --texto: #0b0b0b; --suave: #33434d; --fraco: #4e5a63;
  --primaria: #0b0b0b; --sobre-primaria: #ffffff; --foco: #002941;
  --grafico: #002941; --grafico-suave: #b6dfed; --trilho: #e6eef3;
  --info: #002941; --info-fundo: #b9e2f5; --info-fundo-leve: #e3f3fb;
  --perigo: #be1219; --perigo-fundo: #f8d3cf; --negativo: #e41c24;
  --aviso: #6e4300; --aviso-fundo: #f5d98f; --aviso-barra: #c98a00;
  --sombra: 0 1px 2px rgb(0 41 65 / 0.05), 0 18px 40px -22px rgb(0 41 65 / 0.18);
  --sombra-alta: 0 2px 4px rgb(0 41 65 / 0.06), 0 28px 60px -24px rgb(0 41 65 / 0.35);
}
html[data-tema="escuro"] {
  color-scheme: dark;
  --fundo: #0b0b0b; --superficie: #1a2630; --cartao: #121a21; --borda: #22303a; --borda-suave: #172028;
  --texto: #f3f6f8; --suave: #b4c0c8; --fraco: #8c99a3;
  --primaria: #b9e2f5; --sobre-primaria: #0b0b0b; --foco: #b9e2f5;
  --grafico: #b9e2f5; --grafico-suave: #2d4a5c; --trilho: #1a2630;
  --info: #b9e2f5; --info-fundo: #163447; --info-fundo-leve: #10222e;
  --perigo: #ff6b6b; --perigo-fundo: #3a1517; --negativo: #e41c24;
  --aviso: #f5cf7a; --aviso-fundo: #3a2e12; --aviso-barra: #f5cf7a;
  --sombra: none;
  --sombra-alta: 0 28px 60px -24px rgb(0 0 0 / 0.85);
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
html { background: var(--fundo); color: var(--texto); font-family: var(--fonte); font-size: 15px; line-height: 1.45; -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; }
body { margin: 0; min-height: 100svh; overflow-x: hidden; }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; }
h1, h2, h3, p { margin: 0; }
a { color: inherit; }
:focus-visible { outline: 2px solid var(--foco); outline-offset: 2px; }
svg.i { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.85; stroke-linecap: round; stroke-linejoin: round; }
.so-leitor { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.rotulo { font-size: 11px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: var(--fraco); }
.espaco { flex: 1; }

/* ---------- casca ---------- */
.casca { max-width: 1480px; margin: 0 auto; padding: 16px 24px 72px; }
.topo { display: flex; align-items: center; gap: 16px; margin-bottom: 22px; }
.marca { display: flex; align-items: center; gap: 10px; font-weight: 650; font-size: 17px; letter-spacing: -0.01em; }
.marca svg { width: 34px; height: 34px; display: block; }
html[data-tema="escuro"] .marca svg circle { fill: #f3f6f8; }
html[data-tema="escuro"] .marca svg path { fill: #0b0b0b; }
.marca-etq { font-size: 11px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: var(--fraco); border: 1px solid var(--borda); border-radius: 999px; padding: 4px 10px; }
.menu { position: relative; isolation: isolate; display: flex; padding: 4px; border-radius: 999px; background: var(--cartao); border: 1px solid var(--borda); box-shadow: var(--sombra); }
.menu::before { content: ""; position: absolute; z-index: -1; top: 4px; bottom: 4px; left: 0; width: var(--w, 0); border-radius: 999px; background: var(--primaria); transform: translateX(var(--x, 0)); transition: transform 0.45s var(--curva), width 0.45s var(--curva); }
.menu button { display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; min-height: 38px; padding: 0 15px; border-radius: 999px; font-size: 14.5px; font-weight: 500; color: var(--suave); white-space: nowrap; transition: color 0.3s; }
.menu button svg.i { display: none; }
.menu button[aria-selected="true"] { color: var(--sobre-primaria); font-weight: 600; }
.conta { min-width: 20px; height: 20px; padding: 0 6px; border-radius: 999px; display: inline-grid; place-items: center; font-size: 11.5px; font-weight: 700; background: var(--info-fundo); color: var(--info); font-variant-numeric: tabular-nums; }
.menu button[aria-selected="true"] .conta { background: var(--sobre-primaria); color: var(--primaria); }
.conta[data-zero] { display: none; }
.botao { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 42px; padding: 0 17px; border-radius: 999px; border: 1px solid transparent; background: var(--primaria); color: var(--sobre-primaria); font-weight: 600; font-size: 14.5px; text-decoration: none; white-space: nowrap; transition: transform 0.25s var(--curva), background 0.25s, box-shadow 0.25s; }
.botao:hover { transform: translateY(-1px); box-shadow: var(--sombra); }
.botao:active { transform: scale(0.96); }
.botao:disabled { opacity: 0.55; pointer-events: none; }
.botao.leve { background: var(--cartao); color: var(--texto); border-color: var(--borda); font-weight: 500; }
.botao.redondo { width: 42px; padding: 0; }
.botao.pequeno { min-height: 34px; padding: 0 12px; font-size: 13px; }
.botao.risco { background: transparent; color: var(--perigo); border-color: color-mix(in srgb, var(--perigo) 38%, transparent); font-weight: 500; }
.botao.risco:hover { background: var(--perigo-fundo); }
.girando svg.i { animation: gira 0.8s var(--curva); }
@keyframes gira { to { transform: rotate(360deg); } }

.cabeca { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin-bottom: 18px; }
.titulo-tela { font-family: var(--fonte-titulo); font-weight: 400; font-size: clamp(26px, 3vw, 38px); letter-spacing: -0.035em; line-height: 1.08; }
.titulo-tela span { color: var(--fraco); }
.atualizado { font-size: 13px; color: var(--fraco); }

/* ---------- telas ---------- */
.tela { display: none; }
.tela.ativa { display: block; animation: entra 0.5s var(--curva) both; }
@keyframes entra { from { opacity: 0; transform: translateY(10px); } }
.grade { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 14px; }
.c4 { grid-column: span 4; } .c5 { grid-column: span 5; } .c6 { grid-column: span 6; } .c7 { grid-column: span 7; } .c8 { grid-column: span 8; } .c12 { grid-column: span 12; }
.cartao { background: var(--cartao); border: 1px solid var(--borda); border-radius: var(--raio); box-shadow: var(--sombra); padding: 18px 20px; min-width: 0; display: flex; flex-direction: column; }
.cartao > header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; min-height: 30px; }
.cartao h2 { font-size: 15.5px; font-weight: 650; letter-spacing: -0.01em; }
.cartao.estreito { max-width: 920px; }
.elo { white-space: nowrap; display: inline-flex; align-items: center; gap: 4px; border: 0; background: transparent; padding: 6px 4px; font-size: 13px; font-weight: 600; color: var(--info); border-radius: 8px; }
.elo svg.i { width: 15px; height: 15px; transition: transform 0.35s var(--curva); }
.elo:hover svg.i { transform: translateX(3px); }
.ajuda { position: relative; display: inline-grid; place-items: center; width: 30px; height: 30px; border: 0; background: transparent; border-radius: 50%; color: var(--fraco); flex: none; }
.ajuda:hover, .ajuda[aria-expanded="true"] { background: var(--superficie); color: var(--texto); }
.ajuda svg.i { width: 17px; height: 17px; }
.nota { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.4s var(--curva), margin 0.4s var(--curva); font-size: 13px; color: var(--suave); }
.nota > div { overflow: hidden; }
.nota.aberta { grid-template-rows: 1fr; margin-bottom: 10px; }
.nota p { background: var(--info-fundo-leve); border-radius: 12px; padding: 10px 12px; }

/* cartão de noite (o mesmo do app) */
.noite { position: relative; overflow: hidden; border-color: rgb(255 255 255 / 0.08); background: linear-gradient(140deg, #002941 0%, #0b1a24 62%, #0b0b0b 100%); color: #f3f6f8; box-shadow: var(--sombra-alta); padding: 22px; }
.noite::before { content: ""; position: absolute; top: -40%; right: -20%; width: 70%; aspect-ratio: 1; border-radius: 50%; background: radial-gradient(closest-side, rgb(185 226 245 / 0.22), transparent); pointer-events: none; animation: deriva 22s ease-in-out infinite alternate; }
@keyframes deriva { to { transform: translate3d(-8%, 10%, 0) scale(1.12); } }
.noite > * { position: relative; }
.noite .rotulo { color: rgb(243 246 248 / 0.7); }
.noite h2 { font-family: var(--fonte-titulo); font-weight: 400; font-size: clamp(22px, 2.2vw, 29px); letter-spacing: -0.03em; line-height: 1.12; margin: 8px 0 16px; }
.noite h2 span { color: rgb(243 246 248 / 0.6); }
.chips { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
.chip { display: flex; width: 100%; min-height: 46px; align-items: center; gap: 10px; border: 1px solid rgb(255 255 255 / 0.16); border-radius: 999px; background: rgb(255 255 255 / 0.07); padding: 0 8px 0 16px; color: #f3f6f8; font-size: 14px; font-weight: 500; text-align: left; transition: transform 0.3s var(--curva), background 0.3s, border-color 0.3s; }
.chip:hover { border-color: rgb(185 226 245 / 0.55); background: rgb(185 226 245 / 0.14); transform: translateY(-1px); }
.chip:active { transform: scale(0.97); }
.chip:focus-visible { outline-color: #b9e2f5; }
.chip span.t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip b { flex: none; min-width: 30px; text-align: center; border-radius: 999px; background: #b9e2f5; color: #002941; padding: 4px 9px; font-size: 12.5px; font-weight: 700; font-variant-numeric: tabular-nums; }
.chip b.amb { background: #f5d98f; color: #4d2f00; }
.chip b.rub { background: #f8d3cf; color: #8f0d13; }
.chip svg.i { width: 16px; height: 16px; opacity: 0.7; }
.em-dia { display: flex; align-items: center; gap: 10px; margin-top: auto; font-size: 14px; color: rgb(243 246 248 / 0.8); }
.em-dia svg.i { color: #b9e2f5; }

/* números */
.numero { font-family: var(--fonte-titulo); font-weight: 300; letter-spacing: -0.045em; line-height: 1; font-variant-numeric: tabular-nums; font-size: 44px; }
.numero small { font-size: 0.45em; color: var(--fraco); letter-spacing: 0; font-weight: 400; margin-left: 2px; }
.numero .moeda { font-size: 0.36em; color: var(--fraco); margin-right: 4px; vertical-align: 0.9em; font-weight: 500; letter-spacing: 0; }
.tijolo { gap: 8px; padding: 16px 18px; }
.tijolo .sub { font-size: 12.5px; color: var(--fraco); }
.faixa-numeros { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px; grid-column: span 12; }

/* quem está usando */
.usando { display: grid; grid-template-columns: minmax(0, 220px) minmax(0, 1fr); gap: 22px; flex: 1; }
.usando .numero { font-size: 76px; }
.usando .sub { font-size: 13.5px; color: var(--suave); margin-top: 6px; }
.lado-graf { display: flex; flex-direction: column; min-width: 0; }
.graf-caixa { display: flex; flex-direction: column; flex: 1; justify-content: flex-end; min-height: 150px; }
.trio { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; }
.trio div { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 7px 0; border-top: 1px solid var(--borda-suave); font-size: 13.5px; color: var(--suave); }
.trio b { font-family: var(--fonte-titulo); font-size: 20px; font-weight: 500; letter-spacing: -0.02em; color: var(--texto); font-variant-numeric: tabular-nums; }
.barras { display: flex; align-items: flex-end; gap: 6px; height: 150px; margin-top: auto; }
.barras > div { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%; }
.barras i { display: block; width: 100%; max-width: 30px; height: calc(var(--v) * 1%); min-height: 3px; border-radius: 7px 7px 3px 3px; background: var(--grafico); transform-origin: bottom; animation: cresce 0.9s var(--curva) both; animation-delay: calc(var(--i) * 35ms); }
.barras .hoje i { background: var(--grafico-suave); outline: 1.5px solid var(--grafico); outline-offset: -1.5px; }
.barras b { font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--suave); }
.barras span { font-size: 10.5px; color: var(--fraco); font-variant-numeric: tabular-nums; }
@keyframes cresce { from { transform: scaleY(0); } }
.legenda { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12.5px; color: var(--fraco); margin-bottom: 10px; }
.sem-dado { font-size: 13px; color: var(--fraco); }

/* medidores em linha (visão geral) */
.linhas { display: flex; flex-direction: column; flex: 1; justify-content: flex-start; }
.linha-uso { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr) 62px; gap: 6px 14px; align-items: center; padding: 10px 0; border-top: 1px solid var(--borda-suave); }
.linha-uso:first-child { border-top: 0; padding-top: 2px; }
.linha-uso .nome { font-size: 14px; font-weight: 550; }
.linha-uso .etq { justify-self: end; }
.linha-uso .quanto { font-size: 12.5px; color: var(--fraco); font-variant-numeric: tabular-nums; }
.trilho { height: 8px; border-radius: 999px; background: var(--trilho); overflow: hidden; }
.trilho i { display: block; height: 100%; width: calc(var(--p) * 1%); min-width: 4px; border-radius: 999px; background: var(--grafico); transform-origin: left; animation: estica 1s var(--curva) both; }
@keyframes estica { from { transform: scaleX(0); } }
.atencao .trilho i { background: var(--aviso-barra); }
.perigo .trilho i { background: var(--negativo); }
.etq { display: inline-flex; align-items: center; gap: 6px; min-height: 24px; padding: 2px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; background: var(--superficie); color: var(--suave); font-variant-numeric: tabular-nums; }
.etq svg.i { width: 13px; height: 13px; }
.etq.ponto::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.etq.azul { background: var(--info-fundo); color: var(--info); }
.etq.ambar { background: var(--aviso-fundo); color: var(--aviso); }
.etq.rubro { background: var(--perigo-fundo); color: var(--perigo); }
.etq:empty { display: none; }

/* listas curtas */
.lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; flex: 1; }
.lista li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--borda-suave); min-width: 0; }
.lista li:first-child { border-top: 0; padding-top: 2px; }
.lista li.nada { color: var(--fraco); font-size: 13.5px; }
.lista .txt { flex: 1; min-width: 0; }
.lista .l1 { display: block; font-size: 14px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lista .l2 { display: block; font-size: 12.5px; color: var(--fraco); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lista .quando { font-size: 12.5px; color: var(--fraco); white-space: nowrap; font-variant-numeric: tabular-nums; }
.bola { flex: none; width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--info-fundo-leve); color: var(--info); font-size: 12.5px; font-weight: 650; }
.bola.rubra { background: var(--perigo-fundo); color: var(--perigo); }
.bola.neutra { background: var(--superficie); color: var(--suave); }
.bola svg.i { width: 17px; height: 17px; }
button.item { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; cursor: pointer; border-radius: 12px; min-width: 0; }
button.item:focus-visible { outline: 2px solid var(--foco); outline-offset: 2px; }

/* barra de ferramentas */
.ferramentas { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 14px; }
.seg { position: relative; isolation: isolate; display: inline-flex; padding: 4px; border-radius: 999px; background: var(--cartao); border: 1px solid var(--borda); max-width: 100%; }
.seg::before { content: ""; position: absolute; z-index: -1; top: 4px; bottom: 4px; left: 0; width: var(--w, 0); border-radius: 999px; background: var(--primaria); transform: translateX(var(--x, 0)); transition: transform 0.45s var(--curva), width 0.45s var(--curva); }
.seg button { display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; min-height: 36px; padding: 0 13px; border-radius: 999px; font-size: 13.5px; font-weight: 500; color: var(--suave); white-space: nowrap; transition: color 0.3s; }
.seg button b { font-weight: 600; font-size: 12px; color: var(--fraco); font-variant-numeric: tabular-nums; transition: color 0.3s; }
.seg button[aria-pressed="true"] { color: var(--sobre-primaria); font-weight: 600; }
.seg button[aria-pressed="true"] b { color: color-mix(in srgb, var(--sobre-primaria) 70%, transparent); }
.busca { display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 999px; background: var(--cartao); border: 1px solid var(--borda); flex: 1 1 260px; max-width: 380px; color: var(--fraco); }
.busca:focus-within { outline: 2px solid var(--foco); outline-offset: 1px; }
.busca input { all: unset; flex: 1; min-width: 0; font-size: 15px; color: var(--texto); }
.busca input::placeholder { color: var(--fraco); }

/* ---------- feedbacks ---------- */
.fb { display: grid; grid-template-columns: minmax(0, 420px) minmax(0, 1fr); column-gap: 14px; align-items: start; }
.fb-linha { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; border: 1px solid var(--borda); background: var(--cartao); border-radius: 18px; padding: 12px 14px; margin-bottom: 8px; min-width: 0; transition: transform 0.3s var(--curva), border-color 0.3s, box-shadow 0.3s; }
.fb-linha:hover { transform: translateX(3px); }
.fb-item.aberto .fb-linha { border-color: var(--primaria); box-shadow: var(--sombra); }
.fb-linha .txt { flex: 1; min-width: 0; }
.fb-linha .l1 { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--fraco); }
.fb-linha .l2 { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 3px; color: var(--suave); }
.fb-item.novo .fb-linha .l2 { font-weight: 600; color: var(--texto); }
.novo-ponto { flex: none; width: 9px; height: 9px; border-radius: 50%; background: transparent; }
.fb-item.novo .novo-ponto { background: var(--negativo); box-shadow: 0 0 0 4px color-mix(in srgb, var(--negativo) 18%, transparent); }
.fb-leitura { position: sticky; top: 16px; min-width: 0; }
.fb-corpo { background: var(--cartao); border: 1px solid var(--borda); border-radius: var(--raio); box-shadow: var(--sombra); padding: 22px 24px; animation: entra 0.45s var(--curva) both; }
.fb-corpo .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: var(--fraco); margin-bottom: 14px; }
.fb-corpo .msg { font-size: 16px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; max-width: 70ch; }
.anexos { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
.anexo { margin: 0; width: 260px; max-width: 100%; }
.anexo img, .anexo video { display: block; width: 100%; max-height: 220px; object-fit: contain; border-radius: 14px; border: 1px solid var(--borda); background: var(--fundo); }
.anexo figcaption { font-size: 12px; color: var(--fraco); margin-top: 5px; overflow-wrap: anywhere; }
.fb-acoes { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--borda-suave); }
.fb-acoes .botao span { overflow: hidden; text-overflow: ellipsis; }
.fb-acoes a.botao { max-width: 100%; min-width: 0; }
.sem-contato { font-size: 13px; color: var(--fraco); }
.vazio { padding: 40px 16px; text-align: center; color: var(--fraco); background: var(--cartao); border: 1px dashed var(--borda); border-radius: var(--raio); }
.saindo { animation: sai 0.4s var(--curva) both; }
@keyframes sai { to { opacity: 0; transform: translateX(-14px) scale(0.98); } }

/* segurar para confirmar */
.segura { position: relative; overflow: hidden; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
.segura::before { content: ""; position: absolute; inset: 0; background: currentColor; opacity: 0.2; transform: scaleX(0); transform-origin: left; transition: transform 0.3s var(--curva); }
.segura.apertado::before { transform: scaleX(1); transition: transform var(--tempo, 900ms) linear; }

/* ---------- pessoas e vendas ---------- */
.tabela { width: 100%; border-collapse: collapse; font-size: 14px; }
.tabela th { text-align: left; font-size: 12px; font-weight: 600; color: var(--fraco); padding: 0 8px 10px; white-space: nowrap; }
.tabela td { padding: 9px 8px; border-top: 1px solid var(--borda-suave); vertical-align: middle; }
.tabela tbody tr { transition: background 0.2s; }
.tabela tbody tr:hover { background: color-mix(in srgb, var(--info-fundo-leve) 55%, transparent); }
.tabela .quem { display: flex; align-items: center; gap: 11px; min-width: 0; }
.tabela .email { font-weight: 600; overflow-wrap: anywhere; }
.tabela .quem .prov { font-size: 12.5px; color: var(--fraco); }
.tabela td.data { white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--suave); }
.tabela td.forte { color: var(--texto); font-weight: 600; }
.freq { min-width: 190px; max-width: 230px; }
.freq .f1 { font-size: 13px; color: var(--suave); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; margin-bottom: 5px; }
.freq .f1 b { font-weight: 600; color: var(--texto); font-variant-numeric: tabular-nums; white-space: nowrap; }
.freq .trilho { height: 6px; }
.parada .freq .f1 { color: var(--fraco); }
.parada .freq .trilho i { display: none; }
.tabela td.acoes { text-align: right; white-space: nowrap; }
.tabela td.acoes .botao { margin-left: 6px; }
.obs { display: block; font-size: 12px; color: var(--fraco); margin-top: 3px; }
.rodape-tabela { font-size: 13px; color: var(--fraco); padding-top: 12px; }

/* ---------- uso ---------- */
.aviso { display: flex; align-items: flex-start; gap: 12px; border-radius: 18px; padding: 14px 16px; margin-bottom: 14px; background: var(--aviso-fundo); color: var(--aviso); }
.aviso.perigo { background: var(--perigo-fundo); color: var(--perigo); }
.aviso.calmo { background: var(--info-fundo-leve); color: var(--suave); }
.aviso svg.i { margin-top: 2px; }
.aviso > div { min-width: 0; }
.aviso p { font-size: 14px; }
.aviso p + p { margin-top: 2px; opacity: 0.88; }
.aviso p.outro { margin-top: 10px; }
.grupo-titulo { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; margin: 22px 0 10px; }
.grupo-titulo.primeiro { margin-top: 0; }
.grupo-titulo h2 { font-family: var(--fonte-titulo); font-size: 20px; font-weight: 500; letter-spacing: -0.02em; }
.grupo-titulo span { font-size: 13px; color: var(--fraco); }
.medidores { align-items: stretch; }
.medidor { padding: 16px 18px; }
.medidor > header { margin-bottom: 6px; align-items: flex-start; }
.medidor h3 { font-size: 14px; font-weight: 600; flex: 1; padding-top: 5px; }
.medidor .numero { font-size: 40px; }
.medidor .de { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 13px; color: var(--fraco); margin: 8px 0 10px; font-variant-numeric: tabular-nums; }
.medidor .periodo { font-size: 12.5px; color: var(--fraco); margin-top: 8px; }
.medidor-corpo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; margin-top: auto; align-items: end; }
.medidor.deitado .medidor-corpo { grid-template-columns: minmax(0, 220px) minmax(0, 1fr); }
.medidor .graf { min-width: 0; }
.medidor .graf .periodo { margin: 0 0 6px; }
.medidor .barras { height: 112px; gap: 4px; margin-top: 0; }
.medidor .barras i { max-width: 34px; border-radius: 5px 5px 2px 2px; }
.medidor .barras b { font-size: 10px; font-weight: 600; letter-spacing: -0.02em; }
.rodape-uso { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 14px; }
.rodape-uso .cartao { padding: 14px 18px; gap: 4px; }
.rodape-uso b { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.rodape-uso span { font-size: 13px; color: var(--suave); }
.rodape-linhas { display: flex; flex-direction: column; gap: 2px; }
.rodape-linhas span { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.rodape-linhas span:first-child { font-size: 14px; font-weight: 600; color: var(--texto); }

/* ---------- licenças ---------- */
.campo { display: flex; flex-direction: column; gap: 5px; font-size: 13px; font-weight: 600; color: var(--suave); margin-bottom: 12px; }
.campo input { height: 46px; padding: 0 14px; border-radius: var(--raio-ui); border: 1px solid var(--borda); background: var(--fundo); font-size: 16px; font-weight: 400; color: var(--texto); min-width: 0; width: 100%; }
.campo input:disabled { opacity: 0.45; }
.dupla { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
.dupla .campo { flex: 1 1 150px; }
.chave { display: inline-flex; align-items: center; gap: 10px; min-height: 46px; margin-bottom: 12px; cursor: pointer; font-size: 14px; font-weight: 500; }
.chave input { position: absolute; opacity: 0; }
.chave i { position: relative; flex: none; width: 50px; height: 30px; border-radius: 999px; background: var(--borda); transition: background 0.3s; }
.chave i::after { content: ""; position: absolute; top: 3px; left: 3px; width: 24px; height: 24px; border-radius: 999px; background: #fff; box-shadow: 0 2px 6px rgb(0 0 0 / 0.3); transition: left 0.4s var(--curva), width 0.4s var(--curva); }
.chave:active i::after { width: 32px; }
.chave input:checked + i { background: var(--grafico); }
html[data-tema="escuro"] .chave input:checked + i::after { background: #0b0b0b; }
.chave input:checked + i::after { left: 23px; }
.chave:active input:checked + i::after { left: 15px; }
.chave input:focus-visible + i { outline: 2px solid var(--foco); outline-offset: 3px; }
.form-coluna { display: flex; flex-direction: column; flex: 1; }
.apoio { font-size: 13.5px; color: var(--suave); }
.passo { display: flex; align-items: center; gap: 12px; margin: 6px 0 14px; }
.passo .botao.redondo { width: 46px; min-height: 46px; }
.passo .valor { flex: 1; display: flex; align-items: baseline; justify-content: center; gap: 8px; }
.passo input { all: unset; width: 3.2ch; text-align: right; font-family: var(--fonte-titulo); font-weight: 300; font-size: 64px; letter-spacing: -0.045em; line-height: 1; font-variant-numeric: tabular-nums; -moz-appearance: textfield; }
.passo input::-webkit-outer-spin-button, .passo input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
.passo .valor span { font-size: 18px; color: var(--fraco); }
.form-duplo { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 18px; flex: 1; align-content: space-between; }
.form-duplo .fim { align-self: end; margin-bottom: 12px; }
.fim { margin-top: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.fim.folga { padding-top: 14px; }
.recado { font-size: 13px; color: var(--suave); min-height: 1.4em; }
.cortesias li .botao { flex: none; }

/* ---------- registro ---------- */
.dia-registro { font-size: 12px; font-weight: 600; letter-spacing: 0.09em; text-transform: uppercase; color: var(--fraco); margin: 18px 0 6px; }
.dia-registro:first-child { margin-top: 0; }
.registro { list-style: none; margin: 0; padding: 0; }
.registro li { display: grid; grid-template-columns: 54px 36px minmax(0, 1fr); align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid var(--borda-suave); font-size: 14px; }
.registro li:first-child { border-top: 0; }
.registro time { color: var(--fraco); font-variant-numeric: tabular-nums; font-size: 13px; }
.registro span.o { overflow-wrap: anywhere; }

/* ---------- entrar ---------- */
.cena { display: none; position: relative; isolation: isolate; overflow: hidden; min-height: 100svh; padding: 40px 20px; place-items: center; background: linear-gradient(140deg, #002941 0%, #0b1a24 55%, #0b0b0b 100%); color: #f3f6f8; }
.cena::before { content: ""; position: absolute; z-index: -1; top: -30%; right: -10%; width: min(70rem, 110%); aspect-ratio: 1; border-radius: 50%; background: radial-gradient(closest-side, rgb(185 226 245 / 0.2), transparent); animation: deriva 24s ease-in-out infinite alternate; }
.cena::after { content: ""; position: absolute; inset: 0; z-index: -1; pointer-events: none; opacity: 0.07; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E"); }
.porta { display: none; width: min(440px, 100%); background: var(--cartao); color: var(--texto); border-radius: 26px; padding: 28px; box-shadow: 0 40px 80px -30px rgb(0 0 0 / 0.7); animation: entra 0.7s var(--curva) both; }
.porta .marca { margin-bottom: 18px; }
.porta .marca-etq { display: inline-block; }
.porta h1 { font-family: var(--fonte-titulo); font-weight: 400; font-size: 30px; letter-spacing: -0.035em; line-height: 1.1; margin-bottom: 6px; }
.porta .abre { font-size: 14px; color: var(--suave); margin-bottom: 18px; }
.porta .botao { width: 100%; min-height: 50px; font-size: 15.5px; }
.porta .dica { font-size: 13px; color: var(--fraco); margin: -4px 0 14px; }
.erro { color: var(--perigo); font-size: 14px; min-height: 1.5em; margin-top: 10px; }
.qr-caixa { display: flex; gap: 16px; align-items: center; margin: 0 0 14px; padding: 14px; border-radius: 18px; background: var(--fundo); border: 1px solid var(--borda); }
.qr { flex: none; width: 132px; height: 132px; background: #fff; border-radius: 12px; padding: 8px; }
.qr svg { display: block; width: 100%; height: 100%; }
.qr-caixa p { font-size: 13.5px; color: var(--suave); min-width: 0; }
.qr-caixa code, .codigos code { font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; }
.qr-caixa code { display: block; margin-top: 6px; font-size: 13px; color: var(--texto); overflow-wrap: anywhere; }
.codigos { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 0 16px; padding: 0; list-style: none; }
.codigos li { text-align: center; padding: 11px 6px; border-radius: 12px; background: var(--fundo); border: 1px solid var(--borda); font-size: 15px; letter-spacing: 0.06em; animation: entra 0.5s var(--curva) both; animation-delay: calc(var(--i, 0) * 45ms + 200ms); }
body:not([data-estado="painel"]) .casca, body:not([data-estado="painel"]) .doca { display: none; }
body:not([data-estado="painel"]) .cena { display: grid; }
body[data-estado="entrar"] .porta[data-passo="entrar"], body[data-estado="reserva"] .porta[data-passo="reserva"] { display: block; }

/* ---------- aviso rápido ---------- */
.torrada { position: fixed; left: 50%; bottom: 28px; z-index: 40; translate: -50% 0; display: flex; align-items: center; gap: 10px; max-width: min(560px, calc(100vw - 32px)); padding: 12px 18px; border-radius: 999px; background: #0b0b0b; color: #f3f6f8; border: 1px solid rgb(255 255 255 / 0.14); font-size: 14px; box-shadow: 0 20px 40px -16px rgb(0 0 0 / 0.6); opacity: 0; transform: translateY(16px); pointer-events: none; transition: opacity 0.35s, transform 0.45s var(--curva); }
.torrada.visivel { opacity: 1; transform: none; }
.torrada span { display: inline-flex; }
.torrada .certo { color: #b9e2f5; }
.torrada .errado { color: #ff6b6b; display: none; }
.torrada.falha .certo { display: none; }
.torrada.falha .errado { display: inline-flex; }

/* ---------- barra de baixo do celular ---------- */
.doca { display: none; }

@media (max-width: 1180px) {
  .faixa-numeros .numero { font-size: 38px; }
  .c5, .c7 { grid-column: span 12; }
  .c4 { grid-column: span 6; }
  .c6, .c8 { grid-column: span 12; }
  .medidores .c4.terco { grid-column: span 4; }
  .medidores .c4.so { grid-column: span 12; }
  .marca-etq { display: none; }
}
@media (max-width: 1240px) {
  .tabela-pessoas thead { display: none; }
  .tabela-pessoas { display: block; }
  .tabela-pessoas tbody { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 28px; }
  .tabela.tabela-pessoas tbody tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px 10px; align-content: start; padding: 14px 0; border-top: 1px solid var(--borda-suave); }
  .tabela-pessoas tbody tr:hover { background: transparent; }
  .tabela-pessoas td { display: block; padding: 0; border: 0; min-width: 0; }
  .tabela-pessoas td[data-r]::before { content: attr(data-r); display: block; font-size: 11px; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase; color: var(--fraco); margin-bottom: 2px; }
  .tabela.tabela-pessoas td.sem-rotulo::before { display: none; }
  .tabela-pessoas td.larga, .tabela-pessoas td.acoes { grid-column: 1 / -1; }
  .tabela-pessoas td.sem { display: none; }
  .tabela-pessoas td.acoes { text-align: left; display: flex; gap: 8px; flex-wrap: wrap; }
  .tabela-pessoas td.acoes .botao { margin: 0; }
  .tabela-pessoas .freq { min-width: 0; max-width: none; }
  .tabela-pessoas td.o1 { order: 1; } .tabela-pessoas td.o2 { order: 2; } .tabela-pessoas td.o3 { order: 3; } .tabela-pessoas td.o4 { order: 4; }
  .tabela-pessoas td.situacao { grid-column: span 2; }
  .tabela-pessoas td.codigo { justify-self: end; }
}
@media (max-width: 860px) {
  .casca { padding: 12px 14px calc(110px + env(safe-area-inset-bottom)); }
  .topo { margin-bottom: 14px; }
  .topo .menu { display: none; }
  .topo .botao.leve span { display: none; }
  .topo .botao.leve { width: 44px; min-height: 44px; padding: 0; }
  .marca-etq { display: inline-block; }
  .grade { gap: 12px; }
  .c4, .c5, .c6, .c7, .c8 { grid-column: span 12; }
  .faixa-numeros { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .faixa-numeros .tijolo:last-child { grid-column: span 2; }
  .cartao { padding: 16px; }
  .numero { font-size: 38px; }
  .usando { grid-template-columns: 1fr; gap: 14px; }
  .usando .numero { font-size: 64px; }
  .trio { flex-direction: row; gap: 10px; }
  .trio div { flex: 1; flex-direction: column-reverse; align-items: flex-start; gap: 0; border-top: 0; padding: 10px 12px; border-radius: 14px; background: var(--fundo); font-size: 12.5px; }
  .barras { height: 130px; gap: 3px; }
  .graf-caixa { min-height: 130px; }
  .barras b { font-size: 10px; }
  .barras span { font-size: 9.5px; }
  .linha-uso { grid-template-columns: minmax(0, 1fr) auto; }
  .linha-uso .trilho { grid-column: 1 / -1; grid-row: 2; }
  .botao, .elo { min-height: 44px; }
  .botao.pequeno { min-height: 44px; padding: 0 14px; }
  .ajuda { width: 44px; height: 44px; margin: -7px; }
  .seg { overflow-x: auto; scrollbar-width: none; flex: 1 1 0; min-width: 0; }
  .seg::-webkit-scrollbar { display: none; }
  .seg button { min-height: 44px; }
  button.item { min-height: 44px; }
  .busca { max-width: none; flex-basis: 100%; }
  .busca input { font-size: 16px; }
  .ferramentas .botao { flex: 1 1 100%; }
  .ferramentas .espaco { display: none; }
  /* feedbacks: a leitura abre no lugar */
  .fb { grid-template-columns: minmax(0, 1fr); }
  .fb-leitura { display: none; }
  .fb-corpo { margin: -2px 0 12px; padding: 16px; }
  .fb-linha:hover { transform: none; }
  .fb-acoes .botao { flex: 1 1 auto; }
  .fb-acoes .espaco { display: none; }
  .anexo { width: calc(50% - 6px); }
  /* as tabelas viram cartões */
  .tabela thead { display: none; }
  .tabela, .tabela tbody { display: block; }
  .tabela tbody tr { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; padding: 14px 0; border-top: 1px solid var(--borda-suave); }
  .tabela tbody tr:first-child { border-top: 0; padding-top: 0; }
  .tabela-pessoas tbody { display: grid; grid-template-columns: minmax(0, 1fr); }
  .tabela tbody tr:hover { background: transparent; }
  .tabela td { display: block; padding: 0; border: 0; min-width: 0; }
  .tabela td.sem { display: none; }
  .tabela td[data-r]::before { content: attr(data-r); display: block; font-size: 11px; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase; color: var(--fraco); margin-bottom: 2px; }
  .tabela td.larga, .tabela td.acoes { grid-column: 1 / -1; }
  .tabela td.acoes { text-align: left; display: flex; gap: 8px; flex-wrap: wrap; }
  .tabela td.acoes .botao { margin: 0; flex: 1 1 auto; }
  .tabela td.primeiro { order: -1; }
  .freq { min-width: 0; }
  .rodape-uso { grid-template-columns: 1fr; gap: 12px; }
  .medidores .c4.terco { grid-column: span 12; }
  .medidor.deitado .medidor-corpo { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .medidor .barras { gap: 2px; }
  .medidor .barras b { font-size: 9px; }
  .form-duplo { grid-template-columns: minmax(0, 1fr); }
  .registro li { grid-template-columns: 44px 36px minmax(0, 1fr); gap: 10px; }
  .porta { padding: 22px; }
  .qr-caixa { flex-direction: column; align-items: flex-start; }
  .torrada { bottom: calc(96px + env(safe-area-inset-bottom)); border-radius: 18px; }
  body:not([data-estado="painel"]) .torrada { bottom: 24px; }
  /* barra flutuante de baixo, como no app */
  .doca { position: fixed; z-index: 30; left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); display: flex; justify-content: space-between; gap: 2px; padding: 6px; border-radius: 999px; background: rgb(11 11 11 / 0.94); border: 1px solid rgb(255 255 255 / 0.1); box-shadow: 0 18px 40px -14px rgb(0 0 0 / 0.6); isolation: isolate; }
  .doca::before { content: ""; position: absolute; z-index: -1; top: 6px; bottom: 6px; left: 0; width: var(--w, 0); border-radius: 999px; background: #b9e2f5; transform: translateX(var(--x, 0)); transition: transform 0.45s var(--curva), width 0.45s var(--curva); }
  .doca button { position: relative; flex: 1 1 0; min-width: 40px; height: 48px; display: inline-flex; align-items: center; justify-content: center; gap: 7px; border: 0; background: transparent; border-radius: 999px; color: rgb(243 246 248 / 0.72); font-size: 13px; font-weight: 600; padding: 0; transition: color 0.3s; }
  .doca button span.n { display: none; white-space: nowrap; }
  .doca button[aria-selected="true"] { flex: 0 0 auto; color: #0b0b0b; padding: 0 14px; }
  .doca button[aria-selected="true"] span.n { display: inline; }
  .doca .conta { position: absolute; top: 4px; right: 4px; min-width: 17px; height: 17px; padding: 0 4px; font-size: 10.5px; background: #e41c24; color: #fff; }
  .doca button[aria-selected="true"] .conta { top: 2px; right: 2px; }
}
@media (max-width: 380px) {
  .doca button[aria-selected="true"] { padding: 0 11px; font-size: 12.5px; gap: 5px; }
  .anexo { width: 100%; }
}
@media (min-width: 861px) and (max-width: 1240px) {
  .tabela td.acoes .botao { flex: 0 0 auto; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;

export const ADMIN_JS = String.raw`
(() => {
  'use strict';
  const IC = ${JSON.stringify(IC)};
  const $ = (s, b) => (b || document).querySelector(s);
  const $$ = (s, b) => Array.from((b || document).querySelectorAll(s));
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const estreito = matchMedia('(max-width: 860px)');
  const DIA = 86400000;
  const SEM_PRAZO = Date.UTC(2100, 0, 1);

  // Mesma escolha de tema do app (claro/escuro), guardada neste mesmo site; sem escolha, segue o aparelho.
  const escuroDoAparelho = matchMedia('(prefers-color-scheme: dark)');
  function tema() {
    let t = null;
    try { t = localStorage.getItem('psixia.tema'); } catch (e) { /* segue o aparelho */ }
    document.documentElement.dataset.tema = t === 'claro' || t === 'escuro' ? t : escuroDoAparelho.matches ? 'escuro' : 'claro';
  }
  tema();
  escuroDoAparelho.addEventListener('change', tema);

  // ---------- peças ----------
  // Todo texto que vem de fora (e-mail, relato, anotação) entra por textContent; innerHTML só
  // recebe os desenhos fixos dos ícones, daqui de cima.
  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined && texto !== null) e.textContent = texto;
    return e;
  }
  function icone(nome) {
    const t = document.createElement('template');
    t.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (IC[nome] || '') + '</svg>';
    return t.content.firstChild;
  }
  const numero = (v) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  const dinheiro = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const data = (ms) => (ms ? new Date(ms).toLocaleDateString('pt-BR') : '');
  const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const diaMes = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  const tamanho = (v) => (v >= 1073741824 ? [(v / 1073741824).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), 'GB'] : v >= 1048576 ? [(v / 1048576).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), 'MB'] : v >= 1024 ? [Math.round(v / 1024).toLocaleString('pt-BR'), 'KB'] : [numero(v), 'bytes']);
  const curto = (v) => (v >= 1000000 ? (v / 1000000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'M' : v >= 10000 ? Math.round(v / 1000) + 'k' : v >= 1000 ? (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + 'k' : numero(v));
  const pct = (uso, limite) => (Math.round((uso / limite) * 1000) / 10).toLocaleString('pt-BR') + '%';
  const iniciais = (email) => String(email).slice(0, 2).toUpperCase();
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  function diasAtras(ms) {
    const a = new Date(); a.setHours(0, 0, 0, 0);
    const b = new Date(ms); b.setHours(0, 0, 0, 0);
    return Math.round((a - b) / DIA);
  }
  function rotuloDia(ms) {
    const d = diasAtras(ms);
    if (d === 0) return 'Hoje';
    if (d === 1) return 'Ontem';
    return new Date(ms).getFullYear() === new Date().getFullYear() ? diaMes(ms) : data(ms);
  }
  const quando = (ms) => rotuloDia(ms).toLowerCase() + ', ' + hora(ms);

  // ---------- aviso rápido ----------
  let relogioTorrada;
  function avisar(texto, falha) {
    const t = $('#torrada');
    $('#torrada-texto').textContent = texto;
    t.classList.toggle('falha', Boolean(falha));
    t.classList.add('visivel');
    clearTimeout(relogioTorrada);
    relogioTorrada = setTimeout(() => t.classList.remove('visivel'), falha ? 6000 : 3200);
  }

  // ---------- conversa com o servidor ----------
  async function api(acao, corpo) {
    const r = await fetch(acao, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}), credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.mensagem || 'Falha (' + r.status + ').'); e.status = r.status; throw e; }
    return j;
  }
  function falhou(e) {
    if (e && e.status === 401) { estado('entrar'); $('#erro-entrar').textContent = 'A sessão acabou. Entre de novo.'; return; }
    avisar(e && e.message ? e.message : 'Não deu certo. Tente de novo.', true);
  }

  // ---------- qual tela aparece ----------
  function estado(nome) {
    document.body.dataset.estado = nome;
    if (nome === 'painel') levaTudo();
    if (nome === 'entrar') setTimeout(() => $('#senha').focus(), 60);
  }

  // ---------- marca que desliza (menu, barra de baixo e filtros) ----------
  function leva(caixa) {
    const b = $('[aria-selected="true"], [aria-pressed="true"]', caixa);
    if (!b || !caixa.getClientRects().length) return;
    caixa.style.setProperty('--x', b.offsetLeft + 'px');
    caixa.style.setProperty('--w', b.offsetWidth + 'px');
    if (caixa.scrollWidth > caixa.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const levaTudo = () => $$('.menu, .doca, .seg').forEach(leva);
  addEventListener('resize', levaTudo);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(levaTudo);

  // ---------- números que contam ----------
  function fixar(e, valor) {
    e.dataset.conta = String(valor);
    e.textContent = numero(valor);
  }
  function contar() {
    if (calmo) return;
    for (const e of $$('.tela.ativa [data-conta]')) {
      if (e.dataset.contou) continue;
      e.dataset.contou = '1';
      const fim = Number(e.dataset.conta);
      if (!(fim > 0)) continue;
      const t0 = performance.now();
      const passo = (t) => {
        const k = Math.min(1, (t - t0) / 1100);
        const suave = 1 - (1 - k) ** 4;
        e.textContent = numero(k < 1 ? Math.round(Number(e.dataset.conta) * suave) : Number(e.dataset.conta));
        if (k < 1) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }
  }

  // ---------- partes da administração ----------
  const PARTES = ['geral', 'feedbacks', 'pessoas', 'uso', 'licencas', 'registro'];
  function ir(nome, foco) {
    if (!PARTES.includes(nome)) nome = 'geral';
    for (const t of $$('.tela')) t.classList.toggle('ativa', t.id === 'tela-' + nome);
    for (const b of $$('.menu button, .doca button')) b.setAttribute('aria-selected', String(b.dataset.ir === nome));
    try { history.replaceState(null, '', '#' + nome); } catch (e) { /* sem histórico, segue */ }
    levaTudo();
    contar();
    scrollTo({ top: 0, behavior: calmo ? 'auto' : 'smooth' });
    if (foco) setTimeout(() => { const alvo = $(foco); if (alvo) alvo.focus(); }, 350);
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ir]');
    if (!b) return;
    ir(b.dataset.ir, b.dataset.foco);
    if (b.dataset.abrir) abrirFeedback(Number(b.dataset.abrir), true);
  });

  // ---------- explicações no botão de informação ----------
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('.ajuda');
    if (!b) return;
    const n = document.getElementById(b.getAttribute('aria-controls'));
    if (n) b.setAttribute('aria-expanded', String(n.classList.toggle('aberta')));
  });

  // ---------- filtros em pílula ----------
  for (const seg of $$('.seg')) {
    seg.addEventListener('click', (ev) => {
      const b = ev.target.closest('button');
      if (!b) return;
      for (const o of $$('button', seg)) o.setAttribute('aria-pressed', String(o === b));
      leva(seg);
      seg.dispatchEvent(new CustomEvent('escolha', { detail: b.dataset.filtro }));
    });
  }

  // ---------- segurar para confirmar (no lugar da janela "tem certeza?") ----------
  let segurando = null;
  function comecaSegurar(b) {
    if (segurando) segurando.para();
    const ms = Number(b.dataset.segura) || 900;
    b.style.setProperty('--tempo', ms + 'ms');
    b.classList.add('apertado');
    const para = () => { clearTimeout(fim); b.classList.remove('apertado'); if (segurando && segurando.b === b) segurando = null; };
    const fim = setTimeout(() => {
      para();
      b.dataset.feito = String(Date.now());
      b.dispatchEvent(new CustomEvent('confirmado', { bubbles: true }));
    }, ms);
    segurando = { b, para };
  }
  const dicaSegurar = (b) => avisar(b.dataset.aviso || 'Segure o botão por um instante para confirmar.');
  document.addEventListener('pointerdown', (ev) => {
    const b = ev.target.closest('[data-segura]');
    if (b && ev.button === 0) comecaSegurar(b);
  });
  for (const tipo of ['pointerup', 'pointercancel']) document.addEventListener(tipo, () => { if (segurando) segurando.para(); });
  document.addEventListener('pointerout', (ev) => { if (segurando && !segurando.b.contains(ev.relatedTarget)) segurando.para(); });
  document.addEventListener('keydown', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-segura]');
    if (!b || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    if (!ev.repeat) comecaSegurar(b);
  });
  document.addEventListener('keyup', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-segura]');
    if (!b || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    if (segurando) { segurando.para(); dicaSegurar(b); }
  });
  document.addEventListener('focusout', (ev) => { if (segurando && segurando.b === ev.target) segurando.para(); });
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-segura]');
    if (b && Date.now() - Number(b.dataset.feito || 0) > 1500) dicaSegurar(b);
  });
  document.addEventListener('contextmenu', (ev) => { if (ev.target.closest('[data-segura]')) ev.preventDefault(); });
  function botaoSegurar(classe, texto, aviso) {
    const b = el('button', 'botao risco segura ' + classe);
    b.type = 'button';
    b.dataset.segura = '900';
    b.title = 'Segure para confirmar';
    if (aviso) b.dataset.aviso = aviso;
    b.append(el('span', '', texto));
    return b;
  }

  // ---------- o que veio do servidor ----------
  let dados = null; // { resumo, usuarios, compras }
  let uso = null; let usoErro = '';
  let fbs = null; let fbErro = '';
  let achados = null; // pessoas que a busca no servidor devolveu (quando a lista passa de 300)
  let termoServidor = '';

  const SIT = { teste: ['Teste grátis', ''], pago: ['Pago', 'azul'], cortesia: ['Grátis (cortesia)', 'azul'], vencida: ['Vencida', 'rubro'], nunca: ['Ainda não entrou', ''] };
  const PROVEDOR = { google: 'Google', microsoft: 'Outlook' };
  function situacaoDe(u, agora) {
    if (u.ate >= agora) return u.tipo;
    return u.cadastro ? 'vencida' : 'nunca';
  }
  const ateTexto = (ms) => (ms >= SEM_PRAZO ? 'Sem prazo' : ms ? data(ms) : '');
  function frequencia(u) {
    if (!u.dias30) return ['Parada', 'sem uso em 30 dias'];
    const r = u.dias7 >= 5 ? 'Quase todo dia' : u.dias7 >= 2 ? 'Algumas vezes por semana' : u.dias30 >= 4 ? 'Uma vez por semana' : 'Raramente';
    return [r, u.dias30 + ' de 30 dias'];
  }
  function linhaLista(bola, l1, l2, fim) {
    const li = el('li');
    const txt = el('span', 'txt');
    txt.append(el('span', 'l1', l1), el('span', 'l2', l2));
    li.append(bola, txt);
    if (fim) li.append(fim);
    return li;
  }
  const nada = (texto) => el('li', 'nada', texto);
  function trilho(porCento) {
    const t = el('div', 'trilho');
    const i = el('i');
    i.style.setProperty('--p', String(Math.max(0, Math.min(100, porCento))));
    t.append(i);
    return t;
  }
  function barras(dias, formato) {
    const caixa = el('div', 'barras');
    const maior = Math.max(1, ...dias.map((d) => d.valor));
    caixa.setAttribute('role', 'img');
    caixa.setAttribute('aria-label', 'Do dia mais antigo a hoje: ' + dias.map((d) => 'dia ' + d.dia.slice(8) + ', ' + numero(d.valor)).join('; '));
    dias.forEach((d, i) => {
      const c = el('div', i === dias.length - 1 ? 'hoje' : '');
      c.title = d.dia.split('-').reverse().join('/') + ': ' + numero(d.valor);
      const barra = el('i');
      barra.style.setProperty('--v', String(Math.max(2, Math.round((d.valor / maior) * 78))));
      barra.style.setProperty('--i', String(i));
      c.append(el('b', '', formato(d.valor)), barra, el('span', '', d.dia.slice(8)));
      caixa.append(c);
    });
    return caixa;
  }

  // ---------- registro ----------
  function tipoRegistro(t) {
    if (/tentativa de entrar errada/.test(t)) return ['alerta', 'rubra'];
    if (/valor errado|estornado/.test(t)) return ['cartao', 'rubra'];
    if (t.startsWith('administração')) return ['cadeado', ''];
    if (t.startsWith('pagamento')) return ['cartao', 'neutra'];
    if (t.startsWith('licença grátis')) return ['presente', t.includes('retirada') ? 'neutra' : ''];
    if (t.startsWith('teste grátis')) return ['relogio', ''];
    if (t.startsWith('código')) return ['escudo', t.includes('ligado:') ? '' : 'neutra'];
    return ['historia', 'neutra'];
  }
  function bolaIcone(nome, cor) {
    const b = el('span', 'bola ' + cor);
    b.append(icone(nome));
    return b;
  }
  function pintarRegistro() {
    const itens = dados.resumo.registro;
    const caixa = $('#registro');
    if (!itens.length) { caixa.replaceChildren(el('p', 'apoio', 'Ainda nada no registro.')); }
    else {
      const partes = [];
      let diaAtual = null; let lista = null;
      for (const x of itens) {
        const dia = rotuloDia(x.quando);
        if (dia !== diaAtual) { diaAtual = dia; lista = el('ul', 'registro'); partes.push(el('h3', 'dia-registro', dia), lista); }
        const [icn, cor] = tipoRegistro(x.oQue);
        const li = el('li');
        const t = el('time', '', hora(x.quando));
        t.dateTime = new Date(x.quando).toISOString();
        li.append(t, bolaIcone(icn, cor), el('span', 'o', x.oQue));
        lista.append(li);
      }
      caixa.replaceChildren(...partes);
    }
    const ultimas = itens.slice(0, 4).map((x) => { const [icn, cor] = tipoRegistro(x.oQue); return linhaLista(bolaIcone(icn, cor), x.oQue, rotuloDia(x.quando) + ', ' + hora(x.quando)); });
    $('#geral-ultimas').replaceChildren(...(ultimas.length ? ultimas : [nada('Ainda nada no registro.')]));
  }

  // ---------- visão geral: os números ----------
  function pintarResumo() {
    const r = dados.resumo;
    const agora = Date.now();
    fixar($('#n-pessoas'), r.usuarios);
    fixar($('#n-hoje'), r.ativosHoje);
    fixar($('#n-7'), r.ativos7);
    fixar($('#n-30'), r.ativos30);
    fixar($('#n-teste'), r.emTeste);
    fixar($('#n-pagantes'), r.pagantes);
    fixar($('#n-gratis'), r.cortesias);
    fixar($('#n-vendas'), r.vendas);
    fixar($('#n-recebido'), Math.floor(r.recebido));
    $('#n-recebido-centavos').textContent = ',' + String(Math.round((r.recebido % 1) * 100)).padStart(2, '0');
    for (const e of $$('[data-dias-teste]')) e.textContent = r.diasTeste;
    const novas = dados.usuarios.filter((u) => u.cadastro && agora - u.cadastro <= 7 * DIA).sort((a, b) => b.cadastro - a.cadastro);
    $('#novas-n').textContent = String(novas.length);
    $('#geral-novas').replaceChildren(...(novas.length ? novas.slice(0, 5).map((u) => {
      const sit = situacaoDe(u, agora);
      const prazo = sit === 'vencida' ? 'vencida' : (sit === 'teste' ? 'teste até ' : sit === 'pago' ? 'paga até ' : 'grátis até ') + ateTexto(u.ate).toLowerCase();
      return linhaLista(el('span', 'bola', iniciais(u.email)), u.email, [PROVEDOR[u.provedor], prazo].filter(Boolean).join(' · '), el('span', 'quando', diaMes(u.cadastro)));
    }) : [nada('Ninguém novo nos últimos 7 dias.')]));
  }

  // ---------- pessoas ----------
  let filtroPessoas = 'todas';
  function linhaPessoa(u, agora) {
    const sit = situacaoDe(u, agora);
    const tr = el('tr', u.dias30 ? '' : 'parada');
    tr.dataset.email = u.email;
    tr.dataset.sit = sit;
    const cel = (classe, rotulo, texto) => { const td = el('td', classe, texto); td.dataset.r = rotulo; return td; };
    const tdQuem = el('td', 'larga');
    const quem = el('div', 'quem');
    const nomes = el('div');
    nomes.append(el('div', 'email', u.email));
    if (PROVEDOR[u.provedor]) nomes.append(el('div', 'prov', PROVEDOR[u.provedor]));
    quem.append(el('span', 'bola' + (u.dias30 ? '' : ' neutra'), iniciais(u.email)), nomes);
    tdQuem.append(quem);
    const [ritmo, quanto] = frequencia(u);
    const tdFreq = cel('larga o2 sem-rotulo', 'Uso em 30 dias');
    const freq = el('div', 'freq');
    const f1 = el('div', 'f1');
    f1.append(el('span', '', ritmo), el('b', '', quanto));
    freq.append(f1, trilho(Math.round((u.dias30 / 30) * 100)));
    tdFreq.append(freq);
    const tdSit = cel('situacao o3 sem-rotulo', 'Situação');
    tdSit.append(el('span', 'etq ponto ' + SIT[sit][1], SIT[sit][0]));
    if (u.nota) tdSit.append(el('span', 'obs', u.nota));
    const tdCod = cel('codigo o3 sem-rotulo' + (u.doisFatores ? '' : ' sem'), 'Código');
    if (u.doisFatores) { const e = el('span', 'etq azul'); e.append(icone('escudo'), ' Ligado'); tdCod.append(e); }
    const tdAcoes = el('td', 'acoes o4');
    if (u.cortesiaAte) { const b = botaoSegurar('pequeno', 'Tirar grátis'); b.dataset.acao = 'tirar-gratis'; tdAcoes.append(b); }
    if (u.doisFatores) { const b = botaoSegurar('pequeno', 'Desligar código', 'Segure para desligar. Faça só se a própria pessoa pediu (perdeu o celular).'); b.dataset.acao = 'desligar-codigo'; tdAcoes.append(b); }
    if (!tdAcoes.childElementCount) tdAcoes.classList.add('sem');
    const d = u.ultimoAcesso ? diasAtras(u.ultimoAcesso) : null;
    tr.append(tdQuem, cel('data o1', 'Cadastro', u.cadastro ? data(u.cadastro) : 'Nunca entrou'), cel('data o1', 'Último acesso', d === null ? 'Nunca' : d === 0 ? 'Hoje' : d === 1 ? 'Ontem' : data(u.ultimoAcesso)), tdFreq, tdSit, cel('data o1', 'Até', ateTexto(u.ate) || 'Sem licença'), tdCod, tdAcoes);
    return tr;
  }
  function pintarPessoas() {
    const agora = Date.now();
    const lista = achados || dados.usuarios;
    $('#pessoas').replaceChildren(...lista.map((u) => linhaPessoa(u, agora)));
    filtrarPessoas();
  }
  function filtrarPessoas() {
    const busca = $('#busca').value.trim().toLowerCase();
    const linhas = $$('#pessoas tr');
    const porSit = { todas: 0 };
    let n = 0;
    for (const tr of linhas) {
      const bate = !busca || tr.dataset.email.includes(busca);
      if (bate) { porSit.todas++; porSit[tr.dataset.sit] = (porSit[tr.dataset.sit] || 0) + 1; }
      const aparece = bate && (filtroPessoas === 'todas' || tr.dataset.sit === filtroPessoas);
      tr.hidden = !aparece;
      if (aparece) n++;
    }
    for (const b of $$('#pessoas-filtro button')) $('b', b).textContent = String(porSit[b.dataset.filtro] || 0);
    leva($('#pessoas-filtro'));
    const total = dados.resumo.usuarios;
    const cortada = !achados && dados.usuarios.length < total;
    $('#pessoas-rodape').textContent = !linhas.length && !busca ? 'Ainda ninguém cadastrado.'
      : !n ? 'Ninguém com esse e-mail nesse filtro.'
      : busca || filtroPessoas !== 'todas' ? 'Mostrando ' + n + ' de ' + plural(achados ? linhas.length : total, 'pessoa', 'pessoas') + '.'
      : cortada ? 'As ' + linhas.length + ' que usaram por último, de ' + total + ' pessoas. Busque pelo e-mail para achar as outras.'
      : plural(n, 'pessoa', 'pessoas') + ', da que usou por último para a que usou há mais tempo.';
  }
  let relogioBusca;
  async function buscarNoServidor() {
    const termo = $('#busca').value.trim().toLowerCase();
    if (!termo) { termoServidor = ''; if (achados) { achados = null; pintarPessoas(); } return; }
    if (dados.usuarios.length >= dados.resumo.usuarios) return; // a lista inteira já está aqui
    termoServidor = termo;
    try {
      const d = await api('dados', { busca: termo });
      if (termoServidor !== termo) return;
      achados = d.usuarios;
      pintarPessoas();
    } catch (e) { falhou(e); }
  }
  $('#busca').addEventListener('input', () => { filtrarPessoas(); clearTimeout(relogioBusca); relogioBusca = setTimeout(buscarNoServidor, 400); });
  $('#form-busca').addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(relogioBusca); buscarNoServidor(); });
  $('#pessoas-filtro').addEventListener('escolha', (ev) => { filtroPessoas = ev.detail; filtrarPessoas(); });
  $('#pessoas').addEventListener('confirmado', (ev) => {
    const b = ev.target.closest('[data-acao]');
    const email = b.closest('tr').dataset.email;
    if (b.dataset.acao === 'desligar-codigo') {
      b.disabled = true;
      api('desligar2fa', { email }).then(() => { avisar('Código do autenticador desligado para ' + email + '.'); return recarregarDados(); }).catch((e) => { b.disabled = false; falhou(e); });
    } else tirarCortesia(email, b);
  });

  // ---------- licenças e vendas ----------
  const VENDA = { criada: ['Aberta', ''], pendente: ['Esperando', 'ambar'], aprovada: ['Aprovada', 'azul'], recusada: ['Recusada', 'rubro'], estornada: ['Estornada', 'rubro'], cancelada: ['Cancelada', 'rubro'], valor_errado: ['Valor errado', 'rubro'] };
  function pintarLicencas() {
    const r = dados.resumo;
    const agora = Date.now();
    if (document.activeElement !== $('#dias')) $('#dias').value = r.diasTeste;
    $('#teste-agora').textContent = r.emTeste === 1 ? '1 pessoa está no teste agora.' : r.emTeste + ' pessoas estão no teste agora.';
    const ativas = dados.usuarios.filter((u) => u.cortesiaAte && u.cortesiaAte > agora).sort((a, b) => a.cortesiaAte - b.cortesiaAte);
    $('#cortesias-n').textContent = String(r.cortesias);
    $('#cortesias').replaceChildren(...(ativas.length ? ativas.map((u) => {
      const b = botaoSegurar('pequeno', 'Tirar');
      const li = linhaLista(el('span', 'bola', iniciais(u.email)), u.email, [u.cortesiaAte >= SEM_PRAZO ? 'Sem prazo' : 'até ' + data(u.cortesiaAte), u.nota].filter(Boolean).join(' · '), b);
      li.dataset.email = u.email;
      return li;
    }) : [nada('Nenhuma licença grátis ativa.')]));
    const fora = r.cortesias - ativas.length;
    $('#cortesias-rodape').hidden = fora <= 0;
    if (fora > 0) $('#cortesias-rodape').textContent = 'Há mais ' + fora + ' fora desta lista (quem não usa há muito tempo). Busque pelo e-mail em Pessoas.';
    $('#vendas-aprovadas').textContent = plural(r.vendas, 'aprovada', 'aprovadas');
    $('#vendas-recebido').textContent = dinheiro(r.recebido) + (r.vendas === 1 ? ' recebido' : ' recebidos');
    $('#vendas-vazio').hidden = dados.compras.length > 0;
    $('#vendas').replaceChildren(...dados.compras.map((c) => {
      const tr = el('tr');
      const cel = (classe, rotulo, texto) => { const td = el('td', classe, texto); td.dataset.r = rotulo; return td; };
      const tdEmail = cel('larga primeiro', 'E-mail');
      tdEmail.append(el('span', 'email', c.email));
      const [nome, cor] = VENDA[c.situacao] || [c.situacao, ''];
      const tdSit = cel('', 'Situação');
      tdSit.append(el('span', 'etq ponto ' + cor, nome));
      tr.append(cel('data', 'Data', data(c.criada)), tdEmail, cel('', 'Plano', c.anos + (c.anos > 1 ? ' anos' : ' ano')), cel('data forte', 'Valor', dinheiro(c.valor)), tdSit, cel('data' + (c.pagamento ? '' : ' sem'), 'Pagamento', c.pagamento || ''));
      return tr;
    }));
  }
  function tirarCortesia(email, b) {
    if (b) b.disabled = true;
    api('cortesia', { email, ate: null }).then(() => { avisar('Licença grátis de ' + email + ' tirada.'); return recarregarDados(); }).catch((e) => { if (b) b.disabled = false; falhou(e); });
  }
  $('#cortesias').addEventListener('confirmado', (ev) => tirarCortesia(ev.target.closest('li').dataset.email, ev.target.closest('button')));
  for (const b of $$('[data-passo-dias]')) {
    b.addEventListener('click', () => { const d = $('#dias'); d.value = String(Math.max(0, Math.min(3650, Number(d.value || 0) + Number(b.dataset.passoDias)))); });
  }
  $('#form-dias').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const dias = Number($('#dias').value);
    try {
      await api('dias', { dias });
      $('#recado-dias').textContent = 'Salvo: teste grátis de ' + dias + ' dias para todo mundo.';
      avisar('Teste grátis passou para ' + dias + ' dias.');
      await recarregarDados();
    } catch (e) { falhou(e); }
  });
  $('#c-sem-prazo').addEventListener('change', (ev) => { $('#c-ate').disabled = ev.target.checked; });
  $('#form-cortesia').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = $('#c-email').value.trim();
    const semPrazo = $('#c-sem-prazo').checked;
    const dia = $('#c-ate').value;
    if (!semPrazo && !dia) { $('#recado-cortesia').textContent = 'Escolha a data ou marque Sem prazo.'; return; }
    try {
      await api('cortesia', { email, ate: semPrazo ? 'sem_prazo' : new Date(dia + 'T23:59:59-03:00').getTime(), nota: $('#c-nota').value });
      $('#recado-cortesia').textContent = 'Liberada para ' + email + '. A pessoa recebe ao abrir o Psixia com essa conta.';
      $('#c-email').value = ''; $('#c-nota').value = '';
      avisar('Licença grátis liberada.');
      await recarregarDados();
    } catch (e) { if (e.status === 401) falhou(e); else $('#recado-cortesia').textContent = e.message; }
  });

  // ---------- feedbacks ----------
  const TIPOS = { bug: ['Bug', 'bug', 'rubra', 'rubro'], sugestao: ['Sugestão', 'ideia', '', 'azul'], duvida: ['Dúvida', 'duvida', '', ''], outro: ['Outro', 'recado', 'neutra', ''] };
  const tipoDe = (x) => TIPOS[x.tipo] || TIPOS.outro;
  let filtroFb = 'todos';
  let fbAberto = null;
  const passaNoFiltro = (x) => filtroFb === 'todos' || (filtroFb === 'novos' ? !x.lido : x.tipo === filtroFb);
  function corpoFeedback(x) {
    const [nome, icn, , etq] = tipoDe(x);
    const c = el('div', 'fb-corpo');
    const meta = el('div', 'meta');
    const e = el('span', 'etq ' + etq);
    e.append(icone(icn), ' ' + nome);
    meta.append(e, el('span', '', quando(x.criado)), el('span', '', '·'), el('span', '', (x.origem === 'app' ? 'pelo app' : 'pela página de suporte') + (x.versao ? ' · versão ' + x.versao : '')));
    c.append(meta, el('p', 'msg', x.mensagem));
    if (x.anexos && x.anexos.length) {
      const caixa = el('div', 'anexos');
      for (const a of x.anexos) {
        const url = 'anexo?id=' + encodeURIComponent(a.id);
        const fig = el('figure', 'anexo');
        const video = String(a.tipo).startsWith('video/');
        const m = document.createElement(video ? 'video' : 'img');
        m.src = url;
        if (video) { m.controls = true; m.preload = 'none'; } else { m.loading = 'lazy'; m.alt = a.nome; }
        const leg = el('figcaption');
        const link = el('a', '', a.nome + ' (' + tamanho(a.tamanho).join(' ') + ')');
        link.href = url; link.target = '_blank'; link.rel = 'noreferrer';
        leg.append(link);
        fig.append(m, leg);
        caixa.append(fig);
      }
      c.append(caixa);
    }
    const acoes = el('div', 'fb-acoes');
    if (x.contato) {
      const a = el('a', 'botao leve');
      a.href = 'mailto:' + x.contato; a.rel = 'noreferrer';
      a.append(icone('carta'), el('span', '', 'Responder: ' + x.contato));
      acoes.append(a);
    } else acoes.append(el('span', 'sem-contato', 'Sem e-mail para resposta'));
    const lido = el('button', 'botao leve');
    lido.type = 'button';
    lido.append(icone('visto'), el('span', '', x.lido ? 'Marcar como não lido' : 'Marcar como lido'));
    lido.addEventListener('click', () => {
      lido.disabled = true;
      api('feedback-lido', { id: x.id, lido: !x.lido }).then(() => { avisar(x.lido ? 'Voltou para os não lidos.' : 'Marcado como lido.'); return carregarFeedbacks(); }).catch((e2) => { lido.disabled = false; falhou(e2); });
    });
    const apagar = botaoSegurar('', 'Segure para apagar');
    apagar.prepend(icone('lixo'));
    apagar.addEventListener('confirmado', () => {
      apagar.disabled = true;
      const item = $('.fb-item[data-id="' + x.id + '"]');
      if (item && !calmo) item.classList.add('saindo');
      api('feedback-apagar', { id: x.id }).then(() => { avisar('Relato apagado.'); if (fbAberto === x.id) fbAberto = null; return carregarFeedbacks(); }).catch((e2) => { apagar.disabled = false; if (item) item.classList.remove('saindo'); falhou(e2); });
    });
    acoes.append(el('span', 'espaco'), lido, apagar);
    c.append(acoes);
    return c;
  }
  function colocarCorpo() {
    for (const c of $$('.fb-corpo')) c.remove();
    for (const i of $$('.fb-item')) { const esse = Number(i.dataset.id) === fbAberto; i.classList.toggle('aberto', esse); $('.fb-linha', i).setAttribute('aria-expanded', String(esse)); }
    const x = fbs && fbAberto !== null ? fbs.itens.find((f) => f.id === fbAberto) : null;
    if (!x) return;
    const corpo = corpoFeedback(x);
    if (estreito.matches) { const item = $('.fb-item[data-id="' + x.id + '"]'); if (item) item.append(corpo); }
    else $('#fb-leitura').replaceChildren(corpo);
  }
  function abrirFeedback(id, forcar) {
    if (fbAberto === id && estreito.matches && !forcar) fbAberto = null; // no celular, tocar de novo fecha
    else fbAberto = id;
    if (fbs && fbAberto !== null && !fbs.itens.some((f) => f.id === fbAberto && passaNoFiltro(f))) { filtroFb = 'todos'; for (const b of $$('#fb-filtro button')) b.setAttribute('aria-pressed', String(b.dataset.filtro === 'todos')); pintarFeedbacks(); return; }
    colocarCorpo();
    if (forcar && estreito.matches && fbAberto !== null) setTimeout(() => { const item = $('.fb-item[data-id="' + fbAberto + '"]'); if (item) item.scrollIntoView({ block: 'start', behavior: calmo ? 'auto' : 'smooth' }); }, 80);
  }
  function pintarFeedbacks() {
    const lista = $('#fb-lista');
    const vazio = $('#fb-vazio');
    const itens = fbs ? fbs.itens : [];
    const naoLidos = fbs ? fbs.naoLidos : 0;
    for (const c of $$('[data-conta-fb]')) { c.textContent = String(naoLidos); c.toggleAttribute('data-zero', naoLidos === 0); }
    const n = { todos: itens.length, novos: itens.filter((x) => !x.lido).length };
    for (const x of itens) { const t = TIPOS[x.tipo] ? x.tipo : 'outro'; n[t] = (n[t] || 0) + 1; }
    for (const b of $$('#fb-filtro button')) $('b', b).textContent = String(n[b.dataset.filtro] || 0);
    levaTudo(); // a contagem no menu muda a largura da marca
    const visiveis = itens.filter(passaNoFiltro);
    lista.replaceChildren(...visiveis.map((x) => {
      const [nome, icn, bola] = tipoDe(x);
      const item = el('div', 'fb-item' + (x.lido ? '' : ' novo'));
      item.dataset.id = String(x.id);
      const b = el('button', 'fb-linha');
      b.type = 'button';
      const txt = el('span', 'txt');
      const l1 = el('span', 'l1');
      l1.append(el('span', '', nome), el('span', '', '·'), el('span', '', quando(x.criado)));
      if (x.anexos && x.anexos.length) l1.append(el('span', '', '· ' + plural(x.anexos.length, 'anexo', 'anexos')));
      txt.append(l1, el('span', 'l2', String(x.mensagem).split('\n')[0]));
      const ponto = el('span', 'novo-ponto');
      ponto.setAttribute('aria-hidden', 'true');
      b.append(bolaIcone(icn, bola), txt, ponto);
      if (!x.lido) b.setAttribute('aria-label', 'Não lido. ' + nome + ', ' + quando(x.criado) + '. ' + String(x.mensagem).split('\n')[0]);
      item.append(b);
      return item;
    }));
    vazio.hidden = visiveis.length > 0;
    $('#fb').hidden = !visiveis.length;
    if (!visiveis.length) vazio.textContent = fbErro ? 'Não consegui carregar os relatos: ' + fbErro : itens.length ? 'Nenhum relato nesse filtro.' : 'Ainda nenhum relato.';
    if (!visiveis.some((x) => x.id === fbAberto)) fbAberto = !estreito.matches && visiveis.length ? visiveis[0].id : null; // no computador sempre há um aberto
    colocarCorpo();
    // a visão geral
    const novos = itens.filter((x) => !x.lido);
    $('#geral-relatos-titulo').textContent = novos.length ? 'Relatos novos' : 'Últimos relatos';
    const mostra = (novos.length ? novos : itens).slice(0, 3);
    $('#geral-relatos').replaceChildren(...(mostra.length ? mostra.map((x) => {
      const [nome, icn, bola] = tipoDe(x);
      const li = el('li');
      const b = el('button', 'item');
      b.type = 'button';
      b.dataset.ir = 'feedbacks'; b.dataset.abrir = String(x.id);
      const txt = el('span', 'txt');
      txt.append(el('span', 'l1', String(x.mensagem).split('\n')[0]), el('span', 'l2', nome + ' · ' + quando(x.criado)));
      b.append(bolaIcone(icn, bola), txt);
      li.append(b);
      return li;
    }) : [nada(fbErro ? 'Não consegui carregar os relatos.' : 'Ainda nenhum relato.')]));
  }
  $('#fb-lista').addEventListener('click', (ev) => {
    const linha = ev.target.closest('.fb-linha');
    if (linha) abrirFeedback(Number(linha.parentElement.dataset.id));
  });
  $('#fb-filtro').addEventListener('escolha', (ev) => { filtroFb = ev.detail; pintarFeedbacks(); });
  estreito.addEventListener('change', () => { if (fbs) pintarFeedbacks(); levaTudo(); });
  async function carregarFeedbacks() {
    try { fbs = await api('feedbacks'); fbErro = ''; }
    catch (e) { if (e.status === 401) { falhou(e); return; } fbs = null; fbErro = e.message; }
    pintarFeedbacks();
    pintarPrecisa();
  }

  // ---------- uso e limites ----------
  const GRUPOS = [['cloudflare', 'Cloudflare', 'o servidor do Psixia'], ['google', 'Google', 'Agenda, Drive e Gmail de cada psicóloga'], ['microsoft', 'Microsoft', 'OneDrive e Outlook'], ['app', 'App', 'contado pelos aparelhos']];
  const VAOS = { 'cf-workers': 'c6', 'cf-do-pedidos': 'c6', 'cf-do-duracao': 'c4 terco', 'cf-do-armazenamento': 'c4 terco', 'cf-erros': 'c4 terco', 'g-agenda': 'c6', 'g-drive': 'c6', 'g-gmail': 'c8', 'g-limite': 'c4 so', 'ms-graph': 'c8', 'ms-limite': 'c4 so' };
  const COR_NIVEL = { ok: 'azul', atencao: 'ambar', perigo: 'rubro' };
  const emBytes = (m) => m.id === 'cf-do-armazenamento';
  const quantoDe = (m, v) => (emBytes(m) ? tamanho(v).join(' ') : numero(v));
  function cartaoMedidor(m) {
    const temGrafico = Boolean(m.dias && m.dias.some((d) => d.valor > 0));
    const c = el('section', 'cartao medidor ' + m.nivel + ' ' + (VAOS[m.id] || (temGrafico ? 'c6' : 'c4 terco')) + (temGrafico ? ' deitado' : ''));
    c.setAttribute('aria-labelledby', 'h-' + m.id);
    const cab = el('header');
    const h = el('h3', '', m.nome);
    h.id = 'h-' + m.id;
    const aj = el('button', 'ajuda');
    aj.type = 'button';
    aj.setAttribute('aria-expanded', 'false');
    aj.setAttribute('aria-controls', 'n-' + m.id);
    aj.setAttribute('aria-label', 'O que é isso: ' + m.nome);
    aj.append(icone('info'));
    cab.append(h, aj);
    const nota = el('div', 'nota');
    nota.id = 'n-' + m.id;
    const dentro = el('div');
    dentro.append(el('p', '', m.nota));
    nota.append(dentro);
    const lado = el('div', 'lado');
    const num = el('div', 'numero');
    if (emBytes(m)) { const [v, unidade] = tamanho(m.uso); num.append(v, el('small', '', unidade)); }
    else fixar(num, m.uso);
    const de = el('div', 'de');
    if (m.limite) {
      de.append(el('span', '', 'de ' + quantoDe(m, m.limite)), el('span', 'etq ' + (COR_NIVEL[m.nivel] || ''), pct(m.uso, m.limite)));
      lado.append(num, de, trilho(Math.max(1, Math.round((m.uso / m.limite) * 100))));
    } else {
      de.append(el('span', 'etq', 'sem limite fixo'));
      lado.append(num, de);
    }
    lado.append(el('div', 'periodo', m.periodo));
    const corpo = el('div', 'medidor-corpo');
    corpo.append(lado);
    if (temGrafico) {
      const graf = el('div', 'graf');
      graf.append(el('div', 'periodo', m.id === 'g-drive' ? 'chamadas por dia, nos últimos ' + m.dias.length + ' dias' : 'os últimos ' + m.dias.length + ' dias'), barras(m.dias, curto));
      corpo.append(graf);
    }
    c.append(cab, nota, corpo);
    return c;
  }
  function pintarUso() {
    const aviso = $('#uso-aviso');
    const grupos = $('#uso-grupos');
    const semDado = (texto) => el('p', 'sem-dado', texto);
    if (!uso) {
      const texto = usoErro ? 'Não consegui carregar o uso: ' + usoErro : 'Carregando o uso...';
      aviso.className = 'aviso ' + (usoErro ? 'perigo' : 'calmo');
      aviso.replaceChildren(icone(usoErro ? 'alerta' : 'info'), el('div', '', texto));
      grupos.replaceChildren();
      $('#aberturas').replaceChildren(semDado(texto));
      $('#cheios').replaceChildren(semDado(texto));
      return;
    }
    const avisos = [];
    if (!uso.cloudflare.ligado) avisos.push(['atencao', 'A leitura do Cloudflare ainda não está ligada.', uso.cloudflare.motivo]);
    else if (uso.cloudflare.erro) avisos.push(['perigo', 'Não consegui ler o Cloudflare.', uso.cloudflare.erro]);
    for (const m of uso.medidores) if (m.limite && (m.nivel === 'atencao' || m.nivel === 'perigo')) avisos.push([m.nivel, m.nome + ' está em ' + pct(m.uso, m.limite) + ' do limite grátis.', m.nota]);
    const caixa = el('div');
    if (!avisos.length) caixa.append(el('p', '', 'Nenhum limite em atenção. Amarelo a partir de 70%, vermelho a partir de 90%.'));
    avisos.forEach(([, titulo, texto], i) => {
      const t = el('p', i ? 'outro' : '');
      t.append(el('strong', '', titulo));
      caixa.append(t, el('p', '', texto));
    });
    if (avisos.length) caixa.append(el('p', 'outro', 'Amarelo a partir de 70%, vermelho a partir de 90%.'));
    aviso.className = 'aviso ' + (!avisos.length ? 'calmo' : avisos.some((a) => a[0] === 'perigo') ? 'perigo' : 'atencao');
    aviso.replaceChildren(icone(avisos.length ? 'alerta' : 'visto'), caixa);
    const partes = [];
    for (const [g, nome, sub] of GRUPOS) {
      const ms = uso.medidores.filter((m) => m.grupo === g);
      if (!ms.length) continue;
      const titulo = el('div', 'grupo-titulo' + (partes.length ? '' : ' primeiro'));
      titulo.append(el('h2', '', nome), el('span', '', sub + ' · ' + plural(ms.length, 'medidor', 'medidores')));
      const grade = el('div', 'grade medidores');
      grade.append(...ms.map(cartaoMedidor));
      partes.push(titulo, grade);
    }
    grupos.replaceChildren(...partes);
    const scripts = uso.cloudflare.ligado ? uso.cloudflare.scripts : [];
    $('#uso-workers').replaceChildren(...(scripts.length ? scripts.map((s) => el('span', '', s.nome + ' ' + numero(s.pedidos))) : [el('span', '', uso.cloudflare.ligado ? 'Nenhum pedido hoje' : 'Sem leitura do Cloudflare')]));
    $('#uso-aberturas').textContent = numero(uso.aberturasPorDia.slice(-7).reduce((a, d) => a + d.valor, 0));
    $('#uso-remessa').textContent = uso.ultimaRemessa ? new Date(uso.ultimaRemessa).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nenhum aparelho mandou ainda';
    // a visão geral
    const dias = uso.aberturasPorDia;
    if (dias.length) {
      $('#aberturas-legenda').textContent = 'Aberturas do app por dia, de ' + dias[0].dia.slice(5).split('-').reverse().join('/') + ' a hoje';
      $('#aberturas').replaceChildren(barras(dias, numero));
    } else $('#aberturas').replaceChildren(semDado('Ainda sem aberturas contadas.'));
    const comLimite = uso.medidores.filter((m) => m.limite).sort((a, b) => b.uso / b.limite - a.uso / a.limite).slice(0, 4);
    $('#ver-medidores').textContent = 'Ver os ' + plural(uso.medidores.length, 'medidor', 'medidores').replace(/^1 /, '');
    $('#cheios').replaceChildren(...(comLimite.length ? comLimite.map((m) => {
      const linha = el('div', 'linha-uso ' + m.nivel);
      const nomes = el('div');
      nomes.append(el('div', 'nome', m.nome), el('div', 'quanto', quantoDe(m, m.uso) + ' de ' + quantoDe(m, m.limite)));
      linha.append(nomes, trilho(Math.max(1, Math.round((m.uso / m.limite) * 100))), el('span', 'etq ' + (COR_NIVEL[m.nivel] || ''), pct(m.uso, m.limite)));
      return linha;
    }) : [semDado('Nenhum medidor com limite para mostrar.')]));
  }
  async function carregarUso() {
    try { uso = await api('uso'); usoErro = ''; }
    catch (e) { if (e.status === 401) { falhou(e); return; } uso = null; usoErro = e.message; }
    pintarUso();
    pintarPrecisa();
    contar();
  }

  // ---------- o cartão "Precisa de você" ----------
  function chip(icn, texto, valor, cor, parte) {
    const b = el('button', 'chip');
    b.type = 'button';
    b.dataset.ir = parte;
    b.append(icone(icn), el('span', 't', texto));
    if (valor) b.append(el('b', cor, valor));
    return b;
  }
  function pintarPrecisa() {
    if (!dados) return;
    const agora = Date.now();
    const partes = [];
    const chips = [];
    if (fbs && fbs.naoLidos) {
      partes.push(plural(fbs.naoLidos, 'relato novo', 'relatos novos'));
      chips.push(chip('recado', 'Relatos não lidos', String(fbs.naoLidos), '', 'feedbacks'));
    }
    if (uso) {
      const cheios = uso.medidores.filter((m) => m.limite && (m.nivel === 'atencao' || m.nivel === 'perigo')).sort((a, b) => b.uso / b.limite - a.uso / a.limite);
      const noVermelho = cheios.filter((m) => m.nivel === 'perigo').length;
      if (noVermelho) partes.push(plural(noVermelho, 'limite no vermelho', 'limites no vermelho'));
      if (cheios.length > noVermelho) partes.push(plural(cheios.length - noVermelho, 'limite em atenção', 'limites em atenção'));
      for (const m of cheios.slice(0, 2)) chips.push(chip('medidor', m.nome, pct(m.uso, m.limite), m.nivel === 'perigo' ? 'rub' : 'amb', 'uso'));
      if (!uso.cloudflare.ligado || uso.cloudflare.erro) { partes.push('o Cloudflare sem leitura'); chips.push(chip('alerta', uso.cloudflare.ligado ? 'Não consegui ler o Cloudflare' : 'Ligar a leitura do Cloudflare', '', '', 'uso')); }
    } else if (usoErro) { partes.push('o uso sem leitura'); chips.push(chip('alerta', 'Não consegui carregar o uso', '', '', 'uso')); }
    const acabando = dados.usuarios.filter((u) => u.tipo === 'cortesia' && u.cortesiaAte > agora && u.cortesiaAte - agora <= 7 * DIA).sort((a, b) => a.cortesiaAte - b.cortesiaAte);
    if (acabando.length) {
      partes.push(plural(acabando.length, 'licença grátis perto do fim', 'licenças grátis perto do fim'));
      const faltam = Math.max(0, -diasAtras(acabando[0].cortesiaAte));
      chips.push(chip('presente', 'Licença grátis acaba ' + (faltam === 0 ? 'hoje' : faltam === 1 ? 'amanhã' : 'em ' + faltam + ' dias'), diaMes(acabando[0].cortesiaAte), '', 'licencas'));
    }
    const titulo = $('#precisa-titulo');
    const frase = partes.length ? partes.slice(0, 2).join(' e ') : 'Tudo em dia';
    const resto = partes.length > 2 ? ' e ' + partes.slice(2).join(' e ') : '';
    titulo.replaceChildren(frase.charAt(0).toUpperCase() + frase.slice(1), el('span', '', resto));
    $('#precisa-chips').replaceChildren(...chips);
    $('#precisa-em-dia').hidden = partes.length > 0 || !fbs || !uso;
  }

  // ---------- carregar ----------
  function pintarDados() {
    pintarResumo();
    pintarPessoas();
    pintarLicencas();
    pintarRegistro();
    pintarPrecisa();
    $('#atualizado').textContent = 'Atualizado às ' + hora(Date.now());
    contar();
  }
  async function recarregarDados() {
    dados = await api('dados', { busca: '' });
    if (termoServidor && achados) { try { achados = (await api('dados', { busca: termoServidor })).usuarios; } catch (e) { achados = null; } }
    pintarDados();
  }
  async function carregar() {
    let d;
    try { d = await api('dados', { busca: '' }); }
    catch (e) { if (e.status === 401) { estado('entrar'); return; } throw e; }
    dados = d;
    estado('painel');
    $('#hoje').textContent = '· ' + new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    pintarUso();
    pintarFeedbacks();
    pintarDados();
    levaTudo();
    await Promise.all([carregarFeedbacks(), carregarUso()]);
  }
  $('#atualizar').addEventListener('click', (ev) => {
    const b = ev.currentTarget;
    b.classList.remove('girando'); void b.offsetWidth; b.classList.add('girando');
    carregar().catch(falhou);
  });

  // ---------- entrar, primeiro acesso, códigos de reserva, sair ----------
  $('#form-entrar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    $('#erro-entrar').textContent = '';
    try {
      const r = await api('entrar', { senha: $('#senha').value, codigo: $('#codigo').value.replace(/\s/g, '') });
      if (r.cadastrar) {
        $('#entrar-titulo').textContent = 'Primeiro acesso';
        $('#abre-entrar').hidden = true;
        $('#abre-primeiro').hidden = false;
        $('#cadastro').hidden = false;
        $('#dica-reserva').hidden = true;
        $('#qr').innerHTML = r.qr; // o desenho do código QR, feito pelo servidor
        $('#segredo').textContent = r.segredo;
        $('#codigo').required = true;
        $('#codigo').focus();
        return;
      }
      $('#senha').value = ''; $('#codigo').value = '';
      if (r.reserva) {
        $('#lista-reserva').replaceChildren(...r.reserva.map((c, i) => { const li = el('li'); li.style.setProperty('--i', String(i)); li.append(el('code', '', c)); return li; }));
        estado('reserva');
        return;
      }
      await carregar();
    } catch (e) { $('#erro-entrar').textContent = e.message; }
  });
  $('#guardei').addEventListener('click', () => { $('#lista-reserva').replaceChildren(); carregar().catch(falhou); });
  $('#sair').addEventListener('click', async () => {
    try { await api('sair'); } catch (e) { /* sai da tela mesmo assim */ }
    location.reload(); // recomeça limpo: nada do painel fica guardado na página
  });

  // ---------- começo ----------
  ir((location.hash || '#geral').slice(1));
  carregar().catch((e) => { estado('entrar'); $('#erro-entrar').textContent = e.message; });
})();
`;
