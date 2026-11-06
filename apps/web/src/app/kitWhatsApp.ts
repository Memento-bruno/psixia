// Kit WhatsApp Business (Grupo F, pedido do Bruno, 06/11): os textos prontos para a psicóloga
// colar no app WhatsApp Business (grátis): saudação, mensagem de ausência, respostas rápidas e
// etiquetas. Os dados vêm de Dados profissionais e das preferências da agenda. Nada é enviado pelo
// Psixia. Sem preço como propaganda (Código de Ética do psicólogo, art. 20). Puro para testar.
import type { Expediente } from '../banco/preferenciasAtendimento';
import type { DadosProfissional } from '../banco/profissional';

export type TextoKit = {
  id: string;
  titulo: string;
  /** O atalho da resposta rápida (sem a barra), quando é resposta rápida. */
  atalho?: string;
  texto: string;
  /** Onde colar no WhatsApp Business. */
  onde: string;
};

const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** `seg a sex, das 08:00 às 18:00` (dias seguidos viram faixa). */
export function expedienteTexto(e: Expediente | null): string | null {
  if (!e?.dias.length) return null;
  const d = [...e.dias].sort();
  const seguidos = d.every((x, i) => i === 0 || x === (d[i - 1] as number) + 1);
  const dias =
    d.length === 1
      ? DIAS[d[0] as number]
      : seguidos && d.length > 2
        ? `${DIAS[d[0] as number]} a ${DIAS[d.at(-1) as number]}`
        : `${d
            .slice(0, -1)
            .map((x) => DIAS[x])
            .join(', ')} e ${DIAS[d.at(-1) as number]}`;
  return `${dias}, das ${e.de} às ${e.ate}`;
}

export function enderecoTexto(p: DadosProfissional | null): string | null {
  if (!p?.logradouro) return null;
  const rua = [p.logradouro, p.numero].filter(Boolean).join(', ');
  const cidade = [p.cidade, p.uf].filter(Boolean).join('/');
  return [rua, cidade].filter(Boolean).join(' – ');
}

export function textosDoKit(a: {
  profissional: DadosProfissional | null;
  linkAgendamento: string | null;
  chavePix: string | null;
  expediente: Expediente | null;
}): TextoKit[] {
  const nome = a.profissional?.nome?.trim() || '[seu nome]';
  const crp = a.profissional?.crp?.trim() ? ` (CRP ${a.profissional.crp.trim()})` : '';
  const link = a.linkAgendamento?.trim() || null;
  const horario = expedienteTexto(a.expediente);
  const endereco = enderecoTexto(a.profissional) ?? '[endereço do consultório]';
  const pix = a.chavePix?.trim() || '[sua chave Pix]';
  const marcar = link
    ? `Se preferir, escolha um horário livre por aqui: ${link}`
    : 'Me diga os dias e horários que funcionam para você.';
  return [
    {
      id: 'saudacao',
      titulo: 'Mensagem de saudação',
      texto: `Olá! Aqui é ${nome}, psicóloga${crp}. Agradeço o contato!\nRespondo assim que possível${horario ? `, no horário de atendimento (${horario})` : ''}.\n${marcar}`,
      onde: 'Ferramentas comerciais › Mensagem de saudação',
    },
    {
      id: 'ausencia',
      titulo: 'Mensagem de ausência',
      texto: `Olá! No momento estou fora do horário de atendimento${horario ? ` (${horario})` : ''}. Respondo assim que voltar.\nSe for uma emergência, ligue para o SAMU (192) ou para o CVV (188), que atende 24 horas.`,
      onde: 'Ferramentas comerciais › Mensagem de ausência (escolha "Fora do horário comercial")',
    },
    {
      id: 'valores',
      titulo: 'Valores e forma de pagamento',
      atalho: 'valores',
      texto: `Que bom que você quer começar! Os valores e a forma de pagamento eu explico numa conversa individual, por aqui mesmo, junto com os horários disponíveis. Podemos conversar?`,
      onde: 'Ferramentas comerciais › Respostas rápidas',
    },
    {
      id: 'endereco',
      titulo: 'Endereço do consultório',
      atalho: 'endereco',
      texto: `O consultório fica em ${endereco}.\nQuando chegar, é só me avisar por aqui.`,
      onde: 'Ferramentas comerciais › Respostas rápidas',
    },
    {
      id: 'online',
      titulo: 'Atendimento online',
      atalho: 'online',
      texto:
        'Atendo também online, por videochamada. Perto do horário eu envio o link da chamada por aqui. Para a sessão, escolha um lugar reservado, com boa internet e, se puder, fone de ouvido.',
      onde: 'Ferramentas comerciais › Respostas rápidas',
    },
    {
      id: 'remarcar',
      titulo: 'Remarcar sessão',
      atalho: 'remarcar',
      texto: `Sem problema, vamos remarcar. ${marcar}`,
      onde: 'Ferramentas comerciais › Respostas rápidas',
    },
    {
      id: 'pix',
      titulo: 'Chave Pix',
      atalho: 'pix',
      texto: `Segue a chave Pix para o pagamento: ${pix}\nEm nome de: ${nome}\nDepois, se puder, me envie o comprovante por aqui. Obrigada!`,
      onde: 'Ferramentas comerciais › Respostas rápidas',
    },
  ];
}

/** Etiquetas sugeridas, na ordem do caminho de quem chega. */
export const ETIQUETAS_SUGERIDAS: readonly { nome: string; uso: string }[] = [
  { nome: 'Novo contato', uso: 'mandou a primeira mensagem' },
  { nome: 'Lista de espera', uso: 'quer horário e ainda não tem' },
  { nome: 'Primeira sessão marcada', uso: 'já tem o primeiro horário' },
  { nome: 'Paciente', uso: 'em atendimento' },
  { nome: 'Pagamento pendente', uso: 'falta pagar uma sessão' },
  { nome: 'Remarcar', uso: 'pediu para trocar o horário' },
];

/** O passo a passo para ligar tudo no app WhatsApp Business. */
export const PASSOS_WHATSAPP_BUSINESS: readonly string[] = [
  'Instale o WhatsApp Business (grátis) no celular do consultório. Dá para levar o número que você já usa: o app pergunta na hora de entrar.',
  'Abra Configurações › Ferramentas comerciais › Perfil comercial e preencha o nome, a categoria (Saúde), o endereço, o horário de atendimento e o e-mail. No site, cole o link da sua página de agendamento, se tiver.',
  'Em Ferramentas comerciais › Mensagem de saudação, ligue e cole o texto de saudação daqui.',
  'Em Ferramentas comerciais › Mensagem de ausência, ligue, escolha "Fora do horário comercial" e cole o texto de ausência.',
  'Em Ferramentas comerciais › Respostas rápidas, toque em + para cada resposta: cole o texto e use o atalho daqui (por exemplo, valores). Na conversa, digite / e o atalho para enviar.',
  'Em Ferramentas comerciais › Etiquetas, crie as etiquetas sugeridas. Para marcar uma conversa, segure-a e toque no ícone de etiqueta.',
];
