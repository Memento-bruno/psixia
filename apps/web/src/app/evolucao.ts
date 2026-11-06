// Evolução estruturada (06/11): a partir das anotações e da transcrição, a IA do aparelho propõe a
// evolução num modelo (Evolução CFP, SOAP, DAP, BIRP ou um modelo da própria psicóloga). A
// psicóloga revisa parte por parte antes de usar; o texto final vai para o campo Evolução da
// sessão, com o nome de cada parte em uma linha, e continua sendo texto comum (busca, PDF,
// sincronização e palavras frequentes funcionam igual).
import { REGRAS } from './ia';

export type IdModeloEvolucao = 'cfp' | 'soap' | 'dap' | 'birp';
export type EscolhaModelo = IdModeloEvolucao | 'proprio';

export type ModeloEvolucao = {
  nome: string;
  /** O que cada parte pede (vai para a IA e para a dica do campo). */
  secoes: readonly { titulo: string; dica: string }[];
  /** Explicação curta, no ⓘ. */
  sobre: string;
};

export const MODELOS_EVOLUCAO: Readonly<Record<IdModeloEvolucao, ModeloEvolucao>> = {
  cfp: {
    nome: 'Evolução CFP',
    sobre:
      'Segue o que a Resolução CFP nº 01/2009 pede no registro documental: a demanda e os objetivos, a evolução do trabalho com os procedimentos usados e os encaminhamentos.',
    secoes: [
      {
        titulo: 'Demanda e objetivo da sessão',
        dica: 'o que a pessoa trouxe e o que se buscou nesta sessão',
      },
      { titulo: 'Procedimentos e técnicas', dica: 'o que foi feito e com que recursos técnicos' },
      { titulo: 'Observações', dica: 'como a pessoa estava e o que chamou atenção' },
      { titulo: 'Encaminhamentos', dica: 'combinados, tarefas, próximos passos e encaminhamentos' },
    ],
  },
  soap: {
    nome: 'SOAP',
    sobre: 'Subjetivo, Objetivo, Avaliação e Plano.',
    secoes: [
      { titulo: 'Subjetivo', dica: 'o que a pessoa relatou, com as palavras dela' },
      { titulo: 'Objetivo', dica: 'o que foi observado na sessão' },
      { titulo: 'Avaliação', dica: 'a leitura clínica da psicóloga sobre a sessão' },
      { titulo: 'Plano', dica: 'próximos passos, tarefas e combinados' },
    ],
  },
  dap: {
    nome: 'DAP',
    sobre: 'Dados, Avaliação e Plano.',
    secoes: [
      { titulo: 'Dados', dica: 'o que foi relatado e observado' },
      { titulo: 'Avaliação', dica: 'a leitura clínica da psicóloga' },
      { titulo: 'Plano', dica: 'próximos passos, tarefas e combinados' },
    ],
  },
  birp: {
    nome: 'BIRP',
    sobre: 'Comportamento, Intervenção, Resposta e Plano.',
    secoes: [
      { titulo: 'Comportamento', dica: 'como a pessoa chegou e o que trouxe' },
      { titulo: 'Intervenção', dica: 'o que a psicóloga fez na sessão' },
      { titulo: 'Resposta', dica: 'como a pessoa respondeu às intervenções' },
      { titulo: 'Plano', dica: 'próximos passos, tarefas e combinados' },
    ],
  },
};

/** O que fica em Configurações: o modelo que já vem escolhido e o modelo próprio. */
export type PreferenciasEvolucao = {
  padrao: EscolhaModelo;
  proprio: { nome: string; secoes: string[] } | null;
};

export const PREFERENCIAS_PADRAO: PreferenciasEvolucao = { padrao: 'cfp', proprio: null };

/** O modelo escolhido, com o próprio da psicóloga quando é ele. */
export function modeloEscolhido(
  escolha: EscolhaModelo,
  prefs: PreferenciasEvolucao,
): ModeloEvolucao {
  if (escolha === 'proprio' && prefs.proprio?.secoes.length)
    return {
      nome: prefs.proprio.nome,
      sobre: 'O seu modelo, montado em Configurações › Transcrição e IA.',
      secoes: prefs.proprio.secoes.map((titulo) => ({ titulo, dica: '' })),
    };
  return MODELOS_EVOLUCAO[escolha === 'proprio' ? 'cfp' : escolha];
}

export function instrucaoEvolucao(m: ModeloEvolucao): string {
  const partes = m.secoes.map((s) => `## ${s.titulo}${s.dica ? `\n(${s.dica})` : ''}`).join('\n');
  return (
    'Você ajuda uma psicóloga clínica a escrever a evolução de uma sessão no prontuário. ' +
    `Use o modelo "${m.nome}". A partir das anotações e da transcrição que ela mandar, escreva ` +
    'cada parte abaixo, nesta ordem, começando cada uma com a linha "## " e o nome exato da parte. ' +
    'Texto em terceira pessoa, objetivo e curto. Se não houver nada sobre uma parte, escreva ' +
    `"Não registrado.". Partes:\n${partes}\n${REGRAS}`
  );
}

/** O que vai para a IA: anotações, transcrição e o objetivo, cada um marcado. */
export function entradaEvolucao(c: {
  anotacoes: string;
  objetivo?: string | undefined;
  observacoes?: string | undefined;
}) {
  return [
    c.objetivo?.trim() && `Objetivo anotado: ${c.objetivo.trim()}`,
    c.anotacoes.trim() && `Anotações e transcrição da sessão:\n${c.anotacoes.trim()}`,
    c.observacoes?.trim() && `Observações: ${c.observacoes.trim()}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

const normal = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Separa um texto em partes pelos títulos do modelo: linhas "## Título", "Título:" ou "**Título**"
 * (o que a IA costuma devolver, e o que `montarEvolucao` escreve). Sem nenhum título reconhecido,
 * devolve `null`.
 */
export function separarPartes(texto: string, titulos: readonly string[]): string[] | null {
  const alvo = titulos.map(normal);
  const partes: string[][] = titulos.map(() => []);
  let atual = -1;
  let achou = false;
  for (const linha of texto.split('\n')) {
    const nucleo = linha
      .trim()
      .replace(/^#{1,4}\s*/, '')
      .replace(/^[-*]\s+(?=\*\*)/, '');
    const doisPontos = nucleo.indexOf(':');
    const cabeca = normal(
      (doisPontos >= 0 ? nucleo.slice(0, doisPontos) : nucleo).replace(/\*/g, ''),
    );
    const i = cabeca ? alvo.indexOf(cabeca) : -1;
    if (i >= 0) {
      atual = i;
      achou = true;
      const resto = doisPontos >= 0 ? nucleo.slice(doisPontos + 1).replace(/^\s*\**\s*/, '') : '';
      if (resto.trim()) partes[i]?.push(resto.trim());
      continue;
    }
    if (atual >= 0) partes[atual]?.push(linha);
  }
  if (!achou) return null;
  return partes.map((p) => {
    const t = p.join('\n').trim();
    return /^n[ãa]o registrado\.?$/i.test(t) ? '' : t;
  });
}

/** A resposta da IA, parte por parte. Sem títulos, tudo vai na primeira parte. */
export function lerRespostaIA(texto: string, m: ModeloEvolucao): string[] {
  const titulos = m.secoes.map((s) => s.titulo);
  return separarPartes(texto, titulos) ?? [texto.trim(), ...titulos.slice(1).map(() => '')];
}

/** A evolução final, como fica no campo: cada parte com o nome dela em uma linha. */
export function montarEvolucao(m: ModeloEvolucao, partes: readonly string[]): string {
  return m.secoes
    .map((s, i) => [s.titulo, (partes[i] ?? '').trim()] as const)
    .filter(([, t]) => t)
    .map(([titulo, t]) => `${titulo}:\n${t}`)
    .join('\n\n');
}

/** As partes de uma evolução que já está no campo, quando ela foi escrita neste modelo. */
export function partesDoCampo(texto: string, m: ModeloEvolucao): string[] | null {
  if (!texto.trim()) return null;
  return separarPartes(
    texto,
    m.secoes.map((s) => s.titulo),
  );
}
