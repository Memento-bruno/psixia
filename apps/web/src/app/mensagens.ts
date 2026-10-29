// Mensagens ao paciente que a psicóloga envia ela mesma: o link abre o WhatsApp ou o e-mail dela
// com o texto pronto, e nada sai sem ela tocar em enviar. Gratuito (sem a API paga do WhatsApp).

/** Abre o WhatsApp com a mensagem pronta para o número (`+5511…`). */
export const linkWhatsApp = (celularE164: string, texto: string) =>
  `https://wa.me/${celularE164.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

/** Abre o programa de e-mail da psicóloga já escrito. */
export const linkEmail = (email: string, assunto: string, corpo: string) =>
  `mailto:${email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
