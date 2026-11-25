// Textos da conformidade (CFP e LGPD), montados a partir do que o app sabe: o aviso antes de apagar,
// o modelo de aviso de privacidade, o registro das operações de tratamento, a carta para a colega
// que cuida dos arquivos (Código de Ética, art. 15), a resposta ao pedido de exclusão, o checklist
// de divulgação e os modelos de bio. São modelos: a psicóloga revisa antes de usar.
import { dataBr } from '@psixia/core';
import type { AvisoGuarda, DestinoArquivos } from '../banco/conformidade';
import { type Genero, tituloDe } from '../banco/tratamento';
import { flexionar } from './tratamento';

export const LINK_SATEPSI = 'https://satepsi.cfp.org.br/';

/** Quem assina e de onde (Dados profissionais). */
export type Psicologa = {
  nome: string;
  crp: string;
  email?: string | null;
  telefone?: string | null;
  cidade?: string | null;
  uf?: string | null;
  /** Como o profissional quer ser chamado (Dados profissionais); sem isto, feminino. */
  genero?: Genero;
  titulo?: string | null;
};

const tituloPsi = (p: Psicologa) => tituloDe({ genero: p.genero ?? 'f', titulo: p.titulo ?? null });

const PRAZO =
  'A Resolução CFP 01/2009 pede que o prontuário fique guardado por no mínimo 5 anos desde o último atendimento.';

/**
 * A pergunta antes de mandar para a lixeira (um `confirm` só, como antes). Com registros na guarda,
 * explica o prazo; sem eles, só a pergunta de sempre.
 */
export function perguntaAntesDeApagar(pergunta: string, avisos: readonly AvisoGuarda[]): string {
  if (avisos.length === 0) return pergunta;
  const quem = avisos
    .map(
      (a) =>
        `${a.nome}: último registro em ${dataBr(a.ultimoRegistro)}, guardar até ${dataBr(a.guardaAte)}`,
    )
    .join('\n');
  return `${pergunta}\n\nAtenção: prontuário dentro do prazo de guarda.\n${quem}\n\n${PRAZO} Na lixeira tudo continua guardado e pode voltar; não apague de vez antes do prazo.\n\nConfirma mesmo assim?`;
}

// ─── Pedido de exclusão (LGPD) ───────────────────────────────────────────────────────────────

/** Mensagem para responder ao paciente que pediu para apagar os dados. */
export function respostaAoPedido(
  paciente: string,
  pedido: { pedidoEm: string; aPartirDe: string },
  p: Psicologa,
): string {
  const primeiro = paciente.trim().split(/\s+/)[0] ?? paciente;
  return flexionar(
    [
      `Olá, ${primeiro}. Recebi seu pedido de exclusão dos seus dados, feito em ${dataBr(pedido.pedidoEm)}.`,
      'Os dados de contato e de cobrança deixam de ser usados para qualquer outra finalidade a partir de agora.',
      `O prontuário psicológico, porém, precisa ficar guardado por no mínimo 5 anos desde o último atendimento, por obrigação do Conselho Federal de Psicologia (Resolução CFP 01/2009). A Lei Geral de Proteção de Dados permite essa guarda quando ela é exigida por lei (art. 16, I). Ele continua sigiloso e protegido.`,
      `A partir de ${dataBr(pedido.aPartirDe)}, o prontuário poderá ser apagado de vez, e eu farei isso.`,
      'Você tem direito a uma cópia do seu prontuário a qualquer momento. É só pedir.',
      `${p.nome}\n${tituloPsi(p)} · CRP ${p.crp}`,
    ].join('\n\n'),
    p.genero,
  );
}

// ─── Atendimento online (Res. CFP 11/2018) ───────────────────────────────────────────────────

export const AVISO_ONLINE =
  'Res. CFP 11/2018: o atendimento online pede cadastro no e-Psi e registro no prontuário. Registre por que a tecnologia serve a este paciente. Menor de idade: precisa do consentimento expresso de ao menos um responsável. Em urgência, emergência, violação de direitos ou violência, o atendimento online não é o indicado: prefira o presencial ou encaminhe à rede local.';

/** O cadastro e-Psi venceu, vence em até 30 dias, ou está em dia. */
export function situacaoEpsi(
  epsi: { numero: string; validade: string | null } | null,
  hoje: string,
): 'sem' | 'vencido' | 'vencendo' | 'ok' {
  if (!epsi?.numero) return 'sem';
  if (!epsi.validade) return 'ok';
  if (epsi.validade < hoje) return 'vencido';
  const limite = new Date(`${hoje}T12:00:00Z`);
  limite.setUTCDate(limite.getUTCDate() + 30);
  return epsi.validade <= limite.toISOString().slice(0, 10) ? 'vencendo' : 'ok';
}

// ─── Kit LGPD ────────────────────────────────────────────────────────────────────────────────

export type SecaoTexto = { titulo: string; itens: { pergunta: string; resposta: string }[] };

/** As seções em texto simples, para copiar e colar (WhatsApp, e-mail, site). */
export function paraTexto(titulo: string, secoes: readonly SecaoTexto[]): string {
  return [
    titulo.toUpperCase(),
    ...secoes.map((s) =>
      [s.titulo, ...s.itens.map((i) => `${i.pergunta}: ${i.resposta}`)].join('\n'),
    ),
  ].join('\n\n');
}

const contato = (p: Psicologa) =>
  [p.email, p.telefone].filter((x) => x?.trim()).join(' · ') || '(seu e-mail ou telefone)';

/** Modelo de aviso de privacidade para entregar ao paciente no início do atendimento. */
function avisoDePrivacidadeBase(p: Psicologa): SecaoTexto[] {
  return [
    {
      titulo: 'Quem cuida dos seus dados',
      itens: [
        {
          pergunta: 'Controladora',
          resposta: `${p.nome}, ${tituloPsi(p).toLowerCase()}, CRP ${p.crp}. Contato para assuntos de dados pessoais: ${contato(p)}.`,
        },
      ],
    },
    {
      titulo: 'Quais dados e para quê',
      itens: [
        {
          pergunta: 'Cadastro',
          resposta:
            'Nome, documento, data de nascimento, contato e contato de emergência: para identificar você, agendar, emitir recibos e declarações e falar com você.',
        },
        {
          pergunta: 'Prontuário',
          resposta:
            'Anamnese, registros das sessões e documentos: dados de saúde, usados só para o seu atendimento psicológico (LGPD, art. 11, II, "a" e "f").',
        },
        {
          pergunta: 'Financeiro',
          resposta: 'Valores e pagamentos das sessões: para cobrança e obrigações fiscais.',
        },
      ],
    },
    {
      titulo: 'Onde ficam e quem vê',
      itens: [
        {
          pergunta: 'Guarda',
          resposta:
            'Num programa de prontuário cifrado, no aparelho da psicóloga, com cópia cifrada na conta de nuvem dela (Google ou Microsoft). Nem o fornecedor do programa nem a empresa da nuvem conseguem ler o conteúdo.',
        },
        {
          pergunta: 'Sigilo',
          resposta:
            'O prontuário é sigiloso (Código de Ética do Psicólogo). Nada é vendido nem compartilhado para propaganda. Só sai com sua autorização ou por obrigação legal.',
        },
        {
          pergunta: 'Ferramentas usadas',
          resposta:
            'Agenda e videochamada (como Google Agenda e Google Meet), e-mail e WhatsApp podem ser usados para marcar e lembrar sessões. Nessas mensagens não vai conteúdo clínico.',
        },
      ],
    },
    {
      titulo: 'Por quanto tempo',
      itens: [
        {
          pergunta: 'Prazo de guarda',
          resposta:
            'O prontuário fica guardado por no mínimo 5 anos desde o último atendimento, como pede a Resolução CFP 01/2009. Depois desse prazo pode ser apagado.',
        },
      ],
    },
    {
      titulo: 'Seus direitos',
      itens: [
        {
          pergunta: 'O que você pode pedir',
          resposta:
            'Confirmação e acesso aos seus dados, cópia do prontuário, correção de dados errados, informação sobre com quem são compartilhados e exclusão do que não for de guarda obrigatória (LGPD, art. 18). Peça pelo contato acima.',
        },
      ],
    },
  ];
}

/** O que está ligado no app (muda o registro das operações). */
export type UsoDoApp = {
  /** Conta da nuvem onde vai a cópia cifrada (sincronização e backup). */
  nuvem: 'google' | 'microsoft' | null;
  agendaGoogle: boolean;
  agendaOutlook: boolean;
  whatsappApi: boolean;
  /** Agenda pública ligada (ADR 0028): recebe pedidos de horário de quem ainda não é paciente. */
  agendaPublica?: { guardaMeses: number } | null;
};

const NOME_NUVEM = { google: 'Google Drive', microsoft: 'Microsoft OneDrive' } as const;

/** Registro simples das operações de tratamento (LGPD, art. 37), gerado pelo que o app faz. */
function registroDeOperacoesBase(p: Psicologa, uso: UsoDoApp): SecaoTexto[] {
  const operacoes: SecaoTexto['itens'] = [
    {
      pergunta: 'Cadastro de pacientes',
      resposta:
        'Dados: nome, CPF, nascimento, sexo, escolaridade, profissão, celular, e-mail, contato de emergência. Finalidade: identificação, agenda, documentos e contato. Base legal: execução do contrato de atendimento (art. 7º, V) e obrigação legal (art. 7º, II).',
    },
    {
      pergunta: 'Prontuário psicológico',
      resposta:
        'Dados sensíveis de saúde: anamnese, histórico, registros das sessões, questionários, pasta restrita de testes, documentos emitidos. Finalidade: atendimento e registro documental. Base legal: tutela da saúde por profissional de saúde (art. 11, II, "f") e obrigação regulatória (Res. CFP 01/2009, art. 11, II, "a"). Guarda: mínimo de 5 anos desde o último atendimento.',
    },
    {
      pergunta: 'Financeiro',
      resposta:
        'Dados: valores, pagamentos, recibos. Finalidade: cobrança e obrigações fiscais. Base legal: contrato (art. 7º, V) e obrigação legal (art. 7º, II).',
    },
    ...(uso.agendaPublica
      ? [
          {
            pergunta: 'Pedidos de horário (agenda pública)',
            resposta: `Dados: nome, CPF, e-mail e celular de quem pede (ou do responsável) e, se for menor, nome e nascimento do menor; o horário pedido e o link de origem. Finalidade: combinar o primeiro atendimento e, só para quem marcou a caixa separada, avisar de horários no futuro. Base legal: consentimento (art. 7º, I; art. 14, § 1º, para menor, dado pelo responsável) e procedimentos preliminares do contrato (art. 7º, V). Guarda: se não virar atendimento, ${uso.agendaPublica.guardaMeses} meses e depois os dados são apagados; se virar, seguem o prontuário. A ficha sai do navegador da pessoa já lacrada para este app; o servidor da agenda guarda só o pacote lacrado, por no máximo 30 dias, até o app buscar.`,
          },
        ]
      : []),
    {
      pergunta: 'Transcrição e IA do registro',
      resposta:
        'Quando usadas, rodam no próprio aparelho, sem enviar áudio ou texto a terceiros. O texto só entra no prontuário se a psicóloga aceitar.',
    },
  ];
  const onde: SecaoTexto['itens'] = [
    {
      pergunta: 'No aparelho',
      resposta:
        'Banco de dados cifrado (SQLite3 Multiple Ciphers) no navegador ou app da psicóloga.',
    },
    {
      pergunta: 'Na nuvem',
      resposta: uso.nuvem
        ? `Cópia cifrada na conta da psicóloga no ${NOME_NUVEM[uso.nuvem]} (operador: ${uso.nuvem === 'google' ? 'Google' : 'Microsoft'}). A chave fica com a psicóloga; o operador não lê o conteúdo.`
        : 'Sincronização desligada: os dados ficam só neste aparelho e nos backups baixados.',
    },
    {
      pergunta: 'Backups',
      resposta: 'Arquivos cifrados baixados pela psicóloga; só abrem com a conta dela.',
    },
  ];
  const compartilhamentos: SecaoTexto['itens'] = [];
  if (uso.agendaGoogle || uso.agendaOutlook) {
    compartilhamentos.push({
      pergunta: 'Agenda',
      resposta: `As sessões vão para a agenda "Psixia" da conta ${[uso.agendaGoogle && 'Google', uso.agendaOutlook && 'Microsoft'].filter(Boolean).join(' e ')} da psicóloga (data, hora e o título escolhido; sem conteúdo clínico). Convite por e-mail ao paciente só quando ela marca.`,
    });
  }
  if (uso.whatsappApi) {
    compartilhamentos.push({
      pergunta: 'WhatsApp automático',
      resposta:
        'Lembretes e campanhas pela API oficial da Meta (operador), com o celular e o primeiro nome do paciente. Sem conteúdo clínico.',
    });
  }
  compartilhamentos.push({
    pergunta: 'Mensagens manuais',
    resposta:
      'WhatsApp e e-mail abertos pela psicóloga, da conta dela, um paciente por vez. O app não envia nada sozinho sem esses serviços ligados.',
  });
  return [
    {
      titulo: 'Controladora',
      itens: [{ pergunta: 'Quem', resposta: `${p.nome}, CRP ${p.crp} · ${contato(p)}` }],
    },
    { titulo: 'Operações de tratamento', itens: operacoes },
    { titulo: 'Onde os dados ficam', itens: onde },
    { titulo: 'Compartilhamentos e operadores', itens: compartilhamentos },
    {
      titulo: 'Segurança',
      itens: [
        {
          pergunta: 'Medidas',
          resposta:
            'Cifra no aparelho e na nuvem, entrada pela conta com verificação em duas etapas recomendada, bloqueio automático por inatividade, lixeira com trava do prazo de guarda.',
        },
      ],
    },
  ];
}

/**
 * Carta à colega que cuidará dos arquivos se a psicóloga não puder mais (Código de Ética, art. 15).
 * Diz a verdade sobre o acesso: não há chave reserva; depende da conta e dos backups.
 */
function cartaDestinoBase(p: Psicologa, d: DestinoArquivos, conta: string | null): SecaoTexto[] {
  const contatoColega = [d.telefone, d.email].filter(Boolean).join(' · ');
  return [
    {
      titulo: 'Para quem é esta carta',
      itens: [
        {
          pergunta: 'Psicóloga responsável indicada',
          resposta: `${d.nome}, CRP ${d.crp}${contatoColega ? ` · ${contatoColega}` : ''}`,
        },
        {
          pergunta: 'Pedido',
          resposta: `Eu, ${p.nome}, CRP ${p.crp}, indico você para cuidar dos meus arquivos de atendimento psicológico caso eu interrompa o trabalho de forma definitiva ou não possa mais fazê-lo, como prevê o art. 15 do Código de Ética Profissional do Psicólogo. Se não for possível, comunique o Conselho Regional de Psicologia, que indicará o destino.`,
        },
      ],
    },
    {
      titulo: 'Onde estão os prontuários',
      itens: [
        {
          pergunta: 'Programa',
          resposta:
            'Os prontuários estão no Psixia, um programa que guarda tudo cifrado. Não existe servidor do Psixia com cópia, nem chave reserva: ninguém, nem o fornecedor do programa, consegue abrir os dados sem o acesso abaixo.',
        },
        {
          pergunta: 'Acesso',
          resposta: conta
            ? `Os dados abrem entrando na minha conta ${conta}. Os arquivos de backup (.psixia) também só abrem com essa mesma conta. Sem acesso a ela, os dados não podem ser abertos.`
            : 'Os dados abrem pela conta Google ou Microsoft que uso no Psixia, e os backups (.psixia) só abrem com essa mesma conta. Sem acesso a ela, os dados não podem ser abertos.',
        },
        {
          pergunta: 'Como deixar o acesso preparado',
          resposta:
            'Guardo, junto desta carta, a orientação de onde estão os backups mais recentes e como a família pode pedir o acesso à minha conta (por exemplo, o Gerenciador de contas inativas do Google, ou o processo da Microsoft para familiares). Eu reviso essa orientação quando troco de conta ou de senha.',
        },
      ],
    },
    {
      titulo: 'O que fazer com os prontuários',
      itens: [
        {
          pergunta: 'Sigilo',
          resposta:
            'Os prontuários são sigilosos. Abra só o necessário para cumprir o destino previsto e informe os pacientes ativos para que continuem o atendimento com quem escolherem.',
        },
        {
          pergunta: 'Guarda',
          resposta:
            'Guarde cada prontuário por no mínimo 5 anos desde o último atendimento (Res. CFP 01/2009) e entregue cópia ao paciente que pedir.',
        },
      ],
    },
  ];
}

// ─── Divulgação ética ────────────────────────────────────────────────────────────────────────

export type ItemChecklist = { id: string; texto: string; ok: boolean | null; dica: string };

/** O checklist de divulgação: o que dá para conferir sozinho vem marcado. */
export function checklistDivulgacao(p: { nome: string; crp: string }): ItemChecklist[] {
  const temNome = !!p.nome.trim();
  const temCrp = !!p.crp.trim();
  return [
    {
      id: 'nome-crp',
      texto: 'Nome e número do CRP em toda divulgação',
      ok: temNome && temCrp,
      dica: 'Código de Ética, art. 20: o nome completo e o CRP aparecem em toda propaganda.',
    },
    {
      id: 'preco',
      texto: 'Sem preço como chamariz (promoção, desconto, "primeira sessão grátis")',
      ok: null,
      dica: 'Art. 20: o psicólogo não divulga preço como forma de propaganda. Valor se combina na conversa.',
    },
    {
      id: 'depoimento',
      texto: 'Sem depoimento de paciente que identifique a pessoa',
      ok: null,
      dica: 'Nada de print de conversa, foto ou nome de paciente, nem relato que permita reconhecer alguém.',
    },
    {
      id: 'promessa',
      texto: 'Sem promessa de resultado ("cura", "garantido em X sessões")',
      ok: null,
      dica: 'Art. 20: não prometer resultados nem fazer sensacionalismo.',
    },
    {
      id: 'online',
      texto: 'Se atende online, cadastro e-Psi em dia',
      ok: null,
      dica: 'Res. CFP 11/2018: o cadastro no e-Psi é condição para o atendimento online.',
    },
  ];
}

export type Bio = { id: string; titulo: string; texto: string; limite: number };

/** Modelos de bio: Instagram (até 150 caracteres) e Perfil de Empresa no Google (até 750). */
export function biosModelo(
  p: {
    nome: string;
    crp: string;
    cidade?: string | null;
    uf?: string | null;
    genero?: Genero;
    titulo?: string | null;
  },
  online: boolean,
): Bio[] {
  const titulo = tituloPsi(p);
  const nome = p.nome.trim() || 'Seu nome';
  const crp = p.crp.trim() || '00/000000';
  const lugar = [p.cidade, p.uf].filter((x) => x?.trim()).join('/');
  const onde = [lugar && `Presencial em ${lugar}`, online && 'online'].filter(Boolean).join(' e ');
  return [
    {
      id: 'instagram',
      titulo: 'Instagram',
      limite: 150,
      texto: [
        `${titulo} · CRP ${crp}`,
        'Psicoterapia para adultos',
        onde || 'Atendimento com hora marcada',
        'Agende pelo link',
      ].join('\n'),
    },
    {
      id: 'google',
      titulo: 'Perfil de Empresa no Google',
      limite: 750,
      texto: `${nome}, ${titulo.toLowerCase()} (CRP ${crp}). Atendimento psicológico para adultos${onde ? `, ${onde.toLowerCase()}` : ''}, com hora marcada. Sessões com sigilo, conforme o Código de Ética do Psicólogo. Para agendar ou tirar dúvidas, entre em contato pelo telefone ou pelo WhatsApp.`,
    },
  ];
}

/** avisoDePrivacidade: com o gênero escolhido em Dados profissionais. */
export function avisoDePrivacidade(p: Psicologa): SecaoTexto[] {
  return avisoDePrivacidadeBase(p).map((sec) => ({
    titulo: flexionar(sec.titulo, p.genero),
    itens: sec.itens.map((i) => ({
      pergunta: flexionar(i.pergunta, p.genero),
      resposta: flexionar(i.resposta, p.genero),
    })),
  }));
}

/** registroDeOperacoes: com o gênero escolhido em Dados profissionais. */
export function registroDeOperacoes(p: Psicologa, uso: UsoDoApp): SecaoTexto[] {
  return registroDeOperacoesBase(p, uso).map((sec) => ({
    titulo: flexionar(sec.titulo, p.genero),
    itens: sec.itens.map((i) => ({
      pergunta: flexionar(i.pergunta, p.genero),
      resposta: flexionar(i.resposta, p.genero),
    })),
  }));
}

/** cartaDestino: com o gênero escolhido em Dados profissionais. */
export function cartaDestino(p: Psicologa, d: DestinoArquivos, conta: string | null): SecaoTexto[] {
  return cartaDestinoBase(p, d, conta).map((sec) => ({
    titulo: flexionar(sec.titulo, p.genero),
    itens: sec.itens.map((i) => ({
      pergunta: flexionar(i.pergunta, p.genero),
      resposta: flexionar(i.resposta, p.genero),
    })),
  }));
}
