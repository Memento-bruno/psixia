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

/** Amanhã de uma data `AAAA-MM-DD` (sem depender do fuso). */
function diaSeguinte(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  const x = new Date(Date.UTC(a ?? 0, (m ?? 1) - 1, (d ?? 1) + 1));
  return x.toISOString().slice(0, 10);
}

/** `hoje`, `amanhã, terça-feira, 03/11` ou `quinta-feira, 05/11`. */
export function quandoSessao(data: string, hoje: string): string {
  if (data === hoje) return 'hoje';
  if (data === diaSeguinte(hoje)) return `amanhã, ${diaPorExtenso(data)}`;
  return diaPorExtenso(data);
}

/**
 * "Lembrar no WhatsApp" de uma sessão marcada (pedido do Bruno, 06/11): só o dia, a hora e, na
 * online, o link. Nada clínico, porque outra pessoa pode ver a mensagem.
 */
export function lembreteSessao(a: {
  paciente: string;
  data: string;
  hora: string | null;
  link: string | null;
  profissional?: string | null;
  hoje: string;
}): string {
  const hora = a.hora?.slice(0, 5);
  const linhas = [
    `Olá, ${primeiroNome(a.paciente)}! Passando para lembrar da nossa sessão ${quandoSessao(a.data, a.hoje)}${hora ? `, às ${hora}` : ''}.`,
  ];
  if (a.link) linhas.push(`Link da chamada: ${a.link}`);
  linhas.push('Se precisar remarcar, me avise o quanto antes.');
  if (a.profissional?.trim()) linhas.push('', a.profissional.trim());
  return linhas.join('\n');
}

/** Paciente sem sessão marcada: o convite para combinar a próxima. */
export function conviteProxima(paciente: string, profissional?: string | null): string {
  const linhas = [
    `Olá, ${primeiroNome(paciente)}! Tudo bem? Ainda não temos o nosso próximo encontro marcado. Quer que eu reserve um horário para você?`,
  ];
  if (profissional?.trim()) linhas.push('', profissional.trim());
  return linhas.join('\n');
}
