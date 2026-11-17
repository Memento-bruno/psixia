// Peças da agenda pública (ADR 0028) que o app e o Worker da agenda usam iguais: o apelido, a frase
// que o app assina para publicar e as variáveis do modelo da mensagem do WhatsApp. Sem dependências
// (o Worker importa este arquivo direto).

/** 3 a 40: letras minúsculas sem acento, números e hífen no meio. */
const APELIDO = /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$/;

/** Nomes que não podem ser apelido: rotas do site, nomes do produto, serviços e palavras enganosas. */
export const APELIDOS_RESERVADOS = new Set([
  'admin',
  'administracao',
  'agenda',
  'agendas',
  'ajuda',
  'api',
  'app',
  'assets',
  'cadastro',
  'contato',
  'cvv',
  'emergencia',
  'entrar',
  'favicon',
  'login',
  'manifesto',
  'oficial',
  'paciente',
  'pacientes',
  'privacidade',
  'psicologa',
  'psicologo',
  'psicologia',
  'psixia',
  'solaf',
  'psieasy',
  'robots',
  'sair',
  'samu',
  'sitemap',
  'sobre',
  'static',
  'suporte',
  'termos',
  'www',
]);

export function apelidoValido(apelido: string): boolean {
  return APELIDO.test(apelido) && !APELIDOS_RESERVADOS.has(apelido);
}

/** "Ana Souza Lima" → `ana-souza-lima` (sugestão; a psicóloga pode trocar). */
export function sugerirApelido(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
}

// ---------------------------------------------------------------------------------------------
// Assinatura da publicação (Ed25519)

export const PREFIXO_ASSINATURA = 'PSIXIA-AGENDA-1';
/** Relógio do celular pode estar errado: aceita 10 min para cada lado. */
export const FOLGA_RELOGIO_MS = 10 * 60_000;

export async function resumoHex(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A frase assinada: ação, apelido, hora e o resumo do corpo. */
export async function fraseAssinada(
  acao: string,
  apelido: string,
  ts: number,
  corpo: string,
): Promise<string> {
  return `${PREFIXO_ASSINATURA}\n${acao}\n${apelido}\n${ts}\n${await resumoHex(corpo)}`;
}

const DE64 = (s: string) => s.replace(/-/g, '+').replace(/_/g, '/');
export const deBase64Url = (s: string) => Uint8Array.from(atob(DE64(s)), (c) => c.charCodeAt(0));
export const paraBase64Url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** As variáveis do modelo da mensagem do WhatsApp (nada além disso: nem CPF, nem e-mail, nem valor). */
export const VARIAVEIS_MODELO = ['{nome}', '{dia}', '{hora}'] as const;

export const MODELO_PADRAO = 'Olá! Sou {nome}. Gostaria de reservar o horário de {dia}, às {hora}.';
