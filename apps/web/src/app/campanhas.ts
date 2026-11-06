// Campanhas (pedido do Bruno, 29/10): mensagens para quem está se afastando (evitar a saída) e para
// quem já parou de vir (recuperar). O app só monta a lista e o texto; quem envia é a psicóloga, um
// paciente por vez, pelo WhatsApp ou pelo e-mail dela. Tudo puro, a partir dos pacientes carregados.
//
// Cuidados que valem para toda campanha:
// - Pacientes de alta nunca entram: a alta é uma decisão clínica, não uma perda a recuperar.
// - Quem pediu para não receber fica de fora até a psicóloga incluir de novo (LGPD, direito de se
//   opor). O texto do contato com inativos já diz como pedir isso.
// - Os textos não levam nada clínico (o WhatsApp e o e-mail podem ser vistos por outra pessoa) nem
//   preço ou desconto (Código de Ética do psicólogo, art. 20).
// - Depois de um contato, o paciente sai da lista por um tempo, para não insistir.
import { formatarReais, linkHttps, type RecebedorPix, situacaoFinanceira } from '@psixia/core';
import type { PacienteLista, SessaoResumo } from '../banco/consultas';
import {
  dataDeSaida,
  diasEntre,
  riscoDeAbandono,
  somarDias,
  somarMeses,
  tempoMedioEmTerapia,
  veio,
} from './analises';
import type { EmailVisual } from './emailVisual';
import {
  aplicarVariaveisSessao,
  VARIAVEIS_SESSAO,
  valoresDeSessao,
  valoresDoConsultorio,
  valoresDoPaciente,
} from './variaveisSessao';
import type { ConfigWhatsApp, ModeloMeta } from './whatsappApi';

export type Publico =
  | 'sessao_amanha'
  | 'se_afastando'
  | 'sem_proxima'
  | 'faltou_sem_remarcar'
  | 'nao_voltou_inicio'
  | 'tempo_medio'
  | 'inativos'
  | 'inativos_antigos'
  | 'aniversariantes'
  | 'aniversario_inativos'
  | 'aniversario_terapia'
  | 'ativos'
  | 'personalizado';

export type Objetivo = 'lembrete' | 'reter' | 'recuperar' | 'relacionamento';

export const OBJETIVOS: { valor: Objetivo; nome: string }[] = [
  { valor: 'lembrete', nome: 'Lembretes' },
  { valor: 'reter', nome: 'Evitar a saída' },
  { valor: 'recuperar', nome: 'Recuperar' },
  { valor: 'relacionamento', nome: 'Relacionamento' },
];

export type Campanha = {
  id: string;
  nome: string;
  publico: Publico;
  /** Assunto do e-mail. */
  assunto: string;
  /**
   * O texto, com {nome} (primeiro nome do paciente) e {profissional}. No lembrete de sessão também
   * {data}, {horario} e {link} (o link da chamada, só na sessão online).
   */
  texto: string;
  /**
   * O e-mail com visual (30/10): sem ele, o e-mail vai só com o texto. O WhatsApp usa sempre o
   * texto.
   */
  visual?: EmailVisual;
  /** Público `personalizado` (30/10): os filtros e a escolha à mão da psicóloga. */
  filtro?: Filtro;
  /** Só no `personalizado`: em que grupo a campanha aparecia antes das categorias (31/10). */
  objetivo?: Objetivo;
  /** A categoria escolhida por ela (31/10). Sem ela, a campanha fica na categoria do objetivo. */
  categoria?: string;
  /** WhatsApp automático (31/10): o modelo aprovado na Meta que leva este texto. */
  modeloMeta?: ModeloMeta;
};

/**
 * As categorias das campanhas (pedido do Bruno, 31/10): ela cria, renomeia, reordena e apaga, e
 * recolhe as que não quer ver (fica lembrado, também no outro aparelho).
 */
export type Categoria = { id: string; nome: string; recolhida?: boolean };

/** As categorias de partida: os objetivos (mesmos ids), na mesma ordem. */
export const CATEGORIAS_PADRAO: readonly Categoria[] = [
  { id: 'lembrete', nome: 'Lembretes' },
  { id: 'reter', nome: 'Evitar a saída' },
  { id: 'recuperar', nome: 'Recuperar' },
  { id: 'relacionamento', nome: 'Relacionamento' },
];

/** O grupo das campanhas cuja categoria foi apagada. */
export const SEM_CATEGORIA: Categoria = { id: '', nome: 'Sem categoria' };

/**
 * O público montado pela psicóloga (pedido do Bruno, 30/10). Os filtros se somam (o paciente
 * precisa passar em todos); `null` ou lista vazia = não filtra. Alta nunca entra, nem escolhida à
 * mão.
 */
export type Filtro = {
  situacao: 'ativos' | 'inativos' | 'todos';
  /** Tipos de paciente (Particular, Convênio...); vazio = todos. Sem tipo conta como Particular. */
  tipos: string[];
  /** Convênios ou plataformas; vazio = todos. */
  convenios: string[];
  /** Dias desde a última sessão em que veio. */
  semVirMin: number | null;
  semVirMax: number | null;
  /** Só quem não tem sessão marcada. */
  semMarcada: boolean;
  idadeMin: number | null;
  idadeMax: number | null;
  /** Sessões em que veio, no total. */
  sessoesMin: number | null;
  sessoesMax: number | null;
  /** Pelo menos tantas faltas nos últimos 90 dias. */
  faltasMin: number | null;
  /** Faz aniversário hoje ou nos próximos N dias. */
  aniversarioDias: number | null;
  /**
   * Só quem tem sessão a receber neste mês (`2026-10`), vindo do detalhe do mês no Financeiro
   * (pedido do Bruno, 02/11). Opcional: as campanhas gravadas antes não têm.
   */
  devendoMes?: string | null;
  /** Escolhidos à mão: entram mesmo fora dos filtros. */
  incluir: string[];
  /** Tirados à mão: ficam de fora mesmo dentro dos filtros. */
  excluir: string[];
  /** Só os escolhidos à mão (ignora os filtros). */
  soEscolhidos: boolean;
};

export const FILTRO_VAZIO: Filtro = {
  situacao: 'ativos',
  tipos: [],
  convenios: [],
  semVirMin: null,
  semVirMax: null,
  semMarcada: false,
  idadeMin: null,
  idadeMax: null,
  sessoesMin: null,
  sessoesMax: null,
  faltasMin: null,
  aniversarioDias: null,
  incluir: [],
  excluir: [],
  soEscolhidos: false,
};

export type Canal = 'whatsapp' | 'email';

/** Um contato feito por uma campanha. `em`: `AAAA-MM-DD`. */
export type Contato = { paciente: string; campanha: string; canal: Canal; em: string };

export type EstadoCampanhas = {
  campanhas: Campanha[];
  contatos: Contato[];
  /** Quem pediu para não receber mensagens, com a data do pedido. */
  naoContatar: Record<string, string>;
  categorias: Categoria[];
  /** A conta da Meta para o WhatsApp automático; sem ela, só a fila grátis. */
  whatsappApi?: ConfigWhatsApp | null;
  /** Grupo F (06/11): a página de agendamento da psicóloga, para {link_agendamento}. */
  linkAgendamento?: string | null;
};

export const PUBLICOS: Record<
  Publico,
  {
    nome: string;
    descricao: string;
    objetivo: Objetivo;
    pausa: number;
  }
> = {
  sessao_amanha: {
    nome: 'Sessão amanhã',
    descricao:
      'Pacientes com sessão marcada para amanhã, com o dia, o horário e, na sessão online, o link da chamada.',
    objetivo: 'lembrete',
    // Um lembrete por sessão: no dia seguinte o paciente volta à lista se tiver outra amanhã.
    pausa: 1,
  },
  se_afastando: {
    nome: 'Se afastando',
    descricao:
      'Ativos que estão faltando, vindo menos ou há mais tempo que o costume sem vir, e sem sessão marcada.',
    objetivo: 'reter',
    pausa: 30,
  },
  sem_proxima: {
    nome: 'Sem próxima sessão',
    descricao: 'Ativos que vieram nos últimos 60 dias e ainda não têm a próxima sessão marcada.',
    objetivo: 'reter',
    pausa: 14,
  },
  faltou_sem_remarcar: {
    nome: 'Faltou e não remarcou',
    descricao:
      'Ativos cuja última sessão, nos últimos 30 dias, foi uma falta, e sem sessão marcada.',
    objetivo: 'reter',
    pausa: 14,
  },
  nao_voltou_inicio: {
    nome: 'Não voltou depois do início',
    descricao:
      'Vieram de 1 a 3 vezes, a última há mais de 10 dias (até 6 meses), e não marcaram a próxima.',
    objetivo: 'reter',
    pausa: 60,
  },
  tempo_medio: {
    nome: 'Perto do tempo médio',
    descricao:
      'Ativos que estão chegando ao tempo que, em média, os pacientes ficam em terapia antes de sair. Um convite para rever o caminho e os próximos objetivos ajuda a aumentar esse tempo.',
    objetivo: 'reter',
    pausa: 120,
  },
  inativos: {
    nome: 'Inativos',
    descricao:
      'Pararam de vir nos últimos 2 anos (os de alta não entram). Os mais recentes primeiro.',
    objetivo: 'recuperar',
    pausa: 180,
  },
  inativos_antigos: {
    nome: 'Inativos há mais tempo',
    descricao: 'Pararam de vir entre 2 e 5 anos atrás (os de alta não entram).',
    objetivo: 'recuperar',
    pausa: 365,
  },
  aniversariantes: {
    nome: 'Aniversariantes',
    descricao: 'Ativos que fazem aniversário hoje ou nos próximos 7 dias.',
    objetivo: 'relacionamento',
    pausa: 300,
  },
  aniversario_inativos: {
    nome: 'Aniversário de inativos',
    descricao:
      'Inativos que fazem aniversário hoje ou nos próximos 7 dias (os de alta não entram). Uma lembrança discreta para o paciente que parou de vir saber que você pensa nele.',
    objetivo: 'recuperar',
    pausa: 300,
  },
  aniversario_terapia: {
    nome: 'Aniversário de terapia',
    descricao:
      'Ativos que completam 1 ano (ou mais) da primeira sessão hoje ou nos próximos 7 dias.',
    objetivo: 'relacionamento',
    pausa: 300,
  },
  ativos: {
    nome: 'Todos os ativos',
    descricao: 'Para avisos gerais, como férias ou mudança de endereço.',
    objetivo: 'relacionamento',
    pausa: 7,
  },
  personalizado: {
    nome: 'Escolhido por você',
    descricao:
      'Você monta o público: situação, tipo de paciente, convênio, tempo sem vir, idade, faltas, aniversário, ou escolhe os pacientes um a um.',
    objetivo: 'relacionamento',
    pausa: 30,
  },
};

/** O grupo da campanha: o do público, ou o que ela escolheu no público personalizado. */
export const objetivoDe = (c: Campanha): Objetivo =>
  c.publico === 'personalizado' && c.objetivo ? c.objetivo : PUBLICOS[c.publico].objetivo;

/**
 * Em que categoria a campanha aparece: a escolhida por ela; se não escolheu (ou se a categoria foi
 * apagada), a do objetivo; se essa também foi apagada, "Sem categoria" (id vazio).
 */
export function categoriaDe(c: Campanha, categorias: readonly Categoria[]): string {
  const ids = new Set(categorias.map((x) => x.id));
  if (c.categoria && ids.has(c.categoria)) return c.categoria;
  const objetivo = objetivoDe(c);
  return ids.has(objetivo) ? objetivo : SEM_CATEGORIA.id;
}

/** As campanhas separadas por categoria, na ordem dela; só as que têm alguma campanha. */
export function agruparPorCategoria(
  campanhas: readonly Campanha[],
  categorias: readonly Categoria[],
): { categoria: Categoria; campanhas: Campanha[] }[] {
  return [...categorias, SEM_CATEGORIA]
    .map((categoria) => ({
      categoria,
      campanhas: campanhas.filter((c) => categoriaDe(c, categorias) === categoria.id),
    }))
    .filter((g) => g.campanhas.length > 0);
}

const ASSINATURA = '\n\n{profissional}';

export const CAMPANHAS_PADRAO: readonly Campanha[] = [
  {
    id: 'sessao_amanha',
    nome: 'Lembrete da sessão de amanhã',
    publico: 'sessao_amanha',
    assunto: 'Nossa sessão amanhã',
    texto: `Olá, {nome}! Passando para lembrar da nossa sessão amanhã, {data}, às {horario}.\n{link}\nSe precisar remarcar, me avise o quanto antes.${ASSINATURA}`,
  },
  {
    id: 'se_afastando',
    nome: 'Sentimos sua falta',
    publico: 'se_afastando',
    assunto: 'Como você está?',
    texto: `Olá, {nome}! Tudo bem? Senti sua falta nas últimas semanas. Quando quiser, me avise para combinarmos o próximo horário.${ASSINATURA}`,
  },
  {
    id: 'sem_proxima',
    nome: 'Marcar a próxima sessão',
    publico: 'sem_proxima',
    assunto: 'Nosso próximo horário',
    texto: `Olá, {nome}! Tudo bem? Ainda não temos o nosso próximo encontro marcado. Quer que eu reserve um horário para você?${ASSINATURA}`,
  },
  {
    id: 'faltou_sem_remarcar',
    nome: 'Remarcar depois da falta',
    publico: 'faltou_sem_remarcar',
    assunto: 'Vamos remarcar?',
    texto: `Olá, {nome}! Tudo bem? Não nos vimos no nosso último horário. Quando puder, me diga um dia e horário que funcionem para você e remarcamos.${ASSINATURA}`,
  },
  {
    id: 'nao_voltou_inicio',
    nome: 'Continuar depois do início',
    publico: 'nao_voltou_inicio',
    assunto: 'Como você está?',
    texto: `Olá, {nome}! Tudo bem? Gostei de te conhecer nos nossos primeiros encontros. Se quiser continuar, me avise para combinarmos o próximo horário. E se tiver ficado alguma dúvida sobre como funciona o atendimento, fique à vontade para perguntar.${ASSINATURA}`,
  },
  {
    id: 'tempo_medio',
    nome: 'Balanço do caminho',
    publico: 'tempo_medio',
    assunto: 'Nosso caminho até aqui',
    texto: `Olá, {nome}! Tudo bem? Já são alguns meses de caminhada juntos. Que tal reservarmos um tempo do nosso próximo encontro para olhar o que já mudou e o que você quer trabalhar daqui para frente?${ASSINATURA}`,
  },
  {
    id: 'inativos',
    nome: 'Retomar a terapia',
    publico: 'inativos',
    assunto: 'Lembrei de você',
    texto: `Olá, {nome}! Tudo bem? Faz um tempo que não nos falamos e lembrei de você. Se sentir que é um bom momento para retomar, tenho horários disponíveis. Se preferir não receber mensagens como esta, é só me avisar.${ASSINATURA}`,
  },
  {
    id: 'inativos_antigos',
    nome: 'Um alô depois de um tempo',
    publico: 'inativos_antigos',
    assunto: 'Um alô',
    texto: `Olá, {nome}! Tudo bem? Faz bastante tempo desde o nosso último encontro e passei para deixar um abraço. Se em algum momento quiser voltar a conversar, sigo atendendo. Se preferir não receber mensagens como esta, é só me avisar.${ASSINATURA}`,
  },
  {
    id: 'aniversariantes',
    nome: 'Feliz aniversário',
    publico: 'aniversariantes',
    assunto: 'Feliz aniversário!',
    texto: `Olá, {nome}! Feliz aniversário! Desejo um novo ano cheio de coisas boas.${ASSINATURA}`,
  },
  {
    id: 'aniversario_inativos',
    nome: 'Feliz aniversário (inativos)',
    publico: 'aniversario_inativos',
    assunto: 'Feliz aniversário!',
    // Sem pedido de volta nem promoção (CFP): só a lembrança e a porta aberta.
    texto: `Olá, {nome}! Feliz aniversário! Passei para te desejar um novo ano cheio de coisas boas. Se em algum momento quiser conversar, a porta está aberta. Se preferir não receber mensagens como esta, é só me avisar.${ASSINATURA}`,
  },
  {
    id: 'aniversario_terapia',
    nome: 'Aniversário de terapia',
    publico: 'aniversario_terapia',
    assunto: 'Mais um ano de caminhada',
    texto: `Olá, {nome}! Esta semana completamos mais um ano desde o nosso primeiro encontro. Agradeço a confiança em seguir esse caminho comigo.${ASSINATURA}`,
  },
  {
    id: 'boas_festas',
    nome: 'Boas festas',
    publico: 'ativos',
    assunto: 'Boas festas!',
    texto: `Olá, {nome}! Desejo a você boas festas e um novo ano com saúde e tranquilidade.${ASSINATURA}`,
  },
  {
    id: 'ferias',
    nome: 'Aviso de férias',
    publico: 'ativos',
    assunto: 'Aviso de férias',
    texto: `Olá, {nome}! Passando para avisar que estarei de férias de DD/MM a DD/MM. Nossos encontros voltam a partir de DD/MM. Qualquer coisa, me chame.${ASSINATURA}`,
  },
];

export const padraoDe = (id: string) => CAMPANHAS_PADRAO.find((c) => c.id === id);

/** Uma variável que a psicóloga pode pôr no texto e que vira um dado do paciente no envio. */
export type Variavel = {
  chave: string;
  rotulo: string;
  /** Só vale no lembrete da sessão de amanhã (nas outras campanhas fica em branco). */
  soLembrete?: boolean;
};

/** As variáveis que {@link preencher} entende, na ordem em que aparecem no botão. */
export const VARIAVEIS: readonly Variavel[] = [
  { chave: '{nome}', rotulo: 'Primeiro nome do paciente' },
  { chave: '{profissional}', rotulo: 'O seu nome' },
  { chave: '{data}', rotulo: 'Dia da sessão de amanhã', soLembrete: true },
  { chave: '{horario}', rotulo: 'Horário da sessão de amanhã', soLembrete: true },
  { chave: '{link}', rotulo: 'Link da chamada (só na sessão online)', soLembrete: true },
  // As mesmas variáveis de sessão que os modelos de documento usam (app/variaveisSessao.ts).
  ...VARIAVEIS_SESSAO.map((v) => ({ chave: `{${v.chave}}`, rotulo: v.rotulo })),
];

/** Os dados da sessão que o lembrete usa: {data}, {horario} e {link}. */
export type DadosSessao = { data: string; horario: string; link: string };

/** Para a prévia, quando ainda não há ninguém com sessão amanhã: amanhã de verdade, às 14:00. */
export const SESSAO_EXEMPLO: DadosSessao = {
  data: (() => {
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    return `${String(amanha.getDate()).padStart(2, '0')}/${String(amanha.getMonth() + 1).padStart(2, '0')}`;
  })(),
  horario: '14:00',
  link: '',
};

/**
 * O texto pronto para um paciente: {nome} vira o primeiro nome; {profissional}, o nome dela; e, no
 * lembrete, {data}, {horario} e {link}. A linha que fica vazia (o {link} da sessão presencial) some.
 */
export function preencher(
  texto: string,
  paciente: string,
  profissional: string,
  sessao?: DadosSessao,
  /** Variáveis de sessão do paciente ({proxima_sessao}, {dias_desde_ultima}…); ver valoresDeSessao. */
  vars?: Record<string, string>,
): string {
  const primeiro = paciente.trim().split(/\s+/)[0] ?? '';
  let t = texto.replaceAll('{nome}', primeiro).replaceAll('{profissional}', profissional.trim());
  if (sessao) {
    const link = sessao.link ? `O link da chamada: ${sessao.link}` : '';
    t = t
      .replaceAll('{data}', sessao.data)
      .replaceAll('{horario}', sessao.horario)
      .replace(/^[ \t]*\{link\}[ \t]*\n/gm, link ? `${link}\n` : '')
      .replaceAll('{link}', link);
  }
  if (vars) t = aplicarVariaveisSessao(t, vars);
  return t.replace(/[ \t]+$/gm, '').trim();
}

/**
 * O assunto do e-mail com as mesmas variáveis do texto ({nome}, {data}, {proxima_sessao}…).
 * Assunto é uma linha só: quebras viram espaço.
 */
export function assuntoPreenchido(
  assunto: string,
  paciente: string,
  profissional: string,
  sessao?: DadosSessao,
  vars?: Record<string, string>,
): string {
  return preencher(assunto, paciente, profissional, sessao, vars).replace(/\s*\n\s*/g, ' ');
}

/**
 * Aviso quando o texto fala de preço, desconto ou promessa de resultado, que o Código de Ética do
 * psicólogo (art. 20) não permite usar como propaganda. É só um aviso: quem decide é a psicóloga.
 */
export function alertaEtico(texto: string): string | null {
  if (
    /desconto|promo[çc][ãa]o|gr[áa]tis|gratuit|R\$|\d\s*%|pre[çc]o|oferta|imperd[íi]vel|garant|cura\b/i.test(
      texto,
    )
  )
    return 'O Código de Ética do psicólogo (art. 20) não permite usar preço, desconto, promoção ou promessa de resultado como propaganda. Revise o texto antes de enviar.';
  return null;
}

export type Alvo = {
  id: string;
  nome: string;
  codigo: string;
  /** Por que está na lista, em português. */
  motivo: string;
  celular: string | null;
  email: string | null;
  /** O último contato desta campanha com o paciente. */
  contato: Contato | null;
  /** Veio ou marcou sessão depois do contato (no lembrete: veio à sessão lembrada). */
  voltou: boolean;
  /** Só no lembrete de sessão. */
  sessao?: DadosSessao;
  /** As variáveis de sessão do paciente (próxima sessão, dias desde a última…). */
  vars: Record<string, string>;
};

export type Lista = {
  /** Para contatar agora. */
  contatar: Alvo[];
  /** Já contatados por esta campanha há pouco tempo (não aparecem para contatar de novo). */
  contatados: Alvo[];
  /** Estariam na lista, mas pediram para não receber. */
  naoQuerem: Alvo[];
};

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const mesAno = (d: string) => `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(0, 4)}`;

/** `4,5 meses`, `1 mês`. */
export const mesesTexto = (m: number) => {
  const r = Math.round(m * 10) / 10;
  return `${r.toLocaleString('pt-BR')} ${r === 1 ? 'mês' : 'meses'}`;
};

const vindas = (p: PacienteLista, hoje: string) =>
  p.sessoes
    .filter((s): s is SessaoResumo & { data: string } => !!s.data && s.data <= hoje && veio(s))
    .map((s) => s.data)
    .sort();

/** Tem sessão marcada daqui para frente (a de hoje ainda sem presença conta). */
const temMarcada = (p: PacienteLista, hoje: string) =>
  p.sessoes.some((s) => !!s.data && (s.data > hoje || (s.data === hoje && s.presenca === null)));

/** Veio ou marcou sessão a partir de `dia`. */
export const voltouDesde = (p: PacienteLista, dia: string) =>
  p.sessoes.some((s) => !!s.data && s.data >= dia && veio(s));

/**
 * O que conta como resultado: no lembrete, ter vindo (presença marcada) à sessão do dia seguinte
 * ao aviso; nas outras, ter vindo ou marcado sessão depois do contato.
 */
const deuCerto = (publico: Publico | undefined, p: PacienteLista, dia: string) =>
  publico === 'sessao_amanha'
    ? p.sessoes.some((s) => s.data === somarDias(dia, 1) && s.presenca === 'presente')
    : voltouDesde(p, dia);

/** A primeira sessão de amanhã ainda sem presença, já no formato do lembrete. */
export function sessaoDeAmanha(p: PacienteLista, hoje: string): DadosSessao | null {
  const amanha = somarDias(hoje, 1);
  const s = p.sessoes
    .filter((x) => x.data === amanha && x.presenca === null)
    .sort((a, b) => (a.hora_inicio ?? '99').localeCompare(b.hora_inicio ?? '99'))[0];
  if (!s) return null;
  return {
    data: `${amanha.slice(8, 10)}/${amanha.slice(5, 7)}`,
    horario: s.hora_inicio?.slice(0, 5) || 'o horário combinado',
    link: (s.online && linkHttps(s.link_reuniao)) || '',
  };
}

/** O próximo aniversário (`AAAA-MM-DD`) a partir de hoje. */
function proximoAniversario(nascimento: string, hoje: string): string {
  const ano = Number(hoje.slice(0, 4));
  const no = (a: number) => {
    const mmdd = nascimento.slice(5);
    const bissexto = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
    return `${a}-${mmdd === '02-29' && !bissexto ? '02-28' : mmdd}`;
  };
  const este = no(ano);
  return este >= hoje ? este : no(ano + 1);
}

/** Quem a campanha alcança e por quê, já na ordem de contato. Alta nunca entra. */
export function publicoDe(
  publico: Publico,
  pacientes: readonly PacienteLista[],
  hoje: string,
): { paciente: PacienteLista; motivo: string; sessao?: DadosSessao }[] {
  const ativos = pacientes.filter((p) => p.status === 'ativo');
  if (publico === 'personalizado') return [];
  if (publico === 'sessao_amanha') {
    // Pedido do Bruno (30/10): avisar quem tem sessão amanhã. Vale para qualquer status, menos alta:
    // quem tem sessão marcada vai vir, mesmo que o cadastro ainda diga inativo.
    return pacientes
      .filter((p) => p.status !== 'alta')
      .flatMap((p) => {
        const sessao = sessaoDeAmanha(p, hoje);
        return sessao ? [{ paciente: p, sessao }] : [];
      })
      .sort((a, b) => a.sessao.horario.localeCompare(b.sessao.horario))
      .map(({ paciente, sessao }) => ({
        paciente,
        sessao,
        motivo: `sessão amanhã às ${sessao.horario}${sessao.link ? ' (online)' : ''}`,
      }));
  }
  if (publico === 'se_afastando') {
    const porId = new Map(ativos.map((p) => [p.id, p]));
    return riscoDeAbandono(ativos, hoje)
      .filter((r) => r.nivel !== 'baixo')
      .flatMap((r) => {
        const p = porId.get(r.id);
        return p && !temMarcada(p, hoje) ? [{ paciente: p, motivo: r.sinais.join(' · ') }] : [];
      });
  }
  if (publico === 'sem_proxima') {
    const afastando = new Set(publicoDe('se_afastando', pacientes, hoje).map((a) => a.paciente.id));
    const corte = somarDias(hoje, -60);
    return ativos
      .flatMap((p) => {
        const ultima = vindas(p, hoje).at(-1);
        return ultima && ultima >= corte && !temMarcada(p, hoje) && !afastando.has(p.id)
          ? [{ paciente: p, ultima }]
          : [];
      })
      .sort((a, b) => a.ultima.localeCompare(b.ultima))
      .map(({ paciente, ultima }) => {
        const dias = diasEntre(ultima, hoje);
        return {
          paciente,
          motivo: `última sessão ${dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} dias`}, nenhuma marcada`,
        };
      });
  }
  if (publico === 'faltou_sem_remarcar') {
    const corte = somarDias(hoje, -30);
    return ativos
      .flatMap((p) => {
        const ultima = p.sessoes
          .filter(
            (s): s is SessaoResumo & { data: string } =>
              !!s.data && s.data <= hoje && s.presenca !== null,
          )
          .sort((a, b) => a.data.localeCompare(b.data))
          .at(-1);
        return ultima && !veio(ultima) && ultima.data >= corte && !temMarcada(p, hoje)
          ? [{ paciente: p, dia: ultima.data }]
          : [];
      })
      .sort((a, b) => b.dia.localeCompare(a.dia))
      .map(({ paciente, dia }) => ({
        paciente,
        motivo: `faltou em ${dia.slice(8, 10)}/${dia.slice(5, 7)} e não há sessão marcada`,
      }));
  }
  if (publico === 'nao_voltou_inicio') {
    const de = somarMeses(hoje, -6);
    const ate = somarDias(hoje, -10);
    return pacientes
      .filter((p) => p.status !== 'alta')
      .flatMap((p) => {
        const vs = vindas(p, hoje);
        const ultima = vs.at(-1);
        return vs.length >= 1 &&
          vs.length <= 3 &&
          ultima &&
          ultima >= de &&
          ultima <= ate &&
          !temMarcada(p, hoje)
          ? [{ paciente: p, n: vs.length, ultima }]
          : [];
      })
      .sort((a, b) => b.ultima.localeCompare(a.ultima))
      .map(({ paciente, n, ultima }) => ({
        paciente,
        motivo: `${n === 1 ? 'veio 1 vez' : `veio ${n} vezes`}, a última há ${diasEntre(ultima, hoje)} dias`,
      }));
  }
  if (publico === 'tempo_medio') {
    // Pedido do Bruno (30/10): aumentar o tempo médio em terapia. Quem está entre 75% e 110% do
    // tempo médio de quem já saiu está na fase em que a maioria sai: hora de rever objetivos.
    const medio = tempoMedioEmTerapia(pacientes, hoje);
    if (medio === null || medio < 1) return [];
    return ativos
      .flatMap((p) => {
        const primeira = vindas(p, hoje)[0];
        if (!primeira || dataDeSaida(p, hoje)) return [];
        const meses = diasEntre(primeira, hoje) / 30.44;
        return meses >= medio * 0.75 && meses <= medio * 1.1 ? [{ paciente: p, meses }] : [];
      })
      .sort((a, b) => b.meses - a.meses)
      .map(({ paciente, meses }) => ({
        paciente,
        motivo: `${mesesTexto(meses)} em terapia; quem sai fica, em média, ${mesesTexto(medio)}`,
      }));
  }
  if (publico === 'inativos' || publico === 'inativos_antigos') {
    const [de, ate] =
      publico === 'inativos'
        ? [somarMeses(hoje, -24), hoje]
        : [somarMeses(hoje, -60), somarDias(somarMeses(hoje, -24), -1)];
    return pacientes
      .filter((p) => p.status === 'inativo')
      .flatMap((p) => {
        const ultima = vindas(p, hoje).at(-1);
        return ultima && ultima >= de && ultima <= ate ? [{ paciente: p, ultima }] : [];
      })
      .sort((a, b) => b.ultima.localeCompare(a.ultima))
      .map(({ paciente, ultima }) => {
        const meses = Math.max(1, Math.round(diasEntre(ultima, hoje) / 30.44));
        const ha =
          meses >= 24
            ? `${Math.floor(meses / 12)} anos`
            : `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
        return { paciente, motivo: `parou de vir em ${mesAno(ultima)} (há ${ha})` };
      });
  }
  if (publico === 'aniversariantes' || publico === 'aniversario_inativos') {
    const ate = somarDias(hoje, 7);
    const status = publico === 'aniversariantes' ? 'ativo' : 'inativo';
    return pacientes
      .filter((p) => p.status === status)
      .flatMap((p) => {
        if (!p.nascimento) return [];
        const dia = proximoAniversario(p.nascimento, hoje);
        return dia <= ate ? [{ paciente: p, dia }] : [];
      })
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .map(({ paciente, dia }) => ({
        paciente,
        motivo:
          dia === hoje
            ? 'faz aniversário hoje'
            : `faz aniversário em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`,
      }));
  }
  if (publico === 'aniversario_terapia') {
    const ate = somarDias(hoje, 7);
    return ativos
      .flatMap((p) => {
        const primeira = vindas(p, hoje)[0];
        if (!primeira) return [];
        const dia = proximoAniversario(primeira, hoje);
        const anos = Number(dia.slice(0, 4)) - Number(primeira.slice(0, 4));
        return anos >= 1 && dia <= ate ? [{ paciente: p, dia, anos }] : [];
      })
      .sort((a, b) => a.dia.localeCompare(b.dia))
      .map(({ paciente, dia, anos }) => ({
        paciente,
        motivo: `${anos} ${anos === 1 ? 'ano' : 'anos'} de terapia ${dia === hoje ? 'hoje' : `em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`}`,
      }));
  }
  return [...ativos]
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((p) => ({ paciente: p, motivo: 'ativo' }));
}

/** A idade completa em `hoje`. */
function idade(nascimento: string, hoje: string): number {
  const anos = Number(hoje.slice(0, 4)) - Number(nascimento.slice(0, 4));
  return hoje.slice(5) < nascimento.slice(5) ? anos - 1 : anos;
}

const haDias = (d: number) => (d === 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`);

/** O público montado pela psicóloga, em ordem alfabética, com o porquê de cada um. */
export function filtrarPublico(
  f: Filtro,
  pacientes: readonly PacienteLista[],
  hoje: string,
): { paciente: PacienteLista; motivo: string }[] {
  const incluir = new Set(f.incluir);
  const excluir = new Set(f.excluir);
  const corteFaltas = somarDias(hoje, -90);
  const dentro = (v: number, min: number | null, max: number | null) =>
    (min === null || v >= min) && (max === null || v <= max);
  const r: { paciente: PacienteLista; motivo: string }[] = [];
  for (const p of pacientes) {
    if (p.status === 'alta' || excluir.has(p.id)) continue;
    const vs = vindas(p, hoje);
    const ultima = vs.at(-1);
    const semVir = ultima ? diasEntre(ultima, hoje) : null;
    const partes = [ultima && semVir !== null ? `última sessão ${haDias(semVir)}` : 'nunca veio'];
    if (incluir.has(p.id)) {
      r.push({ paciente: p, motivo: `escolhido por você · ${partes[0]}` });
      continue;
    }
    if (f.soEscolhidos) continue;
    if (f.situacao === 'ativos' && p.status !== 'ativo') continue;
    if (f.situacao === 'inativos' && p.status !== 'inativo') continue;
    if (f.tipos.length && !f.tipos.includes(p.tipo ?? 'particular')) continue;
    if (f.convenios.length && !(p.convenio_id && f.convenios.includes(p.convenio_id))) continue;
    if (f.semVirMin !== null || f.semVirMax !== null) {
      if (semVir === null || !dentro(semVir, f.semVirMin, f.semVirMax)) continue;
    }
    if (f.semMarcada && temMarcada(p, hoje)) continue;
    if (f.devendoMes) {
      const mes = f.devendoMes;
      const devidas = p.sessoes.filter(
        (s) => !!s.data?.startsWith(mes) && situacaoFinanceira(s) === 'a_receber',
      );
      if (!devidas.length) continue;
      const total = devidas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
      partes.push(`deve ${formatarReais(total)} de ${nomeDoMes(mes)}`);
    }
    if (f.idadeMin !== null || f.idadeMax !== null) {
      if (!p.nascimento) continue;
      const anos = idade(p.nascimento, hoje);
      if (!dentro(anos, f.idadeMin, f.idadeMax)) continue;
      partes.push(`${anos} anos`);
    }
    if (f.sessoesMin !== null || f.sessoesMax !== null) {
      if (!dentro(vs.length, f.sessoesMin, f.sessoesMax)) continue;
      partes.push(vs.length === 1 ? '1 sessão' : `${vs.length} sessões`);
    }
    if (f.faltasMin !== null) {
      const faltas = p.sessoes.filter(
        (s) => !!s.data && s.data >= corteFaltas && s.data <= hoje && s.presenca === 'falta',
      ).length;
      if (faltas < f.faltasMin) continue;
      partes.push(`${faltas} ${faltas === 1 ? 'falta' : 'faltas'} em 90 dias`);
    }
    if (f.aniversarioDias !== null) {
      if (!p.nascimento) continue;
      const dia = proximoAniversario(p.nascimento, hoje);
      if (dia > somarDias(hoje, f.aniversarioDias)) continue;
      partes.push(
        dia === hoje ? 'aniversário hoje' : `aniversário em ${dia.slice(8, 10)}/${dia.slice(5, 7)}`,
      );
    }
    r.push({ paciente: p, motivo: partes.join(' · ') });
  }
  return r.sort((a, b) => a.paciente.nome.localeCompare(b.paciente.nome, 'pt-BR'));
}

/** Quem a campanha alcança: o público pronto ou o montado pela psicóloga. */
export const publicoDaCampanha = (
  c: Campanha,
  pacientes: readonly PacienteLista[],
  hoje: string,
): { paciente: PacienteLista; motivo: string; sessao?: DadosSessao }[] =>
  c.publico === 'personalizado'
    ? filtrarPublico(c.filtro ?? FILTRO_VAZIO, pacientes, hoje)
    : publicoDe(c.publico, pacientes, hoje);

/** Até quantos dias um contato de outra campanha aparece como aviso na lista. */
const OUTRA_CAMPANHA_DIAS = 14;

/** O último contato de cada paciente por esta campanha. */
function ultimos(contatos: readonly Contato[], campanha: string): Map<string, Contato> {
  const m = new Map<string, Contato>();
  for (const c of contatos)
    if (c.campanha === campanha) {
      const atual = m.get(c.paciente);
      if (!atual || c.em >= atual.em) m.set(c.paciente, c);
    }
  return m;
}

/** A lista da campanha dividida em: para contatar, já contatados há pouco e quem não quer. */
export function listaDaCampanha(
  campanha: Campanha,
  pacientes: readonly PacienteLista[],
  estado: Pick<EstadoCampanhas, 'contatos' | 'naoContatar'> &
    Partial<Pick<EstadoCampanhas, 'campanhas' | 'linkAgendamento'>>,
  hoje: string,
  pix?: RecebedorPix | null,
): Lista {
  const doConsultorio = valoresDoConsultorio(estado);
  const ultimo = ultimos(estado.contatos, campanha.id);
  const pausa = somarDias(hoje, -PUBLICOS[campanha.publico].pausa);
  const r: Lista = { contatar: [], contatados: [], naoQuerem: [] };
  const vistos = new Set<string>();
  // Contatado há pouco por outra campanha: aparece no motivo, para não mandar duas mensagens seguidas.
  const outras = new Map<string, Contato>();
  const recente = somarDias(hoje, -OUTRA_CAMPANHA_DIAS);
  // O lembrete de sessão é um aviso de agenda, não uma campanha: não conta como contato recente.
  const lembretes = new Set(
    (estado.campanhas ?? []).filter((c) => c.publico === 'sessao_amanha').map((c) => c.id),
  );
  for (const c of estado.contatos)
    if (c.campanha !== campanha.id && !lembretes.has(c.campanha) && c.em >= recente) {
      const atual = outras.get(c.paciente);
      if (!atual || c.em > atual.em) outras.set(c.paciente, c);
    }
  const alvo = (p: PacienteLista, motivo: string, sessao?: DadosSessao): Alvo => {
    const contato = ultimo.get(p.id) ?? null;
    const outra = outras.get(p.id);
    return {
      ...(sessao ? { sessao } : {}),
      vars: {
        ...valoresDeSessao(p.sessoes, hoje, pix),
        ...valoresDoPaciente(p, hoje),
        ...doConsultorio,
      },
      id: p.id,
      nome: p.nome,
      codigo: p.codigo,
      motivo: outra
        ? `${motivo} · contatado por outra campanha em ${outra.em.slice(8, 10)}/${outra.em.slice(5, 7)}`
        : motivo,
      celular: p.celular ?? null,
      email: p.email ?? null,
      contato,
      voltou: !!contato && deuCerto(campanha.publico, p, contato.em),
    };
  };
  for (const { paciente: p, motivo, sessao } of publicoDaCampanha(campanha, pacientes, hoje)) {
    vistos.add(p.id);
    const a = alvo(p, motivo, sessao);
    if (estado.naoContatar[p.id]) r.naoQuerem.push(a);
    else if (a.contato && a.contato.em > pausa) r.contatados.push(a);
    else r.contatar.push(a);
  }
  // Contatados recentes que já saíram do público (por exemplo, marcaram sessão): continuam na lista
  // de contatados, que é onde se vê quem voltou.
  const porId = new Map(pacientes.map((p) => [p.id, p]));
  for (const c of ultimo.values()) {
    const p = porId.get(c.paciente);
    if (!p || vistos.has(p.id) || c.em <= pausa) continue;
    r.contatados.push(alvo(p, 'contatado por esta campanha'));
  }
  r.contatados.sort((a, b) => (b.contato?.em ?? '').localeCompare(a.contato?.em ?? ''));
  return r;
}

/** O resultado da campanha: quantos foram contatados e quantos voltaram depois do primeiro contato. */
export function resultado(
  campanha: string,
  contatos: readonly Contato[],
  pacientes: readonly PacienteLista[],
  publico?: Publico,
): { contatados: number; voltaram: number } {
  const primeiro = new Map<string, string>();
  for (const c of contatos)
    if (c.campanha === campanha) {
      const atual = primeiro.get(c.paciente);
      if (!atual || c.em < atual) primeiro.set(c.paciente, c.em);
    }
  const porId = new Map(pacientes.map((p) => [p.id, p]));
  let voltaram = 0;
  for (const [id, em] of primeiro) {
    const p = porId.get(id);
    if (p && deuCerto(publico, p, em)) voltaram++;
  }
  return { contatados: primeiro.size, voltaram };
}

const NOMES_MESES = [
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

/** `2026-10` → `outubro de 2026`. */
export function nomeDoMes(mes: string): string {
  return `${NOMES_MESES[Number(mes.slice(5, 7)) - 1] ?? mes.slice(5, 7)} de ${mes.slice(0, 4)}`;
}

/** A categoria onde as campanhas de cobrança ficam (criada na primeira vez). */
export const CATEGORIA_COBRANCA = 'Cobranças';

/**
 * A campanha de cobrança de um mês (pedido do Bruno, 02/11): público = quem ainda deve sessões
 * daquele mês (ativos e inativos; quem paga sai sozinho da lista). O texto não fala em valores nem
 * em "R$" (cada paciente deve um valor diferente; o valor exato vai no botão Cobrar do Financeiro).
 */
export function campanhaDeCobranca(mes: string): Campanha {
  const nome = nomeDoMes(mes);
  const soMes = nome.split(' de ')[0] ?? nome;
  return {
    id: '',
    nome: `Cobrança de ${nome}`,
    publico: 'personalizado',
    assunto: `Pagamento das sessões de ${soMes}`,
    texto: [
      'Olá, {nome}!',
      '',
      `Passando para lembrar que há sessões de ${soMes} com o pagamento em aberto. Se você já acertou, por favor desconsidere esta mensagem.`,
      '',
      'Qualquer dúvida, estou à disposição.',
      '',
      '{profissional}',
    ].join('\n'),
    filtro: { ...FILTRO_VAZIO, situacao: 'todos', devendoMes: mes },
  };
}
