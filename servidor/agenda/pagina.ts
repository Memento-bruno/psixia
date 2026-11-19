// A página pública da agenda (ADR 0028, fase 4), montada no Worker: uma visita = um pedido. O HTML
// já sai com a grade, o título e a descrição da prévia (WhatsApp, Instagram), então funciona até sem
// JavaScript; o script (estático, grátis) só troca de semana, avisa o fuso e abre o pedido.
//
// Nada aqui vem de dado de paciente: só o que a psicóloga publicou (perfil e grade). Mesmo assim,
// todo texto passa por `escapar`.
import type { MascaraPublica, PaginaCompleta, PerfilPublico } from './agendas';

export const escapar = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_LONGOS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

const partes = (data: string) => data.split('-').map(Number) as [number, number, number];
/** 0 = domingo. */
export const diaDaSemana = (data: string) => {
  const [a, m, d] = partes(data);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
};
const somarDias = (data: string, n: number) => {
  const [a, m, d] = partes(data);
  return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
};
/** A segunda-feira da semana da data. */
export const segundaDa = (data: string) => somarDias(data, -((diaDaSemana(data) + 6) % 7));
export const hora = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** "16 a 22 de novembro", "30 de novembro a 6 de dezembro". */
export function nomeDaSemana(segunda: string): string {
  const domingo = somarDias(segunda, 6);
  const [, m1, d1] = partes(segunda);
  const [, m2, d2] = partes(domingo);
  return m1 === m2
    ? `${d1} a ${d2} de ${MESES[m2 - 1]}`
    : `${d1} de ${MESES[m1 - 1]} a ${d2} de ${MESES[m2 - 1]}`;
}

export type Semana = { segunda: string; dias: MascaraPublica['dias'] };

/** A grade em semanas de segunda a domingo (só os dias que têm horário). */
export function semanasDaMascara(m: MascaraPublica): Semana[] {
  const r: Semana[] = [];
  for (const d of m.dias) {
    const s = segundaDa(d.data);
    const ultima = r[r.length - 1];
    if (ultima?.segunda === s) ultima.dias.push(d);
    else r.push({ segunda: s, dias: [d] });
  }
  return r;
}

export const tituloDaPagina = (p: PerfilPublico) => `${p.nome} · ${p.titulo} · CRP ${p.crp}`;

const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0] as string)
    .filter((_, i, a) => i === 0 || i === a.length - 1)
    .join('')
    .toUpperCase();

/** O bloco de estilo de cada página (só a cor dela); vai com o resumo na CSP. */
export const estiloDaCor = (cor: string | null) =>
  `:root{--cor:${cor && /^#[0-9a-f]{6}$/.test(cor) ? cor : '#2549b8'}}`;

/** Resumo (base64) de um bloco inline, para a CSP aceitar só ele. */
export async function resumoCsp(texto: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(h)))}'`;
}

const TURNSTILE = 'https://challenges.cloudflare.com';

/**
 * A política da página: só este site; o Turnstile (desafio contra robôs, grátis) só quando
 * configurado. `wasm-unsafe-eval` é para a libsodium, que sela a ficha no navegador.
 */
export const cspDaPagina = (resumoEstilo: string, turnstile = false) =>
  [
    "default-src 'none'",
    `script-src 'self' 'wasm-unsafe-eval'${turnstile ? ` ${TURNSTILE}` : ''}`,
    `style-src 'self' ${resumoEstilo}`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    ...(turnstile ? [`frame-src ${TURNSTILE}`] : []),
    "base-uri 'none'",
    "form-action 'none'",
    // A agenda pode ser incorporada (iframe) no site da psicóloga: só esta página. Privacidade,
    // login e área do paciente seguem com 'none'. A página não tem ação que dependa de cookie.
    'frame-ancestors *',
  ].join('; ');

function casca(a: {
  titulo: string;
  descricao: string;
  endereco: string;
  estilo: string;
  corpo: string;
  dados?: unknown;
}): string {
  const dados =
    a.dados === undefined
      ? ''
      : `<script type="application/json" id="dados">${JSON.stringify(a.dados).replace(/</g, '\\u003c')}</script>`;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapar(a.titulo)}</title>
<meta name="description" content="${escapar(a.descricao)}">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:title" content="${escapar(a.titulo)}">
<meta property="og:description" content="${escapar(a.descricao)}">
<meta property="og:url" content="${escapar(a.endereco)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/_/agenda.css">
<style>${a.estilo}</style>
<script src="/_/agenda.js" defer></script>
</head>
<body>
${a.corpo}
${dados}
</body>
</html>`;
}

/** A página com a grade. `endereco` é o link que a pessoa abriu (vai na prévia). */
export function paginaDaAgenda(
  v: PaginaCompleta,
  endereco: string,
  linkId: string,
  turnstile?: string,
  login: readonly ('google' | 'microsoft')[] = [],
): string {
  const p = v.perfil;
  const entrar = login.length
    ? `<section class="conta" id="conta" aria-label="Sua conta"><p id="conta-texto"><span class="pergunta">Já é paciente?</span> <span class="botoes">${login
        .map(
          (q) =>
            `<a class="entrar" href="/_/entrar?agenda=${encodeURIComponent(v.apelido)}&amp;provedor=${q}${linkId && linkId !== 'principal' ? `&amp;link=${encodeURIComponent(linkId)}` : ''}">Entrar com ${q === 'google' ? 'Google' : 'Microsoft'}</a>`,
        )
        .join(
          ' ',
        )}</span></p><div id="conta-reservas" hidden></div><p class="sobre-login">O login só confirma quem você é: a página não vê a sua agenda, o seu Drive nem os seus contatos.</p></section>`
    : '';
  const semanas = semanasDaMascara(v.mascara);
  const livres = v.mascara.dias.reduce((n, d) => n + d.h.filter(([, e]) => e === 'L').length, 0);
  const descricao = `Horários livres de ${p.nome}, ${p.titulo.toLowerCase()} (CRP ${p.crp}). Escolha um e peça pelo WhatsApp.`;
  const grade = semanas
    .map((s, i) => {
      const nome = nomeDaSemana(s.segunda);
      // As horas da semana (uma linha por hora com horário em algum dia): rótulos à esquerda.
      const horasDaSemana = [
        ...new Set(s.dias.flatMap((d) => d.h.map(([min]) => Math.floor(min / 60)))),
      ].sort((a, b) => a - b);
      const rotulos = `<ul class="horas" aria-hidden="true">${horasDaSemana
        .map((h) => `<li class="hr hr-${h}">${String(h).padStart(2, '0')}:00</li>`)
        .join('')}</ul>`;
      const dias =
        rotulos +
        s.dias
          .map((d) => {
            const dia = diaDaSemana(d.data);
            const livres = d.h.filter(([, e]) => e === 'L').length;
            const porHora = new Map<number, string[]>();
            for (const [min, e] of d.h) {
              const h = Math.floor(min / 60);
              const item =
                e === 'L'
                  ? `<button type="button" class="h livre" data-data="${d.data}" data-min="${min}" aria-label="${DIAS_LONGOS[dia]}, ${ddmm(d.data)}, às ${hora(min)}, livre">${hora(min)}</button>`
                  : `<span class="h indisp" aria-label="${hora(min)}, indisponível">${hora(min)}</span>`;
              porHora.set(h, [...(porHora.get(h) ?? []), item]);
            }
            const itens = [...porHora.entries()]
              .map(([h, xs]) => `<li class="hr hr-${h}">${xs.join('')}</li>`)
              .join('');
            return `<div class="dia" data-data="${d.data}" role="group" aria-label="${DIAS_LONGOS[dia]}, ${ddmm(d.data)}"><h4><span class="sem">${DIAS_CURTOS[dia]}</span> <span class="data">${ddmm(d.data)}</span><span class="num" aria-hidden="true">${Number(d.data.slice(8, 10))}</span><span class="qtd">${livres ? `${livres} ${livres === 1 ? 'livre' : 'livres'}` : 'sem horário'}</span></h4><ul>${itens}</ul></div>`;
          })
          .join('');
      return `<section class="semana" data-semana="${i}" aria-label="Semana de ${nome}"><h3>${nome}</h3><div class="dias">${dias}</div></section>`;
    })
    .join('');
  const corpo = `<div class="pagina">
<div class="cabeca">
<header class="topo">
<div class="avatar" aria-hidden="true">${p.foto ? `<img src="${escapar(p.foto)}" alt="" width="56" height="56">` : escapar(iniciais(p.nome))}</div>
<div><h1>${escapar(p.nome)}</h1><p class="sub">${escapar(p.titulo)} · CRP ${escapar(p.crp)}</p></div>
</header>
${entrar}
</div>
${p.apresentacao ? `<p class="apresentacao">${escapar(p.apresentacao)}</p>` : ''}
<main>
<div class="barra">
<h2>Horários</h2>
<span class="dica"><button type="button" class="info" aria-label="Sobre o fuso dos horários" aria-describedby="fuso" aria-expanded="false">i</button><span class="fuso" id="fuso" role="tooltip">Horários de Brasília.</span></span>
${
  v.modo === 'livres_e_bloqueios'
    ? '<p class="legenda"><span class="h livre amostra" aria-hidden="true">00:00</span> livre <span class="h indisp amostra" aria-hidden="true">00:00</span> indisponível</p>'
    : ''
}
<nav class="navegar" id="navegar" aria-label="Semanas" hidden>
<button type="button" id="anterior">‹ Anterior</button>
<span id="qual" aria-live="polite"></span>
<button type="button" id="proxima">Próxima ›</button>
</nav>
</div>
${livres ? grade : '<p class="vazio">Nenhum horário livre nos próximos dias. Volte mais tarde: a agenda é atualizada de hora em hora.</p>'}
</main>
<dialog id="pedido" aria-labelledby="pedido-titulo">
<h2 id="pedido-titulo">Pedir este horário</h2>
<p id="pedido-quando"></p>
<p>Em breve você vai poder pedir este horário por aqui, com uma ficha curta e a conversa no WhatsApp. O horário só fica reservado depois que ${p.titulo === 'Psicólogo' ? 'o psicólogo' : 'a psicóloga'} confirmar.</p>
<form method="dialog"><button type="submit">Fechar</button></form>
</dialog>
<footer>
<p class="emergencia"><strong>Esta página não é um serviço de emergência.</strong> Em crise, ligue <a href="tel:188">188</a> (CVV) ou <a href="tel:192">192</a> (SAMU).</p>
<p>Os horários são atualizados de hora em hora. Um horário livre aqui ainda não está reservado.</p>
${
  login.length
    ? `<p>Já é paciente? Na <a href="/paciente?adicionar=${encodeURIComponent(v.apelido)}">área do paciente</a> você atualiza o seu cadastro e responde o que ${p.titulo === 'Psicólogo' ? 'o psicólogo' : 'a psicóloga'} liberar.</p>`
    : ''
}
<p>Esta página não usa cookies nem rastreadores. <a href="/_/privacidade.html">Aviso de privacidade</a></p>
</footer>
</div>`;
  return casca({
    titulo: tituloDaPagina(p),
    descricao,
    endereco,
    estilo: estiloDaCor(p.cor),
    corpo,
    // O que a ficha precisa: a chave pública para selar e quem recebe (para o consentimento).
    dados: {
      apelido: v.apelido,
      link: linkId,
      duracao: v.mascara.duracao,
      nome: p.nome,
      titulo: p.titulo,
      crp: p.crp,
      chaveCaixa: v.chaveCaixa,
      ...(login.length ? { login } : {}),
      ...(v.regras.guardaMeses ? { guardaMeses: v.regras.guardaMeses } : {}),
      ...(turnstile ? { turnstile } : {}),
    },
  });
}

/** Agenda inexistente, desligada ou link desligado: o mesmo texto (não diz qual). */
export function paginaFechada(endereco: string): string {
  return casca({
    titulo: 'Agenda fechada',
    descricao: 'Esta agenda não está aberta no momento.',
    endereco,
    estilo: estiloDaCor(null),
    corpo: `<div class="pagina"><main class="aviso"><h1>Agenda fechada</h1><p>Esta agenda não está aberta no momento. Se recebeu este link de alguém, peça um novo.</p></main></div>`,
  });
}

export function paginaMuitaProcura(endereco: string, perfil: PerfilPublico): string {
  return casca({
    titulo: tituloDaPagina(perfil),
    descricao: 'Muita procura hoje. Tente de novo amanhã.',
    endereco,
    estilo: estiloDaCor(perfil.cor),
    corpo: `<div class="pagina"><main class="aviso"><h1>${escapar(perfil.nome)}</h1><p>Muita procura hoje. Tente de novo amanhã.</p></main></div>`,
  });
}
