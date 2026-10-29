// Links que abrem o WhatsApp ou o e-mail da psicóloga com a mensagem já escrita. Nada é enviado
// pelo app: ela revisa e decide se manda (sem API paga de WhatsApp, sem servidor de e-mail).

/** `https://wa.me/5511999999999?text=…` a partir do celular normalizado (`+5511999999999`). */
export function linkWhatsApp(celularE164: string, texto: string): string {
  return `https://wa.me/${celularE164.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;
}

/** `mailto:` para UM destinatário (nunca a lista de pacientes junta: um veria o e-mail do outro). */
export function linkEmail(email: string, assunto: string, corpo: string): string {
  return `mailto:${email.trim()}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}
