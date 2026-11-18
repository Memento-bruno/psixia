// Perfil no Google (briefing 2, grupo perfil-google, 06/11): monta, a partir dos Dados profissionais
// e do horário de atendimento, o que a psicóloga copia para o Perfil da Empresa no Google (grátis):
// nome, categoria, descrição, serviços, horário, link de agendamento e as fotos. Nada é enviado ao
// Google pelo Psixia. A descrição segue as regras de publicidade do psicólogo (Código de Ética,
// art. 20, e Resolução CFP 03/2007): sem promessa de cura ou de resultado, sem depoimento, sem preço
// como propaganda e sem superlativo. Puro para testar.

import { faixasDoDia, type HorarioAtendimento } from '@psixia/core';
import type { ModalidadePerfil } from '../banco/perfilGoogle';
import type { DadosProfissional } from '../banco/profissional';

export const LINK_CRIAR_PERFIL = 'https://business.google.com/create';
/** O Google aceita até 750 caracteres na descrição. */
export const LIMITE_DESCRICAO = 750;
export const CATEGORIA_PRINCIPAL = 'Psicólogo';
export const CATEGORIA_EXTRA = 'Psicoterapeuta';

export type Servico = { id: string; nome: string; descricao: string };

/** Serviços comuns; ela marca os que oferece. Descrições curtas, sem preço e sem promessa. */
export const SERVICOS: readonly Servico[] = [
  {
    id: 'adultos',
    nome: 'Psicoterapia individual para adultos',
    descricao: 'Sessões individuais com hora marcada, em ambiente reservado e com sigilo.',
  },
  {
    id: 'adolescentes',
    nome: 'Psicoterapia para adolescentes',
    descricao: 'Atendimento de adolescentes, com conversas de orientação com a família.',
  },
  {
    id: 'criancas',
    nome: 'Atendimento infantil',
    descricao: 'Atendimento de crianças, com encontros de orientação com os responsáveis.',
  },
  {
    id: 'casal',
    nome: 'Psicoterapia de casal',
    descricao: 'Sessões com o casal, para conversar sobre a relação.',
  },
  {
    id: 'pais',
    nome: 'Orientação de pais',
    descricao: 'Encontros com pais e responsáveis sobre o desenvolvimento dos filhos.',
  },
  {
    id: 'online',
    nome: 'Psicoterapia online',
    descricao: 'Sessões por videochamada, com o mesmo sigilo do atendimento presencial.',
  },
  {
    id: 'avaliacao',
    nome: 'Avaliação psicológica',
    descricao: 'Avaliação com entrevistas e instrumentos aprovados pelo CFP, com devolutiva.',
  },
  {
    id: 'orientacao-profissional',
    nome: 'Orientação profissional',
    descricao: 'Encontros para pensar a escolha ou a mudança de carreira.',
  },
];

export type Foto = { id: string; nome: string; dica: string; soPresencial?: boolean };

export const FOTOS: readonly Foto[] = [
  {
    id: 'perfil',
    nome: 'Sua foto profissional',
    dica: 'Rosto bem visível, fundo neutro. Vai como foto do perfil.',
  },
  {
    id: 'logo',
    nome: 'Logo do consultório',
    dica: 'Se tiver. Quadrado, com fundo liso.',
  },
  {
    id: 'capa',
    nome: 'Foto de capa',
    dica: 'Horizontal: a sala de atendimento ou uma imagem com a cor do consultório.',
  },
  {
    id: 'fachada',
    nome: 'Entrada do prédio',
    dica: 'Ajuda quem vai pela primeira vez a achar o lugar.',
    soPresencial: true,
  },
  {
    id: 'sala-espera',
    nome: 'Sala de espera',
    dica: 'Vazia, sem ninguém aparecendo.',
    soPresencial: true,
  },
  {
    id: 'sala',
    nome: 'Sala de atendimento',
    dica: 'Sem pacientes, sem papéis, agenda ou tela com nomes à vista.',
    soPresencial: true,
  },
];

/** As fotos que fazem sentido para a modalidade (quem atende só online não tem sala para mostrar). */
export const fotosDa = (modalidade: ModalidadePerfil | null): Foto[] =>
  FOTOS.filter((f) => !(f.soPresencial && modalidade === 'online'));

/** O passo a passo para criar o perfil, do jeito que o Google pergunta. */
export const PASSOS_PERFIL_GOOGLE: readonly string[] = [
  'Abra o Perfil da Empresa no Google com a conta Google que você usa no consultório e digite o nome de exibição.',
  'Na categoria, digite "Psicólogo" e escolha na lista. Depois dá para acrescentar "Psicoterapeuta".',
  'Quando o Google perguntar se os clientes visitam um local, responda "Sim" só se você recebe no consultório. Se o endereço é da sua casa, leia o aviso sobre endereço aqui embaixo.',
  'Informe o telefone e, no site, o seu link de agendamento.',
  'Faça a verificação que o Google pedir (vídeo do local, ligação ou código). Pode levar alguns dias.',
  'Com o perfil verificado, em "Editar perfil" cole a descrição, o horário e os serviços, e coloque as fotos.',
];

const DIAS_SEMANA = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

/**
 * O horário dia a dia, de segunda a domingo, como o Google pergunta. Vários períodos (e as pausas)
 * viram vários horários no mesmo dia; o que passa da meia-noite fica no dia em que começa, como o
 * Google aceita (`20:00 às 02:00`).
 */
export function horarioPorDia(
  h: HorarioAtendimento | null,
): { dia: string; horario: string }[] | null {
  if (!h?.semana.some((ps) => ps.length)) return null;
  return [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const faixas = faixasDoDia(h.semana[d] ?? []);
    return {
      dia: DIAS_SEMANA[d] as string,
      horario: faixas.length ? faixas.join(', ') : 'Fechado',
    };
  });
}

export function horarioTexto(e: HorarioAtendimento | null): string | null {
  return (
    horarioPorDia(e)
      ?.map((h) => `${h.dia}: ${h.horario}`)
      .join('\n') ?? null
  );
}

const minuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Corta no fim da última frase que cabe; sem frase inteira, corta no limite. */
export function limitarDescricao(texto: string, limite = LIMITE_DESCRICAO): string {
  const t = texto.trim();
  if (t.length <= limite) return t;
  const corte = t.slice(0, limite);
  const fim = Math.max(corte.lastIndexOf('. '), corte.lastIndexOf('.\n'));
  return fim > limite / 2 ? corte.slice(0, fim + 1) : corte.trimEnd();
}

export type DadosDescricao = {
  profissional: DadosProfissional | null;
  modalidade: ModalidadePerfil | null;
  temas: string | null;
  servicos: readonly string[];
  linkAgendamento: string | null;
};

/** A descrição montada pelo Psixia, que ela revisa antes de colar. */
export function descricaoSugerida(d: DadosDescricao): string {
  const nome = d.profissional?.nome?.trim() || '[seu nome]';
  const crp = d.profissional?.crp?.trim() || '[número do CRP]';
  const cidade = [d.profissional?.cidade?.trim(), d.profissional?.uf?.trim()]
    .filter(Boolean)
    .join('/');
  const em = cidade ? ` em ${cidade}` : '';
  const onde =
    d.modalidade === 'ambos'
      ? `Atendimento psicológico presencial${em} e online, por videochamada.`
      : d.modalidade === 'online'
        ? 'Atendimento psicológico online, por videochamada.'
        : d.modalidade === 'presencial'
          ? `Atendimento psicológico presencial${em}.`
          : `Atendimento psicológico${em}.`;
  const servicos = SERVICOS.filter((s) => d.servicos.includes(s.id)).map((s) => minuscula(s.nome));
  const frases = [
    `${nome}, psicóloga clínica, CRP ${crp}.`,
    onde,
    d.temas?.trim() ? `Público e temas: ${d.temas.trim().replace(/\.$/, '')}.` : null,
    servicos.length ? `Serviços: ${servicos.join(', ')}.` : null,
    'Sessões com hora marcada, em ambiente reservado e com sigilo profissional, como pede o Código de Ética do psicólogo.',
    d.linkAgendamento?.trim()
      ? 'Para marcar um horário, use o link de agendamento ou mande uma mensagem.'
      : 'Para marcar um horário, ligue ou mande uma mensagem.',
  ];
  return limitarDescricao(frases.filter(Boolean).join(' '));
}

export type AvisoPublicidade = { id: string; texto: string };

const PROMESSA =
  /\b(cura|curar|curo|curamos|cure)\b|\bgarant\w*\s+(\S+\s+){0,2}(resultado|cura|melhora|sucesso|mudança)|\b100\s?%|resultados?\s+(rápid|garantid|imediat)\w*|\bem poucas sessões\b|\bacab(ar|e|a)\s+(de vez\s+)?com\b|\belimin\w+\b|\bdefinitivamente\b|\bpara sempre\b/i;
const DEPOIMENTO =
  /depoimento|relatos?\s+de\s+pacientes|(meus|minhas)\s+(pacientes|clientes)\s+(dizem|falam|contam|aprovam|recomendam)|avalia[çc](ão|ões)\s+de\s+pacientes|recomendad[ao]s?\s+por\s+pacientes|clientes\s+satisfeitos|pacientes\s+satisfeitos/i;
const PRECO =
  /R\$|\breais\b|promo[çc](ão|ões|ional)|desconto|gr[áa]tis|gratuit\w*|\bpreços?\b|\bbarat\w*|valor(es)?\s+(acess[íi]ve(l|is)|baixos?|promocional|social)|\bpacotes?\b|\bsem custo\b|\bparcel\w*/i;
const SUPERLATIVO =
  /\b(o|a)\s+melhor\b|\bmelhores\b|\bn[úu]mero\s+1\b|\bn[ºo°]\s?1\b|\b(o|a)\s+[úu]nic[oa]\b|\breferência\s+(em|no|na)\b|\bmais\s+(procurad[ao]|recomendad[ao]|experiente)\b/i;
const ESPECIALISTA = /\bespecialista\b/i;

/**
 * Confere a descrição com as regras de publicidade do psicólogo. É uma ajuda, não um parecer:
 * ela continua responsável pelo texto.
 */
export function conferirPublicidade(texto: string, crp: string | null): AvisoPublicidade[] {
  const t = texto.trim();
  const avisos: AvisoPublicidade[] = [];
  if (!t) return [{ id: 'vazio', texto: 'A descrição está vazia.' }];
  if (t.length > LIMITE_DESCRICAO)
    avisos.push({
      id: 'tamanho',
      texto: `Passa de ${LIMITE_DESCRICAO} caracteres: o Google não aceita o texto inteiro.`,
    });
  if (PROMESSA.test(t))
    avisos.push({
      id: 'promessa',
      texto: 'Promessa de cura ou de resultado: o Código de Ética não permite prever resultados.',
    });
  if (DEPOIMENTO.test(t))
    avisos.push({
      id: 'depoimento',
      texto: 'Depoimento ou opinião de paciente não pode entrar na divulgação.',
    });
  if (PRECO.test(t))
    avisos.push({
      id: 'preco',
      texto: 'Preço, desconto ou promoção não pode ser usado como propaganda.',
    });
  if (SUPERLATIVO.test(t))
    avisos.push({
      id: 'superlativo',
      texto: 'Comparação ou superlativo ("a melhor", "a única") é divulgação sensacionalista.',
    });
  if (ESPECIALISTA.test(t))
    avisos.push({
      id: 'especialista',
      texto: 'Use "especialista" só se tiver o título de especialista registrado no CFP.',
    });
  const numeroCrp = (crp ?? '').replace(/\D/g, '');
  if (numeroCrp && !t.replace(/\D/g, '').includes(numeroCrp))
    avisos.push({
      id: 'crp',
      texto: 'Inclua o número do CRP: toda divulgação leva o nome e o CRP.',
    });
  if (/\p{Extended_Pictographic}/u.test(t))
    avisos.push({ id: 'emoji', texto: 'Tire os emojis: o Google pode recusar a descrição.' });
  return avisos;
}

/** A instrução da IA do aparelho, com as mesmas regras da conferência. */
export const INSTRUCAO_DESCRICAO =
  'Você ajuda uma psicóloga clínica brasileira a escrever a descrição do perfil do consultório no ' +
  'Google. Escreva um texto corrido, em português do Brasil, simples e acolhedor, com no máximo ' +
  '650 caracteres. Comece com o nome e o número do CRP. Use só os dados recebidos: não invente ' +
  'formação, abordagem, especialidade, endereço ou experiência. Siga as regras de publicidade do ' +
  'Conselho Federal de Psicologia: não prometa cura nem resultado, não use depoimentos, não fale ' +
  'de preço, desconto ou promoção, não use superlativos como "a melhor" ou "a única", não use a ' +
  'palavra especialista e não use emojis. Responda só com o texto da descrição, sem título, sem ' +
  'aspas e sem comentários.';

/** Os dados que vão para a IA do aparelho (nada sai dele). */
export function entradaDaIA(d: DadosDescricao): string {
  const p = d.profissional;
  const servicos = SERVICOS.filter((s) => d.servicos.includes(s.id)).map((s) => s.nome);
  return [
    `Nome: ${p?.nome?.trim() || '[seu nome]'}`,
    `CRP: ${p?.crp?.trim() || '[número do CRP]'}`,
    p?.cidade ? `Cidade: ${[p.cidade, p.uf].filter(Boolean).join('/')}` : null,
    `Modalidade: ${
      d.modalidade === 'ambos'
        ? 'presencial e online'
        : d.modalidade === 'online'
          ? 'só online, por videochamada'
          : d.modalidade === 'presencial'
            ? 'presencial'
            : 'não informada'
    }`,
    d.temas?.trim() ? `Público e temas: ${d.temas.trim()}` : null,
    servicos.length ? `Serviços: ${servicos.join('; ')}` : null,
    d.linkAgendamento?.trim() ? 'Tem link de agendamento on-line.' : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** A resposta da IA, limpa: sem aspas em volta, sem título, no limite do Google. */
export function limparRespostaIA(r: string): string {
  return limitarDescricao(
    r
      .trim()
      .replace(/^(descri[çc][ãa]o|texto)\s*:\s*/i, '')
      .replace(/^["“'](.*)["”']$/s, '$1')
      .replace(/\*\*/g, '')
      .trim(),
  );
}
