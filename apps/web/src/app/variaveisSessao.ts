// As variáveis de sessão: uma lista só, usada nas campanhas, nos e-mails, no WhatsApp automático e
// nos modelos de documento. Cada chave aparece no texto entre chaves ({proxima_sessao}) e vira um
// dado do paciente no envio. Tudo puro (sem banco, sem tela) para testar.
import {
  codigoPix,
  dataBr,
  formatarReais,
  type RecebedorPix,
  situacaoFinanceira,
} from '@psixia/core';
import type { SessaoResumo } from '../banco/consultas';
import { diasEntre, somarDias, veio } from './analises';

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
  {
    chave: 'proxima_sessao_dia',
    rotulo: 'Dia da semana da próxima sessão',
    exemplo: 'quinta-feira',
  },
  { chave: 'dias_ate_proxima', rotulo: 'Dias até a próxima sessão', exemplo: '2' },
  {
    chave: 'proximas_sessoes',
    rotulo: 'As próximas 3 sessões marcadas',
    exemplo: '05/11, 12/11 e 19/11',
  },
  { chave: 'sessoes_marcadas', rotulo: 'Quantas sessões estão marcadas', exemplo: '3' },
  { chave: 'ultima_sessao_dia', rotulo: 'Dia da semana da última sessão', exemplo: 'quinta-feira' },
  { chave: 'ultima_sessao_hora', rotulo: 'Horário da última sessão', exemplo: '14:00' },
  { chave: 'primeira_sessao', rotulo: 'Data da primeira sessão', exemplo: '12/03/2026' },
  { chave: 'tempo_em_terapia', rotulo: 'Há quanto tempo estão em terapia', exemplo: '7 meses' },
  { chave: 'sessoes_no_mes', rotulo: 'Sessões feitas neste mês', exemplo: '3' },
  { chave: 'sessoes_30_dias', rotulo: 'Sessões feitas nos últimos 30 dias', exemplo: '4' },
  { chave: 'total_faltas', rotulo: 'Quantas vezes faltou', exemplo: '1' },
  { chave: 'valor_ultima_sessao', rotulo: 'Valor da última sessão', exemplo: 'R$ 150,00' },
  { chave: 'valor_total_pago', rotulo: 'Total já pago', exemplo: 'R$ 2.400,00' },
  {
    chave: 'pendente_desde',
    rotulo: 'Data da sessão em aberto mais antiga',
    exemplo: '22/10/2026',
  },
  { chave: 'hoje', rotulo: 'Data de hoje', exemplo: '03/11/2026' },
  { chave: 'dia_da_semana_hoje', rotulo: 'Dia da semana de hoje', exemplo: 'terça-feira' },
  { chave: 'mes_atual', rotulo: 'Mês atual', exemplo: 'novembro' },
  { chave: 'ano_atual', rotulo: 'Ano atual', exemplo: '2026' },
  { chave: 'nome_completo', rotulo: 'Nome completo do paciente', exemplo: 'Maria Souza Lima' },
  { chave: 'idade', rotulo: 'Idade do paciente', exemplo: '36' },
  { chave: 'email_paciente', rotulo: 'E-mail do paciente', exemplo: 'maria@exemplo.com' },
  { chave: 'celular_paciente', rotulo: 'Celular do paciente', exemplo: '(11) 99999-0000' },
  { chave: 'codigo_paciente', rotulo: 'Código do paciente', exemplo: 'P0001' },
  // Grupo F (06/11): a página de agendamento da psicóloga (Configurações › Google Agenda e Outlook).
  {
    chave: 'link_agendamento',
    rotulo: 'Link para o paciente marcar horário',
    exemplo: 'https://calendar.app.google/exemplo',
  },
  {
    // Grupo fiscal (06/11): o Pix copia e cola do valor em aberto (sem valor, se não houver).
    // Vazio enquanto a chave Pix não estiver em Configurações › Dados profissionais.
    chave: 'pix',
    rotulo: 'Pix copia e cola do valor em aberto',
    exemplo:
      '00020126360014br.gov.bcb.pix0114+55119999900005204000053039865406300.005802BR5911Maria Souza6009Sao Paulo62070503***6304E1DF',
  },
];

export const CHAVES_SESSAO = VARIAVEIS_SESSAO.map((v) => v.chave);

export const EXEMPLO_SESSAO: Record<string, string> = Object.fromEntries(
  VARIAVEIS_SESSAO.map((v) => [v.chave, v.exemplo]),
);

const NOMES_MES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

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
  pix?: RecebedorPix | null,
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
  const primeira = feitas[0];
  const mes = hoje.slice(0, 7);
  const antigaAberta = abertas.map((x) => x.data).sort()[0];
  const meses = primeira
    ? Math.max(
        0,
        (+hoje.slice(0, 4) - +primeira.data.slice(0, 4)) * 12 +
          (+hoje.slice(5, 7) - +primeira.data.slice(5, 7)) -
          (+hoje.slice(8, 10) < +primeira.data.slice(8, 10) ? 1 : 0),
      )
    : 0;
  const tempo = !primeira
    ? 'ainda não começaram'
    : meses < 1
      ? 'menos de 1 mês'
      : meses < 12
        ? `${meses} ${meses === 1 ? 'mês' : 'meses'}`
        : `${Math.floor(meses / 12)} ${Math.floor(meses / 12) === 1 ? 'ano' : 'anos'}${meses % 12 ? ` e ${meses % 12} ${meses % 12 === 1 ? 'mês' : 'meses'}` : ''}`;
  const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const listaDatas = proximas.slice(0, 3).map((x) => dm(x.data));
  const unir =
    listaDatas.length > 1
      ? `${listaDatas.slice(0, -1).join(', ')} e ${listaDatas.at(-1)}`
      : (listaDatas[0] ?? 'a combinar');
  const ate = (iso: string) => (+hoje.slice(0, 4) > +iso.slice(0, 4) ? 0 : diasEntre(hoje, iso));
  const pagas = comData.filter((x) => x.paga === true);
  const pendente = abertas.reduce((t, x) => t + (x.valor_centavos ?? 0), 0);
  let codigo = '';
  if (pix)
    try {
      codigo = codigoPix(pix, { valorCentavos: pendente > 0 ? pendente : null });
    } catch {
      codigo = '';
    }
  return {
    pix: codigo,
    proxima_sessao: prox
      ? `${diaDaSemana(prox.data)}, ${dm(prox.data)}${hora ? ` às ${hora}` : ''}`
      : 'a combinar',
    proxima_sessao_data: prox ? dataBr(prox.data) : 'a combinar',
    proxima_sessao_hora: hora || (prox ? 'o horário combinado' : 'a combinar'),
    proxima_sessao_dia: prox ? diaDaSemana(prox.data) : 'a combinar',
    dias_ate_proxima: prox ? String(Math.max(0, ate(prox.data))) : '',
    proximas_sessoes: unir,
    sessoes_marcadas: String(proximas.length),
    ultima_sessao: ult ? dataBr(ult.data) : 'ainda não houve',
    ultima_sessao_dia: ult ? diaDaSemana(ult.data) : '',
    ultima_sessao_hora: ult?.hora_inicio?.slice(0, 5) ?? '',
    dias_desde_ultima: ult ? String(Math.max(0, diasEntre(ult.data, hoje))) : '',
    primeira_sessao: primeira ? dataBr(primeira.data) : 'ainda não houve',
    tempo_em_terapia: tempo,
    total_sessoes: String(feitas.length),
    sessoes_no_mes: String(feitas.filter((x) => x.data.startsWith(mes)).length),
    sessoes_30_dias: String(feitas.filter((x) => x.data >= somarDias(hoje, -30)).length),
    total_faltas: String(comData.filter((x) => x.data <= hoje && x.presenca === 'falta').length),
    sessoes_pendentes: String(abertas.length),
    valor_pendente: formatarReais(pendente),
    pendente_desde: antigaAberta ? dataBr(antigaAberta) : '',
    valor_ultima_sessao: ult?.valor_centavos != null ? formatarReais(ult.valor_centavos) : '',
    valor_total_pago: formatarReais(pagas.reduce((t, x) => t + (x.valor_centavos ?? 0), 0)),
    hoje: dataBr(hoje),
    dia_da_semana_hoje: diaDaSemana(hoje),
    mes_atual: NOMES_MES[+hoje.slice(5, 7) - 1] ?? '',
    ano_atual: hoje.slice(0, 4),
  };
}

/** Os dados do próprio paciente que as mensagens podem citar (a idade só com nascimento confirmado). */
export function valoresDoPaciente(
  p: {
    nome: string;
    codigo?: string;
    nascimento?: string | null;
    celular?: string | null;
    email?: string | null;
  },
  hoje: string,
): Record<string, string> {
  const n = p.nascimento;
  let idade = '';
  if (n) {
    const a = +hoje.slice(0, 4) - +n.slice(0, 4);
    idade = String(hoje.slice(5) < n.slice(5) ? a - 1 : a);
  }
  const cel = (p.celular ?? '').replace(/^\+55/, '').replace(/\D/g, '');
  const celular =
    cel.length === 11
      ? `(${cel.slice(0, 2)}) ${cel.slice(2, 7)}-${cel.slice(7)}`
      : cel.length === 10
        ? `(${cel.slice(0, 2)}) ${cel.slice(2, 6)}-${cel.slice(6)}`
        : (p.celular ?? '');
  return {
    nome_completo: p.nome.trim(),
    idade,
    email_paciente: p.email ?? '',
    celular_paciente: celular,
    codigo_paciente: p.codigo ?? '',
  };
}

/** Os dados do consultório que as mensagens podem citar (Grupo F, 06/11). */
export function valoresDoConsultorio(p: {
  linkAgendamento?: string | null;
}): Record<string, string> {
  return { link_agendamento: p.linkAgendamento?.trim() ?? '' };
}

/** Troca cada `{chave}` conhecida pelo valor; o que não for variável de sessão fica como está. */
export function aplicarVariaveisSessao(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{(\w+)\}/g, (todo, c: string) =>
    CHAVES_SESSAO.includes(c) ? (valores[c] ?? '') : todo,
  );
}
