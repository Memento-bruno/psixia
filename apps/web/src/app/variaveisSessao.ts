// As variáveis de sessão: uma lista só, usada nas campanhas, nos e-mails, no WhatsApp automático e
// nos modelos de documento. Cada chave aparece no texto entre chaves ({proxima_sessao}) e vira um
// dado do paciente no envio. Tudo puro (sem banco, sem tela) para testar.
import { dataBr, formatarReais, situacaoFinanceira } from '@psixia/core';
import type { SessaoResumo } from '../banco/consultas';
import { diasEntre, veio } from './analises';

export type VariavelSessao = {
  /** Sem chaves nem acentos: `proxima_sessao` (no texto, `{proxima_sessao}`). */
  chave: string;
  rotulo: string;
  /** O valor na prévia, com paciente inventado. */
  exemplo: string;
};

export const VARIAVEIS_SESSAO: readonly VariavelSessao[] = [
  {
    chave: 'proxima_sessao',
    rotulo: 'Próxima sessão (dia e hora)',
    exemplo: 'quinta-feira, 05/11 às 14:00',
  },
  { chave: 'proxima_sessao_data', rotulo: 'Data da próxima sessão', exemplo: '05/11/2026' },
  { chave: 'proxima_sessao_hora', rotulo: 'Horário da próxima sessão', exemplo: '14:00' },
  { chave: 'ultima_sessao', rotulo: 'Data da última sessão', exemplo: '29/10/2026' },
  { chave: 'dias_desde_ultima', rotulo: 'Dias desde a última sessão', exemplo: '5' },
  { chave: 'total_sessoes', rotulo: 'Quantas sessões já fizeram', exemplo: '18' },
  { chave: 'sessoes_pendentes', rotulo: 'Sessões com pagamento em aberto', exemplo: '2' },
  { chave: 'valor_pendente', rotulo: 'Valor em aberto', exemplo: 'R$ 300,00' },
];

export const CHAVES_SESSAO = VARIAVEIS_SESSAO.map((v) => v.chave);

export const EXEMPLO_SESSAO: Record<string, string> = Object.fromEntries(
  VARIAVEIS_SESSAO.map((v) => [v.chave, v.exemplo]),
);

const DIAS_SEMANA = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];
const diaDaSemana = (iso: string) =>
  DIAS_SEMANA[
    new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))).getUTCDay()
  ] ?? '';

type Datada = SessaoResumo & { data: string };

/**
 * Os valores das variáveis de sessão de um paciente em `hoje` (`AAAA-MM-DD`). Sem dado, o texto
 * continua legível: próxima sessão vira "a combinar" e a última, "ainda não houve"; os números
 * ficam 0 e os dias desde a última, vazios.
 */
export function valoresDeSessao(
  sessoes: readonly SessaoResumo[],
  hoje: string,
): Record<string, string> {
  const comData = sessoes.filter((s): s is Datada => !!s.data);
  const proximas = comData
    .filter((s) => s.data > hoje || (s.data === hoje && s.presenca === null))
    .sort((a, b) =>
      `${a.data}${a.hora_inicio ?? ''}`.localeCompare(`${b.data}${b.hora_inicio ?? ''}`),
    );
  const feitas = comData
    .filter((s) => (s.data < hoje && veio(s)) || (s.data === hoje && s.presenca === 'presente'))
    .sort((a, b) => a.data.localeCompare(b.data));
  const abertas = comData.filter((s) => s.data <= hoje && situacaoFinanceira(s) === 'a_receber');
  const prox = proximas[0];
  const ult = feitas.at(-1);
  const hora = prox?.hora_inicio?.slice(0, 5) ?? '';
  return {
    proxima_sessao: prox
      ? `${diaDaSemana(prox.data)}, ${prox.data.slice(8, 10)}/${prox.data.slice(5, 7)}${hora ? ` às ${hora}` : ''}`
      : 'a combinar',
    proxima_sessao_data: prox ? dataBr(prox.data) : 'a combinar',
    proxima_sessao_hora: hora || (prox ? 'o horário combinado' : 'a combinar'),
    ultima_sessao: ult ? dataBr(ult.data) : 'ainda não houve',
    dias_desde_ultima: ult ? String(Math.max(0, diasEntre(ult.data, hoje))) : '',
    total_sessoes: String(feitas.length),
    sessoes_pendentes: String(abertas.length),
    valor_pendente: formatarReais(abertas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0)),
  };
}

/** Troca cada `{chave}` conhecida pelo valor; o que não for variável de sessão fica como está. */
export function aplicarVariaveisSessao(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (todo, c: string) =>
    CHAVES_SESSAO.includes(c) ? (valores[c] ?? '') : todo,
  );
}
