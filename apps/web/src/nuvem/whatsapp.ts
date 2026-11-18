// Envio pela API oficial do WhatsApp (Meta), direto do aparelho para a Meta, com a conta da
// psicóloga: nenhum servidor nosso no meio e nada pago ao Psixia.
import type { ConfigWhatsApp, ModeloMeta } from '../app/whatsappApi';

const GRAPH = 'https://graph.facebook.com/v21.0';

/** O número no formato da Meta: só dígitos, com o código do país (`+5511...` vira `5511...`). */
export const numeroMeta = (e164: string) => e164.replace(/\D/g, '');

/** O motivo da recusa, em português, para ela saber o que fazer. */
function motivo(status: number, erro: { code?: number; message?: string } | undefined): string {
  const c = erro?.code;
  if (status === 401 || c === 190)
    return 'O token da Meta venceu ou está errado. Gere outro e cole em WhatsApp automático.';
  if (c === 132001)
    return 'A Meta não achou esse modelo (nome ou idioma diferente, ou ainda não aprovado).';
  if (c === 132000)
    return 'O número de lacunas do modelo na Meta não bate com o texto da campanha.';
  if (c === 131026) return 'Este número não tem WhatsApp ou não pode receber a mensagem.';
  if (c === 131049 || c === 131050)
    return 'A Meta segurou a mensagem para não cansar o paciente (limite de marketing).';
  if (c === 130472) return 'O paciente participa de um teste da Meta e não recebe marketing agora.';
  if (c === 131056 || c === 130429 || status === 429)
    return 'Muitas mensagens em pouco tempo. Espere um pouco e continue.';
  if (c === 131042)
    return 'Há um problema de pagamento na conta da Meta. Confira a forma de pagamento.';
  if (c === 100 || status === 400) return `A Meta recusou: ${erro?.message ?? 'dados inválidos'}.`;
  return `A Meta recusou (${status}${c ? `, código ${c}` : ''}).`;
}

/** Envia UM modelo aprovado. Lança `Error` com o motivo em português quando não dá. */
export async function enviarModeloWhatsApp(
  config: ConfigWhatsApp,
  para: string,
  modelo: ModeloMeta,
  lacunas: readonly string[],
): Promise<void> {
  let r: Response;
  try {
    r = await fetch(`${GRAPH}/${config.numeroId.trim()}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: numeroMeta(para),
        type: 'template',
        template: {
          name: modelo.nome.trim(),
          language: { code: modelo.idioma || 'pt_BR' },
          ...(lacunas.length
            ? {
                components: [
                  { type: 'body', parameters: lacunas.map((text) => ({ type: 'text', text })) },
                ],
              }
            : {}),
        },
      }),
    });
  } catch {
    throw new Error('Sem conexão com a Meta. Confira a internet e tente de novo.');
  }
  if (!r.ok) {
    const corpo = (await r.json().catch(() => ({}))) as {
      error?: { code?: number; message?: string };
    };
    throw new Error(motivo(r.status, corpo.error));
  }
}
