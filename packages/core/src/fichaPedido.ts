// A ficha do pedido de horário da agenda pública (ADR 0028, item 4): a mesma ficha essencial do
// cadastro rápido (PR #163: nome, CPF, e-mail e celular). Para menor de 18 anos, os quatro campos
// são do responsável, mais o nome e o nascimento do menor. Usada igual pela página pública (que
// confere e sela) e pelo app (que abre e confere de novo). Sem dependências além da validação.
import {
  cpfValido,
  digitos,
  emailSeguro,
  LIMITES,
  nomeValido,
  normalizarCelular,
  telefoneValido,
} from './validacao';

export type FichaPedido = {
  v: 1;
  /** Id aleatório do envio (o mesmo que vai em claro ao servidor, para não repetir). */
  envio: string;
  /** Quando foi preenchida (ISO, relógio do visitante). */
  em: string;
  /** Qual link trouxe (id curto; o nome do link fica só no app). */
  link: string;
  /** O horário pedido, em Brasília. */
  horario: { data: string; min: number; duracao: number };
  para: 'si' | 'menor';
  /** Quem pede: o próprio paciente ou o responsável pelo menor. */
  pessoa: { nome: string; cpf: string; email: string; celular: string };
  menor: { nome: string; nascimento: string } | null;
  /** O texto exato do consentimento que a pessoa marcou. */
  consentimento: string;
  /** Aceitou receber contato futuro sobre horários (opcional, caixa separada). */
  contatoFuturo: boolean;
  /** Prazo de guarda, em meses, prometido no consentimento (se não virar atendimento). */
  guardaMeses?: number;
};

export type EntradaFicha = {
  para: 'si' | 'menor';
  nome: string;
  cpf: string;
  email: string;
  celular: string;
  menorNome?: string;
  menorNascimento?: string;
  consentiu: boolean;
};

/** Quanto tempo o pedido que não vira atendimento fica guardado no app (padrão; ela pode mudar). */
export const GUARDA_PEDIDO_MESES_PADRAO = 6;
export const GUARDA_PEDIDO_MESES_OPCOES = [3, 6, 12] as const;

/** Prazo de guarda aceito (1 a 24 meses); fora disso, o padrão. */
export const guardaMesesValida = (n: unknown): number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 24
    ? (n as number)
    : GUARDA_PEDIDO_MESES_PADRAO;

/** O consentimento (LGPD e Código de Ética): quem recebe, para quê e por quanto tempo. */
export const textoConsentimento = (a: {
  nome: string;
  titulo: string;
  crp: string;
  guardaMeses?: number | undefined;
}) => {
  const meses = guardaMesesValida(a.guardaMeses);
  return `Autorizo que ${a.nome}, ${a.titulo.toLowerCase()} (CRP ${a.crp}), receba estes dados para combinar o atendimento e seja responsável por eles, guardando-os pelo tempo que o Conselho Federal de Psicologia exige (5 anos, se o atendimento acontecer); se não acontecer, os dados são apagados em até ${meses} ${meses === 1 ? 'mês' : 'meses'}.`;
};

const limpo = (s: string | undefined) => (s ?? '').trim().replace(/\s+/g, ' ');

/** Idade completa em anos numa data (`AAAA-MM-DD`). */
export function idadeEm(nascimento: string, hoje: string): number {
  const [a, m, d] = nascimento.split('-').map(Number) as [number, number, number];
  const [ha, hm, hd] = hoje.split('-').map(Number) as [number, number, number];
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

/** Confere a ficha. Os erros vêm por campo, todos juntos (como o cadastro rápido). */
export function conferirFicha(
  e: EntradaFicha,
  hoje: string,
):
  | { ok: true; pessoa: FichaPedido['pessoa']; menor: FichaPedido['menor'] }
  | { ok: false; erros: Record<string, string> } {
  const erros: Record<string, string> = {};
  const nome = limpo(e.nome);
  if (!nome) erros.nome = 'Digite o nome completo.';
  else if (!nomeValido(nome) || nome.split(' ').length < 2)
    erros.nome = `Digite nome e sobrenome, só com letras (até ${LIMITES.nome}).`;
  const cpf = digitos(e.cpf);
  if (!cpf) erros.cpf = 'Digite o CPF.';
  else if (!cpfValido(cpf)) erros.cpf = 'Este CPF não existe. Confira os números.';
  const email = e.email.trim();
  if (!email) erros.email = 'Digite o e-mail.';
  else if (!emailSeguro(email)) erros.email = 'Confira o e-mail. Ex.: nome@exemplo.com';
  const celular = normalizarCelular(e.celular);
  if (!e.celular.trim()) erros.celular = 'Digite o celular com DDD.';
  else if (!telefoneValido(e.celular) || !celular)
    erros.celular = 'Confira o celular. Ex.: (11) 98888-7777';
  let menor: FichaPedido['menor'] = null;
  if (e.para === 'menor') {
    const mn = limpo(e.menorNome);
    if (!mn) erros.menorNome = 'Digite o nome de quem vai ser atendido.';
    else if (!nomeValido(mn) || mn.split(' ').length < 2)
      erros.menorNome = 'Digite nome e sobrenome, só com letras.';
    const nasc = (e.menorNascimento ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nasc)) erros.menorNascimento = 'Digite a data de nascimento.';
    else if (nasc > hoje) erros.menorNascimento = 'O nascimento não pode ser depois de hoje.';
    else if (idadeEm(nasc, hoje) >= 18)
      erros.menorNascimento = 'Tem 18 anos ou mais: escolha "Para mim" e preencha os dados dele.';
    menor = { nome: mn, nascimento: nasc };
  }
  if (!e.consentiu) erros.consentiu = 'Para pedir o horário, marque a autorização.';
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, pessoa: { nome, cpf, email, celular: celular as string }, menor };
}

const DIAS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

/** "terça-feira, 24/11". */
export function diaPorExtensoPedido(data: string): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const dia = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
  return `${DIAS[dia]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

/** "9h", "9h30", "20h". */
export const horaFalada = (min: number) =>
  `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;

/**
 * A mensagem pronta do WhatsApp, com o modelo dela. Só nome, dia e hora: nunca CPF, e-mail ou
 * valor. `{nome}` é o primeiro nome de quem pede (o responsável, no caso de menor).
 */
export function mensagemDoPedido(modelo: string, nome: string, data: string, min: number): string {
  const primeiro = nome.trim().split(/\s+/)[0] ?? '';
  return modelo
    .replaceAll('{nome}', primeiro)
    .replaceAll('{dia}', diaPorExtensoPedido(data))
    .replaceAll('{hora}', horaFalada(min));
}

/** O link do WhatsApp (`wa.me`) com a mensagem pronta. `numero`: `55…` só com números. */
export const linkWhatsAppPedido = (numero: string, texto: string) =>
  `https://wa.me/${digitos(numero)}?text=${encodeURIComponent(texto)}`;

// ─── Reserva automática (fase 7) ────────────────────────────────────────────────────────────

/** O que vai selado na reserva e no cancelamento feitos pelo paciente logado. */
export type PacoteReserva =
  | {
      v: 1;
      tipo: 'reserva';
      envio: string;
      em: string;
      horario: { data: string; min: number; duracao: number };
    }
  | { v: 1; tipo: 'cancelamento'; reserva: string; em: string };

/** O código embaralhado da conta do paciente nesta agenda (HMAC em base64url). */
export const CODIGO_CONTA = /^[A-Za-z0-9_-]{43}$/;

/** `AAAAMMDDTHHMMSS` do horário de parede de Brasília, mais `min` minutos. */
function carimbo(data: string, min: number): string {
  const [a, m, d] = data.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(a, m - 1, d, 0, min));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}T${p(t.getUTCHours())}${p(t.getUTCMinutes())}00`;
}

/** "Adicionar ao Google Agenda" (link de modelo do Google: não pede permissão nenhuma). */
export function linkGoogleAgenda(titulo: string, data: string, min: number, duracao: number) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: titulo,
    dates: `${carimbo(data, min)}/${carimbo(data, min + duracao)}`,
    ctz: 'America/Sao_Paulo',
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** O arquivo de calendário (.ics) do horário reservado, em UTC (Brasília é UTC-3 o ano todo). */
export function arquivoIcs(
  id: string,
  titulo: string,
  data: string,
  min: number,
  duracao: number,
  agora = new Date(),
): string {
  const utc = (m: number) => `${carimbo(data, m + 180)}Z`;
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, ' ');
  const criado = `${agora.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Psixia//Agenda publica//PT-BR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${id}@agenda.psixia`,
    `DTSTAMP:${criado}`,
    `DTSTART:${utc(min)}`,
    `DTEND:${utc(min + duracao)}`,
    `SUMMARY:${esc(titulo)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
