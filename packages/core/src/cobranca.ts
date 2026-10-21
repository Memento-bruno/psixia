// Mensagem de cobrança pelo WhatsApp (mapa do legado §7.2), com as contas de `financeiro.ts`.
import { dataBr } from './datas';
import { formatarReais } from './dinheiro';
import {
  REGRAS_PADRAO,
  type RegrasFinanceiras,
  type SessaoFinanceira,
  situacaoFinanceira,
} from './financeiro';

export type SessaoCobravel = SessaoFinanceira & { data: string | null };

/** Sessões que entram na cobrança, por data. */
export function sessoesACobrar<T extends SessaoCobravel>(
  sessoes: readonly T[],
  regras: RegrasFinanceiras = REGRAS_PADRAO,
): T[] {
  return sessoes
    .filter((s) => situacaoFinanceira(s, regras) === 'a_receber')
    .sort((a, b) => (a.data ?? '').localeCompare(b.data ?? ''));
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? '';
}

/** Texto do lembrete, no singular ou no plural. `null` quando não há nada a cobrar. */
export function mensagemCobranca(
  nomePaciente: string,
  sessoes: readonly SessaoCobravel[],
  regras: RegrasFinanceiras = REGRAS_PADRAO,
): string | null {
  const pendentes = sessoesACobrar(sessoes, regras);
  if (pendentes.length === 0) return null;
  const total = pendentes.reduce((soma, s) => soma + (s.valor_centavos ?? 0), 0);
  const datas = pendentes.map((s) => (s.data ? dataBr(s.data) : 'sem data')).join(', ');
  const um = pendentes.length === 1;
  return [
    `Olá, ${primeiroNome(nomePaciente)}!`,
    '',
    um
      ? `Este é um lembrete sobre um valor pendente referente à sessão do dia ${datas}.`
      : `Este é um lembrete sobre valores pendentes referentes às sessões dos dias ${datas}.`,
    '',
    `O total pendente é de ${formatarReais(total)}.`,
  ].join('\n');
}

/** Link `wa.me` para um celular em E.164 (`+5511999999999`). */
export function linkWhatsApp(celularE164: string, texto?: string): string {
  const numero = celularE164.replace(/\D/g, '');
  return `https://wa.me/${numero}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
}
