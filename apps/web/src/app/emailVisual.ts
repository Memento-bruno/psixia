// E-mail com visual nas campanhas (pedido do Bruno, 30/10: "e-mail marketing mesmo"): blocos de
// título, texto, imagem com link, botão, divisor e espaço, com a cor e o logo da clínica. Vira um
// HTML de e-mail (tabelas e estilos na própria tag, que é o que Gmail e Outlook entendem) com as
// imagens DENTRO do e-mail (anexos em linha, `cid:`): nada fica hospedado em servidor nenhum.
// Tudo puro: o mesmo HTML serve para a prévia (imagens em `data:`) e para o envio.

import { aplicarVariaveisSessao } from './variaveisSessao';

export type Bloco =
  | { tipo: 'titulo'; texto: string }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'imagem'; id: string; alt: string; link: string }
  | { tipo: 'botao'; texto: string; link: string }
  | { tipo: 'divisor' }
  | { tipo: 'espaco' };

export type ImagemEmail = { mime: string; base64: string };

export type EmailVisual = {
  /** `#rrggbb`; vazio = a cor da clínica. */
  cor: string;
  /** Mostra o logo da clínica (Dados profissionais) no alto. */
  logo: boolean;
  blocos: Bloco[];
  /** As imagens dos blocos, pelo `id`. */
  imagens: Record<string, ImagemEmail>;
};

export const MAX_IMAGENS = 4;
/** Depois de reduzidas no aparelho, cada uma fica bem abaixo disso. */
export const MAX_BYTES_IMAGEM = 450_000;

/** Um e-mail novo: título, o texto da campanha e um botão de resposta. */
export function visualInicial(texto: string): EmailVisual {
  return {
    cor: '',
    logo: true,
    blocos: [
      { tipo: 'titulo', texto: 'Olá, {nome}!' },
      {
        tipo: 'texto',
        texto: texto.replace(/^Olá, \{nome\}!\s*/, '').replace(/\n*\{profissional\}\s*$/, ''),
      },
    ],
    imagens: {},
  };
}

/** Só endereços que abrem algo conhecido (página, e-mail, telefone, WhatsApp). */
export function linkValido(link: string): boolean {
  const l = link.trim();
  if (!l) return true;
  if (/^(mailto|tel):[^\s<>"]+$/i.test(l)) return true;
  try {
    const u = new URL(l);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Os problemas do e-mail, em português (vazio = pode salvar). */
export function problemasDoVisual(v: EmailVisual): string[] {
  const p: string[] = [];
  for (const b of v.blocos)
    if ((b.tipo === 'imagem' || b.tipo === 'botao') && !linkValido(b.link))
      p.push(`Link inválido: "${b.link}". Use um endereço que comece com https://.`);
  for (const b of v.blocos) {
    if (b.tipo === 'imagem' && !v.imagens[b.id]) p.push('Falta escolher a imagem de um bloco.');
    if (b.tipo === 'botao' && (!b.texto.trim() || !b.link.trim()))
      p.push('Cada botão precisa de texto e de link.');
  }
  if (Object.keys(v.imagens).length > MAX_IMAGENS)
    p.push(`No máximo ${MAX_IMAGENS} imagens por e-mail.`);
  return [...new Set(p)];
}

/** Todo o texto do e-mail, para o aviso do Código de Ética. */
export const textoDoVisual = (v: EmailVisual) =>
  v.blocos.map((b) => ('texto' in b ? b.texto : b.tipo === 'imagem' ? b.alt : '')).join('\n');

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const linkSeguro = (l: string) => (linkValido(l) && l.trim() ? esc(l.trim()) : '');

/** Texto claro ou escuro sobre a cor (o botão continua legível com qualquer cor). */
function sobre(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#111827' : '#ffffff';
}

export type DadosEnvio = {
  /** Primeiro nome do paciente. */
  nome: string;
  profissional: string;
  crp: string;
  /** Variáveis de sessão do paciente ({proxima_sessao}…), ver app/variaveisSessao.ts. */
  vars?: Record<string, string>;
  /** A cor da clínica, quando o e-mail não escolheu outra. */
  corClinica: string;
  /** O logo da clínica, se houver. */
  logo: ImagemEmail | null;
};

export type HtmlPronto = { html: string; anexos: (ImagemEmail & { cid: string })[] };

/**
 * O HTML do e-mail. `previa`: imagens em `data:` (para ver na tela); senão, `cid:` com os anexos
 * em linha que vão junto no envio.
 */
export function montarHtml(v: EmailVisual, d: DadosEnvio, previa = false): HtmlPronto {
  const cor = /^#[0-9a-f]{6}$/i.test(v.cor) ? v.cor : d.corClinica;
  const anexos: HtmlPronto['anexos'] = [];
  const src = (cid: string, img: ImagemEmail) => {
    if (previa) return `data:${img.mime};base64,${img.base64}`;
    if (!anexos.some((a) => a.cid === cid)) anexos.push({ ...img, cid });
    return `cid:${cid}`;
  };
  const trocar = (t: string) =>
    esc(
      aplicarVariaveisSessao(
        t.replaceAll('{nome}', d.nome).replaceAll('{profissional}', d.profissional),
        d.vars ?? {},
      ),
    ).replace(/\n/g, '<br>');
  const linhas: string[] = [];
  if (v.logo && d.logo)
    linhas.push(
      `<tr><td align="center" style="padding:24px 24px 8px"><img src="${src('logo@psixia', d.logo)}" alt="Logo" style="max-height:64px;max-width:220px;border:0"></td></tr>`,
    );
  for (const b of v.blocos) {
    if (b.tipo === 'titulo')
      linhas.push(
        `<tr><td style="padding:16px 24px 4px;font:700 24px/1.3 Arial,Helvetica,sans-serif;color:${cor}">${trocar(b.texto)}</td></tr>`,
      );
    else if (b.tipo === 'texto')
      linhas.push(
        `<tr><td style="padding:8px 24px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#1f2937">${trocar(b.texto)}</td></tr>`,
      );
    else if (b.tipo === 'imagem') {
      const img = v.imagens[b.id];
      if (!img) continue;
      const tag = `<img src="${src(`${b.id}@psixia`, img)}" alt="${esc(b.alt)}" width="552" style="display:block;width:100%;max-width:552px;height:auto;border:0;border-radius:8px">`;
      const href = linkSeguro(b.link);
      linhas.push(
        `<tr><td style="padding:12px 24px">${href ? `<a href="${href}" target="_blank">${tag}</a>` : tag}</td></tr>`,
      );
    } else if (b.tipo === 'botao') {
      const href = linkSeguro(b.link);
      if (!href) continue;
      linhas.push(
        `<tr><td align="center" style="padding:16px 24px"><a href="${href}" target="_blank" style="display:inline-block;background:${cor};color:${sobre(cor)};font:700 16px Arial,Helvetica,sans-serif;text-decoration:none;padding:12px 28px;border-radius:8px">${esc(b.texto)}</a></td></tr>`,
      );
    } else if (b.tipo === 'divisor')
      linhas.push(
        '<tr><td style="padding:12px 24px"><hr style="border:0;border-top:1px solid #e5e7eb;margin:0"></td></tr>',
      );
    else linhas.push('<tr><td style="height:24px;line-height:24px">&nbsp;</td></tr>');
  }
  const assinatura = [d.profissional, d.crp && `CRP ${d.crp}`]
    .filter(Boolean)
    .map(esc)
    .join('<br>');
  if (assinatura)
    linhas.push(
      `<tr><td style="padding:16px 24px 8px;font:14px/1.5 Arial,Helvetica,sans-serif;color:#374151">${assinatura}</td></tr>`,
    );
  // LGPD: sempre um jeito simples de pedir para não receber.
  linhas.push(
    '<tr><td style="padding:8px 24px 24px;font:12px/1.5 Arial,Helvetica,sans-serif;color:#6b7280">Se preferir não receber mensagens como esta, é só responder este e-mail.</td></tr>',
  );
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:0;background:#f3f4f6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6"><tr><td align="center" style="padding:16px 8px"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;border-top:6px solid ${cor}">${linhas.join('')}</table></td></tr></table></body></html>`;
  return { html, anexos };
}

/**
 * O HTML de um lembrete de sessão: o mesmo para a prévia e para o envio, com o dia, o horário e o
 * link da chamada trocados (sem `sessao`, é só o `montarHtml`).
 */
export function montarHtmlDaSessao(
  v: EmailVisual,
  d: DadosEnvio,
  sessao: { data: string; horario: string; link: string } | undefined,
  previa = false,
): HtmlPronto {
  const r = montarHtml(v, d, previa);
  if (!sessao) return r;
  const escapar = (t: string) =>
    t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return {
    ...r,
    html: r.html
      .replaceAll('{data}', sessao.data)
      .replaceAll('{horario}', escapar(sessao.horario))
      .replaceAll('{link}', escapar(sessao.link)),
  };
}
