// E-mail das campanhas (pedido do Bruno, 30/10): sai pela conta Google (Gmail) ou Outlook da
// psicóloga, de graça e sem servidor nosso. Um e-mail por paciente, só com o endereço dele: nunca
// uma lista de pacientes no mesmo e-mail (um veria o endereço do outro).
import type { Acesso } from './conta';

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

/** A mensagem no formato da internet (RFC 5322), com acentos no assunto e no corpo. */
export function mensagemMime(para: string, assunto: string, corpo: string): string {
  const linhas = base64(corpo.replace(/\r?\n/g, '\r\n')).match(/.{1,76}/g) ?? [];
  return [
    `To: ${para.trim()}`,
    `Subject: =?UTF-8?B?${base64(assunto)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...linhas,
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
): Promise<void> {
  const r =
    acesso.provedor === 'google'
      ? await fetch(GMAIL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${acesso.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ raw: base64url(mensagemMime(para, assunto, corpo)) }),
        })
      : await fetch(GRAPH, {
          method: 'POST',
          headers: { Authorization: `Bearer ${acesso.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              subject: assunto,
              body: { contentType: 'Text', content: corpo },
              toRecipients: [{ emailAddress: { address: para.trim() } }],
            },
            saveToSentItems: true,
          }),
        });
  if (!r.ok) throw new Error(await motivo(r, acesso.provedor));
}
