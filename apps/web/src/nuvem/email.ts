// E-mail das campanhas (pedido do Bruno, 30/10): sai pela conta Google (Gmail) ou Outlook da
// psicóloga, de graça e sem servidor nosso. Um e-mail por paciente, só com o endereço dele: nunca
// uma lista de pacientes no mesmo e-mail (um veria o endereço do outro).
import { emailValido } from '@psixia/core';
import type { HtmlPronto } from '../app/emailVisual';
import type { Acesso } from './conta';
import { contarBusca } from './usoApi';

/** Só deste paciente: o envio continua para os outros (ver Campanhas.tsx). */
export const ENDERECO_INVALIDO = 'O e-mail deste paciente é inválido; corrija no cadastro.';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const GRAPH = 'https://graph.microsoft.com/v1.0/me/sendMail';

/** Texto em UTF-8 para base64 (o `btoa` só aceita Latin-1). */
function base64(texto: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(texto)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const base64url = (texto: string) =>
  base64(texto).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const quebrar = (b64: string) => b64.match(/.{1,76}/g) ?? [];

const parte = (tipo: string, texto: string) => [
  `Content-Type: ${tipo}; charset=UTF-8`,
  'Content-Transfer-Encoding: base64',
  '',
  ...quebrar(base64(texto.replace(/\r?\n/g, '\r\n'))),
];

/**
 * A mensagem no formato da internet (RFC 5322), com acentos no assunto e no corpo. Com `html`:
 * texto e HTML juntos (o programa de e-mail mostra o que souber) e as imagens em linha (`cid:`).
 */
export function mensagemMime(
  para: string,
  assunto: string,
  corpo: string,
  html?: HtmlPronto,
): string {
  // Um endereço com quebra de linha viraria cabeçalho novo (um "Bcc:" escondido, por exemplo).
  // Os cadastros novos já conferem o e-mail; os que vieram do app antigo, não.
  if (!emailValido(para)) throw new Error(ENDERECO_INVALIDO);
  const cabecalho = [
    `To: ${para.trim()}`,
    `Subject: =?UTF-8?B?${base64(assunto)}?=`,
    'MIME-Version: 1.0',
  ];
  if (!html) return [...cabecalho, ...parte('text/plain', corpo)].join('\r\n');
  const alt = `alt-${crypto.randomUUID()}`;
  const rel = `rel-${crypto.randomUUID()}`;
  return [
    ...cabecalho,
    `Content-Type: multipart/related; boundary="${rel}"`,
    '',
    `--${rel}`,
    `Content-Type: multipart/alternative; boundary="${alt}"`,
    '',
    `--${alt}`,
    ...parte('text/plain', corpo),
    `--${alt}`,
    ...parte('text/html', html.html),
    `--${alt}--`,
    ...html.anexos.flatMap((a) => [
      `--${rel}`,
      `Content-Type: ${a.mime}`,
      'Content-Transfer-Encoding: base64',
      `Content-ID: <${a.cid}>`,
      `Content-Disposition: inline; filename="${a.cid.split('@')[0]}.${a.mime.split('/')[1] ?? 'img'}"`,
      '',
      ...quebrar(a.base64),
    ]),
    `--${rel}--`,
  ].join('\r\n');
}

/** O motivo da recusa, em português, para a psicóloga saber o que fazer. */
async function motivo(r: Response, provedor: Acesso['provedor']): Promise<string> {
  const texto = await r.text().catch(() => '');
  if (r.status === 401) return 'O acesso à conta venceu. Toque em enviar de novo para entrar.';
  if (r.status === 403 && /has not been used|is disabled|SERVICE_DISABLED/i.test(texto))
    return 'A Gmail API não está ativada no projeto do Google Cloud do Psixia.';
  if (r.status === 429 || /quota|limit/i.test(texto))
    return provedor === 'google'
      ? 'O Gmail chegou ao limite de envios de hoje. Continue amanhã.'
      : 'O Outlook chegou ao limite de envios. Continue mais tarde.';
  return `${provedor === 'google' ? 'O Gmail' : 'O Outlook'} recusou (${r.status}).`;
}

/** Envia UM e-mail. Lança `Error` com o motivo em português quando não dá. */
export async function enviarEmail(
  acesso: Acesso,
  para: string,
  assunto: string,
  corpo: string,
  html?: HtmlPronto,
): Promise<void> {
  if (!emailValido(para)) throw new Error(ENDERECO_INVALIDO);
  const r =
    acesso.provedor === 'google'
      ? await contarBusca()(GMAIL, {
          method: 'POST',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${acesso.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: base64url(mensagemMime(para, assunto, corpo, html)) }),
        })
      : await contarBusca()(GRAPH, {
          method: 'POST',
          cache: 'no-store',
          headers: { Authorization: `Bearer ${acesso.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              subject: assunto,
              body: html
                ? { contentType: 'HTML', content: html.html }
                : { contentType: 'Text', content: corpo },
              toRecipients: [{ emailAddress: { address: para.trim() } }],
              ...(html?.anexos.length
                ? {
                    attachments: html.anexos.map((a) => ({
                      '@odata.type': '#microsoft.graph.fileAttachment',
                      name: a.cid.split('@')[0],
                      contentType: a.mime,
                      contentBytes: a.base64,
                      contentId: a.cid,
                      isInline: true,
                    })),
                  }
                : {}),
            },
            saveToSentItems: true,
          }),
        });
  if (!r.ok) throw new Error(await motivo(r, acesso.provedor));
}
