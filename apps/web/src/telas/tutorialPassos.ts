// Os passos do tutorial guiado (pedido do Bruno, 09/12/2026), na ordem que ele pediu: dados do
// profissional (de verdade), Início, Agenda, cadastro de paciente, ficha completa, Campanhas (com
// ideias), Financeiro, Configurações por cima e o aviso de feedback. Do Início em diante a tela mostra
// um consultório inventado (banco/worker.ts, entrarTutorial).
// Refeito para o layout novo (22/12/2026): dentro de cada tela os passos andam de cima para baixo, e
// os destaques apontam para os blocos novos (o dia no alto do Início, o cartão da ficha, "Para quem
// você quer mandar uma mensagem?" nas Campanhas, o perfil nas Configurações).

export type ModoTutorial = 'curto' | 'completo';

export interface ContextoTutorial {
  /** O paciente inventado com mais sessões (para mostrar a ficha completa). */
  pacienteExemplo: string | null;
  /** O paciente que a pessoa cadastrou no tutorial (no banco inventado). */
  pacienteNovo: string | null;
}

export interface PassoTutorial {
  /** O nome da seção: "Pular seção" vai ao primeiro passo da seção seguinte. */
  secao: string;
  titulo: string;
  texto: string;
  /** Ideias em lista (Campanhas). */
  lista?: string[];
  /** Para onde a tela vai ao começar o passo. */
  rota?: string | ((c: ContextoTutorial) => string | null);
  /** O que fica com a borda dourada (onde clicar ou o que olhar). */
  alvo?: () => Element | null;
  /** O destaque vai do alvo até este outro elemento (dois blocos vizinhos numa borda só). */
  ate?: () => Element | null;
  /** Feito ao começar o passo (abrir uma aba da ficha, por exemplo). */
  antes?: () => void;
  /** Clicar no que está em destaque leva ao próximo passo. */
  clicarParaSeguir?: boolean;
  /** O passo espera a pessoa salvar um formulário (o botão vira "Pular este passo"). */
  esperar?: 'profissional' | 'paciente';
  /** Do Início em diante: pacientes inventados. Antes (dados profissionais): dados de verdade. */
  inventados: boolean;
  modos: readonly ModoTutorial[];
}

// ─── Como achar o que destacar ───────────────────────────────────────────────────────────────

/** O primeiro elemento visível que casa com o seletor (o menu existe no alto e na barra de baixo). */
export function visivel(seletor: string): Element | null {
  for (const el of document.querySelectorAll(seletor)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const css = (seletor: string) => () => visivel(seletor);
const menu = (para: string) => css(`[data-tutorial-menu="${para}"]`);
const secaoCom = (rotulo: string) => css(`section[aria-label^="${rotulo}"]`);
/** Um botão ou link pelo texto que aparece nele. */
const comTexto = (seletor: string, texto: string) => () => {
  for (const el of document.querySelectorAll(seletor)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && el.textContent?.trim().startsWith(texto)) return el;
  }
  return null;
};
const aba = (valor: string) => css(`#aba-${valor}`);
const abrirAba = (valor: string) => () => {
  const b = document.getElementById(`aba-${valor}`);
  if (b && b.getAttribute('aria-selected') !== 'true') b.click();
};
const fichaExemplo = (c: ContextoTutorial) =>
  c.pacienteExemplo ? `/pacientes/${c.pacienteExemplo}` : '/pacientes';

const AMBOS = ['curto', 'completo'] as const;
const COMPLETO = ['completo'] as const;
const CURTO = ['curto'] as const;

/** Ideias de campanha (pedido do Bruno, 09/12). */
const IDEIAS = [
  'Lembrete da sessão de amanhã',
  'Feliz aniversário',
  'Reaproximar quem parou de vir há alguns meses',
  'Lembrete gentil de pagamento para quem está devendo',
  'Aviso de férias, feriado ou mudança de horário',
  'Datas como Setembro Amarelo e Janeiro Branco',
  'Divulgar horários livres para quem está na lista de espera',
];

/** Uma aba da ficha no tutorial completo. */
function passoAba(valor: string, titulo: string, texto: string): PassoTutorial {
  return {
    secao: 'Ficha do paciente',
    titulo,
    texto,
    rota: fichaExemplo,
    alvo: aba(valor),
    antes: abrirAba(valor),
    inventados: true,
    modos: COMPLETO,
  };
}

export const PASSOS: readonly PassoTutorial[] = [
  // ─── 1. Seus dados (de verdade) ───
  {
    secao: 'Seus dados',
    titulo: 'Primeiro, os seus dados',
    texto:
      'Preencha pelo menos o nome como sai nos documentos e o seu CRP, e clique em "Salvar dados". Estes dados são de verdade: saem nos recibos e nas declarações. Dá para completar depois clicando no seu círculo, no canto de cima.',
    rota: '/configuracoes/profissional',
    alvo: css('[data-tutorial="profissional"]'),
    esperar: 'profissional',
    inventados: false,
    modos: AMBOS,
  },

  // ─── 2. Início (o dia em cima, o painel embaixo) ───
  {
    secao: 'Início',
    titulo: 'O Início: o resumo do consultório',
    texto:
      'Daqui em diante o consultório é inventado, com pacientes fictícios: nada disso entra nos seus dados. O Início abre com o seu dia: as sessões de hoje, quanto já entrou e quanto está previsto. Abaixo vêm os números e os gráficos do consultório.',
    rota: '/painel',
    alvo: css('[data-tutorial="dia"]'),
    ate: secaoCom('Sessões de hoje'),
    inventados: true,
    modos: AMBOS,
  },
  {
    secao: 'Início',
    titulo: 'Os números do consultório',
    texto:
      'Quanto entrou, quanto falta receber, as sessões, o valor médio, a presença e os pacientes ativos, sempre comparados com o período anterior. A setinha de cada cartão baixa os dados dele.',
    rota: '/painel',
    alvo: css('[aria-label="Números principais"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Início',
    titulo: 'Monte o seu painel',
    texto:
      'Escolha o ano e o mês nos filtros e compare com outro período. O + põe ou tira cartões e gráficos, e o botão ao lado arruma a ordem e o tamanho deles. Cada um deixa o Início do seu jeito.',
    rota: '/painel',
    alvo: css('[aria-label="Filtro do painel"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Início',
    titulo: 'Receita e previsão',
    texto:
      'O gráfico mostra quanto entrou mês a mês e, pontilhado, a previsão dos próximos meses feita com o seu histórico. Passe o mouse (ou toque) num mês para ver o valor.',
    rota: '/painel',
    alvo: secaoCom('Receita mensal'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Início',
    titulo: 'A próxima sessão e o que pede atenção',
    texto:
      'A próxima sessão fica sempre à vista, com o atalho para abrir a sessão e, quando é online, o botão de entrar na chamada. Junto dela, o que pede atenção hoje: presença a marcar, faltas a cobrar, aniversários e impostos perto de vencer.',
    rota: '/painel',
    alvo: css('[data-tutorial="hoje"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Início',
    titulo: 'Quem precisa de atenção',
    texto:
      'Mais abaixo, os cartões mostram quem faz aniversário, quem está devendo e quem corre risco de abandonar a terapia (faltas seguidas, intervalos crescendo). Clicar num nome abre a ficha.',
    rota: '/painel',
    alvo: secaoCom('Risco de abandono'),
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 3. Agenda ───
  {
    secao: 'Agenda',
    titulo: 'Agora a Agenda',
    texto: 'Clique em Agenda, no menu, onde está a borda dourada.',
    rota: '/painel',
    alvo: menu('/agenda'),
    clicarParaSeguir: true,
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Agenda',
    titulo: 'A Agenda',
    texto:
      'Aqui ficam as sessões do dia, da semana ou do mês. Branco é sessão a marcar, azul o paciente veio, vermelho faltou e cinza falta justificada. Ela fica neste item do menu.',
    rota: '/agenda',
    alvo: menu('/agenda'),
    inventados: true,
    modos: CURTO,
  },
  {
    secao: 'Agenda',
    titulo: 'Dia, semana ou mês',
    texto:
      'Troque a visão aqui e ande com as setas. Branco é sessão a marcar, azul o paciente veio, vermelho faltou e cinza falta justificada. No computador dá para arrastar uma sessão para outro horário.',
    rota: '/agenda',
    alvo: css('[aria-label="Visão da agenda"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Agenda',
    titulo: 'Marcar uma sessão',
    texto:
      '"Nova sessão" registra uma sessão que aconteceu; "Agendar" reserva um horário futuro. Na grade, o + de um horário faz o mesmo já com o dia e a hora escolhidos. No dia, marque se o paciente veio ou faltou com um clique.',
    rota: '/agenda',
    alvo: css('[data-tutorial="agenda-agendar"]'),
    ate: css('[data-tutorial="agenda-nova"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Agenda',
    titulo: 'Agenda pública',
    texto:
      'Aqui você cria um link para os pacientes pedirem horário sozinhos, só com os horários livres (sem nomes). Os pedidos chegam para você aceitar.',
    rota: '/agenda',
    alvo: css('button[aria-label="Agenda pública"]'),
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 4. Cadastro de paciente ───
  {
    secao: 'Cadastrar paciente',
    titulo: 'Agora os Pacientes',
    texto: 'Clique em Pacientes, no menu.',
    rota: '/agenda',
    alvo: menu('/pacientes'),
    clicarParaSeguir: true,
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Cadastrar paciente',
    titulo: 'A lista de pacientes',
    texto:
      'Em cima, os números do dia. Abaixo, todos os pacientes, em cartões ou em lista, separados em ativos, inativos e de alta. A busca acha pelo nome, pelo CPF ou pelo código. Para cadastrar, clique em "Novo".',
    rota: '/pacientes',
    alvo: css('[data-tutorial="novo-paciente"]'),
    clicarParaSeguir: true,
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Pacientes',
    titulo: 'Os pacientes',
    texto:
      'Todos os pacientes, em cartões ou em lista, separados em ativos, inativos e de alta. A busca acha pelo nome, pelo CPF ou pelo código. O botão "Novo" cadastra um paciente: só nome, CPF, e-mail e celular são obrigatórios.',
    rota: '/pacientes',
    alvo: css('[data-tutorial="novo-paciente"]'),
    inventados: true,
    modos: CURTO,
  },
  {
    secao: 'Cadastrar paciente',
    titulo: 'Cadastre um paciente',
    texto:
      'Pode ser um paciente real ou inventado. Só nome, CPF, e-mail e celular são obrigatórios; o resto fica em "Mais dados". Depois clique em "Cadastrar paciente". No fim do tutorial você escolhe se ele fica nos seus dados.',
    rota: '/pacientes/novo',
    alvo: css('[data-tutorial="cadastro-paciente"]'),
    esperar: 'paciente',
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 5. Ficha do paciente ───
  {
    secao: 'Ficha do paciente',
    titulo: 'A ficha do paciente',
    texto:
      'Esta é a ficha de um paciente inventado, com bastante história. No cartão de cima ficam o nome, o código, a idade, os avisos (valor a receber, aniversário), os botões de WhatsApp e de cobrança e os contatos. O lápis edita o cadastro.',
    rota: fichaExemplo,
    alvo: css('[data-tutorial="ficha-cabecalho"]'),
    antes: abrirAba('atendimento'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Ficha do paciente',
    titulo: 'A ficha do paciente',
    texto:
      'Cada paciente tem uma ficha com abas: o atendimento do dia, as sessões, o plano e as metas, o financeiro, a anamnese, o histórico, questionários, documentos, o que ele manda de casa, o prontuário e o cadastro.',
    rota: fichaExemplo,
    alvo: css('[aria-label="Seções da ficha"]'),
    antes: abrirAba('atendimento'),
    inventados: true,
    modos: CURTO,
  },
  passoAba(
    'atendimento',
    'Atendimento',
    'O lugar da sessão de hoje. Em cima, o que ver antes de atender: as pendências, o último registro, o plano e o risco de abandono. Abaixo, a nova sessão, com evolução, cronômetro e transcrição feita no próprio aparelho, e depois como o paciente vem evoluindo e a linha do tempo.',
  ),
  passoAba(
    'sessoes',
    'Sessões',
    'Todas as sessões do paciente: data, presença, valor e se foi paga. Clique numa sessão para escrever a evolução ou mudar algo.',
  ),
  passoAba(
    'plano',
    'Plano e metas',
    'Metas da terapia e como cada uma está andando, para acompanhar o progresso ao longo das sessões.',
  ),
  passoAba(
    'financeiro',
    'Financeiro do paciente',
    'O que ele pagou e o que deve, pacotes de sessões, recibos e o Pix para cobrar.',
  ),
  passoAba(
    'anamnese',
    'Anamnese',
    'A entrevista inicial, em campos que você pode mudar em Configurações › Formulários.',
  ),
  passoAba(
    'historico',
    'Histórico',
    'Histórico médico, acompanhamento psicológico anterior, rede de apoio e o que mais for importante.',
  ),
  passoAba(
    'questionarios',
    'Questionários',
    'Escalas como BAI, GAD-7 e PHQ-9, com a pontuação calculada e o gráfico da evolução. Dá para aplicar aqui ou mandar o link para o paciente responder.',
  ),
  passoAba(
    'documentos',
    'Documentos',
    'Declarações, recibos, atestados, relatórios e laudos no padrão do CFP, com o seu logo e a sua assinatura, prontos em PDF.',
  ),
  passoAba(
    'casa',
    'De casa',
    'Tarefas para casa e o que o paciente responde de casa (diário de humor, questionários), quando você libera para ele.',
  ),
  passoAba(
    'prontuario',
    'Prontuário',
    'O prontuário completo para imprimir ou exportar, e os cuidados da LGPD com os dados do paciente.',
  ),
  passoAba(
    'cadastro',
    'Cadastro',
    'Os dados pessoais, o contato de emergência, quem paga as sessões e o valor da sessão dele.',
  ),

  // ─── 6. Campanhas ───
  {
    secao: 'Campanhas',
    titulo: 'Agora as Campanhas',
    texto: 'Clique em Campanhas, no menu.',
    rota: fichaExemplo,
    alvo: menu('/campanhas'),
    clicarParaSeguir: true,
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Campanhas',
    titulo: 'Campanhas: mensagens para os pacientes',
    texto:
      'Escolha para quem mandar, o que dizer e como mandar (WhatsApp ou e-mail). Cada paciente recebe uma mensagem só dele, e nada sai sem você confirmar. Algumas ideias:',
    lista: IDEIAS,
    rota: '/campanhas',
    alvo: css('section[aria-label="Criar campanha"]'),
    inventados: true,
    modos: CURTO,
  },
  {
    secao: 'Campanhas',
    titulo: 'Campanhas: mensagens para os pacientes',
    texto:
      'Comece por quem recebe: o número de cada grupo diz quantas pessoas há nele hoje. Depois escolha o que dizer e como mandar (WhatsApp ou e-mail). Cada paciente recebe uma mensagem só dele, e nada sai sem você confirmar.',
    rota: '/campanhas',
    alvo: css('section[aria-label="Criar campanha"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Campanhas',
    titulo: 'Suas campanhas',
    texto:
      'As campanhas prontas ficam aqui, por categoria, com o número de pessoas para contatar hoje. Abra uma para ver quem recebe e a mensagem. Algumas ideias do que mandar:',
    lista: IDEIAS,
    rota: '/campanhas',
    alvo: css('ul[aria-label="Categorias"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Campanhas',
    titulo: 'Crie a sua campanha',
    texto:
      'O botão "Criar campanha" abre o mesmo caminho, um passo de cada vez: para quem, o que dizer e como mandar, com variáveis como o nome do paciente e a próxima sessão. O Kit WhatsApp Business e o Perfil no Google trazem textos prontos para divulgar o consultório.',
    rota: '/campanhas',
    alvo: comTexto('button', 'Criar campanha'),
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 7. Financeiro ───
  {
    secao: 'Financeiro',
    titulo: 'Agora o Financeiro',
    texto: 'Clique em Financeiro, no menu.',
    rota: '/campanhas',
    alvo: menu('/financeiro'),
    clicarParaSeguir: true,
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Financeiro',
    titulo: 'O Financeiro',
    texto:
      'Quanto foi faturado e recebido no ano, o que falta receber, a inadimplência, o valor médio da sessão e o previsto até o fim do ano. Use o filtro de ano para ver anos anteriores.',
    rota: '/financeiro',
    alvo: css('[aria-label="Números do financeiro"]'),
    inventados: true,
    modos: AMBOS,
  },
  {
    secao: 'Financeiro',
    titulo: 'Despesas e impostos',
    texto:
      'O livro-caixa, a prévia do Carnê-Leão, os vencimentos e o pacote para o contador. Os recibos do Receita Saúde ficam no botão "Receita Saúde", em cima.',
    rota: '/financeiro',
    alvo: comTexto('a', 'Despesas e impostos'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Financeiro',
    titulo: 'Receita mês a mês',
    texto:
      'Cada barra é um mês, com o valor em cima. Em volta vêm o acumulado do ano, as faltas, os dias da semana que mais rendem e o que vem de cada tipo de paciente e convênio.',
    rota: '/financeiro',
    alvo: secaoCom('Receita mês a mês'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Financeiro',
    titulo: 'Quem está devendo',
    texto:
      'Os pacientes com sessões a receber e há quanto tempo. Dali dá para cobrar por WhatsApp ou marcar como pago.',
    rota: '/financeiro',
    alvo: secaoCom('Quem está devendo'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Financeiro',
    titulo: 'Mês a mês',
    texto:
      'Clique num mês para ver as sessões dele, cobrar e marcar o que foi pago. "Contabilidade" baixa a planilha para o contador, sem nada clínico.',
    rota: '/financeiro',
    alvo: secaoCom('Mês a mês'),
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 8. Configurações (por cima) ───
  {
    secao: 'Configurações',
    titulo: 'As Configurações',
    texto:
      'Em cima ficam o seu perfil e o que ainda falta para deixar o app pronto. Abaixo, tudo em grupos: seus dados, documentos, cópia de segurança e conta. A busca acha qualquer configuração pelo nome.',
    rota: '/configuracoes',
    alvo: css('[data-tutorial="config-topo"]'),
    inventados: true,
    modos: CURTO,
  },
  {
    secao: 'Configurações',
    titulo: 'As Configurações',
    texto:
      'Em cima ficam o seu perfil e a lista do que ainda falta para deixar o app pronto, com um botão para resolver cada item. A busca logo abaixo acha qualquer configuração pelo nome.',
    rota: '/configuracoes',
    alvo: css('[data-tutorial="config-topo"]'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Configurações',
    titulo: 'Meus dados',
    texto:
      'Seus dados profissionais, o logo e as cores da clínica, a ligação com o Google Agenda ou o Outlook, os horários de atendimento, os convênios e os impostos.',
    rota: '/configuracoes',
    alvo: secaoCom('Meus dados'),
    inventados: true,
    modos: COMPLETO,
  },
  {
    secao: 'Configurações',
    titulo: 'Cópia de segurança e conta',
    texto:
      'Aqui ficam o banco de dados (importar da versão antiga, cópia de segurança), a sincronização entre aparelhos e a segurança. Em "Documentos" você ajusta os modelos, formulários e questionários.',
    rota: '/configuracoes',
    alvo: secaoCom('Cópia de segurança'),
    inventados: true,
    modos: COMPLETO,
  },

  // ─── 9. Feedback ───
  {
    secao: 'Feedback',
    titulo: 'Achou algo errado? Conte para nós',
    texto:
      'Se algo não funcionar ou se tiver uma ideia, clique em Suporte e mande o seu feedback. Lemos tudo. O tutorial pode ser refeito em Configurações › Ajuda e suporte.',
    alvo: menu('suporte'),
    inventados: true,
    modos: AMBOS,
  },
];

/** Os passos do modo escolhido, na ordem. */
export const passosDo = (modo: ModoTutorial) => PASSOS.filter((p) => p.modos.includes(modo));
