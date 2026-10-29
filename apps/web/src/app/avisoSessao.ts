// O aviso da sessão online para o paciente (pedido do Bruno, 2026-10-29). Nada sai sozinho: o
// WhatsApp abre no aparelho da psicóloga com a mensagem escrita e ela decide se manda; o e-mail é o
// convite do Google Agenda, só quando ela marca a caixa na sessão.

const DIAS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

/** `2026-10-30` → `quinta-feira, 30/10`. */
export function diaPorExtenso(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  if (!a || !m || !d) return iso;
  return `${DIAS[new Date(a, m - 1, d).getDay()]}, ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** "Ana Beatriz Lopes" → "Ana". */
export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? '';

export function mensagemSessao(a: {
  paciente: string;
  data: string;
  hora: string | null;
  link: string | null;
  profissional?: string | null;
}): string {
  const quando = `${diaPorExtenso(a.data)}${a.hora ? ` às ${a.hora}` : ''}`;
  const linhas = [
    `Olá, ${primeiroNome(a.paciente)}! Sua sessão online está marcada para ${quando}.`,
    a.link ? `Link da chamada: ${a.link}` : 'Envio o link da chamada antes do horário.',
  ];
  if (a.profissional?.trim()) linhas.push(a.profissional.trim());
  return linhas.join('\n');
}
