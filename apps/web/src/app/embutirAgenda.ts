// Incorporar a agenda pública no site da psicóloga, com o visual dela. As escolhas viajam na própria
// URL do quadro (e como atributos data-* no código com script): nada é guardado no servidor, o que
// cabe no plano gratuito. A página da agenda (servidor/agenda/publico/_/agenda.js) valida tudo de
// novo; aqui só se monta o código.
import { AGENDA_URL } from './endereco';

export type OpcoesEmbed = {
  tema: 'auto' | 'claro' | 'escuro';
  /** `rrggbb` sem #, ou '' para a cor do consultório. */
  cor: string;
  fundo: 'transparente' | 'padrao';
  raio: number;
  fonte: 'inter' | 'sistema' | 'serifa';
  dens: 'compacta' | 'normal' | 'ampla';
  cabecalho: boolean;
  login: boolean;
  legenda: boolean;
  titulo: boolean;
};

export const EMBED_PADRAO: OpcoesEmbed = {
  tema: 'auto',
  cor: '',
  fundo: 'transparente',
  raio: 16,
  fonte: 'inter',
  dens: 'normal',
  cabecalho: true,
  login: true,
  legenda: true,
  titulo: true,
};

/** Só o que difere do padrão (código curto). Os nomes são os de agenda.js e embutir.js. */
export function parametrosEmbed(o: OpcoesEmbed): [string, string][] {
  const p: [string, string][] = [];
  if (o.tema !== 'auto') p.push(['tema', o.tema]);
  if (/^[0-9a-fA-F]{6}$/.test(o.cor)) p.push(['cor', o.cor.toLowerCase()]);
  if (o.fundo !== 'transparente') p.push(['fundo', o.fundo]);
  if (o.raio !== EMBED_PADRAO.raio) p.push(['raio', String(Math.max(0, Math.min(32, o.raio)))]);
  if (o.fonte !== 'inter') p.push(['fonte', o.fonte]);
  if (o.dens !== 'normal') p.push(['dens', o.dens]);
  if (!o.cabecalho) p.push(['cab', '0']);
  if (!o.login) p.push(['login', '0']);
  if (!o.legenda) p.push(['leg', '0']);
  if (!o.titulo) p.push(['tit', '0']);
  return p;
}

export const enderecoDoQuadro = (caminho: string, o: OpcoesEmbed) => {
  const p = parametrosEmbed(o);
  return `${AGENDA_URL}/${caminho}${p.length ? `?${new URLSearchParams(p)}` : ''}`;
};

export const codigoIframe = (caminho: string, o: OpcoesEmbed) =>
  `<iframe src="${enderecoDoQuadro(caminho, o)}" title="Agenda de horários" style="width:100%;height:760px;border:0" loading="lazy"></iframe>`;

export const codigoScript = (caminho: string, o: OpcoesEmbed) =>
  `<div data-psixia-agenda="${caminho}"${parametrosEmbed(o)
    .map(([k, v]) => ` data-${k}="${v}"`)
    .join('')}></div>\n<script async src="${AGENDA_URL}/_/embutir.js"></script>`;
