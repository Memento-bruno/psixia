// Medida curta de aliança terapêutica no fim da sessão: instrumento PRÓPRIO do Psixia (06/11),
// escrito para o app, sem copiar escalas que têm dono (ORS, SRS, WAI). Quatro perguntas de 0 a 10
// sobre como a pessoa saiu da sessão. Não é teste psicológico nem tem norma: serve para a
// psicóloga acompanhar a parceria ao longo do tempo e conversar sobre ela.

export type ItemAlianca = {
  /** Nome curto, para o gráfico e a lista. */
  nome: string;
  /** A pergunta como o paciente lê. */
  pergunta: string;
  /** O que significa 0 e 10. */
  zero: string;
  dez: string;
};

export const ITENS_ALIANCA: readonly ItemAlianca[] = [
  {
    nome: 'Franqueza',
    pergunta: 'Hoje, quanto você se sentiu à vontade para falar com franqueza?',
    zero: 'Nada à vontade',
    dez: 'Totalmente à vontade',
  },
  {
    nome: 'Parceria',
    pergunta: 'Quanto sentiu que nós duas partes trabalhamos juntas, como uma equipe?',
    zero: 'Nada',
    dez: 'Muito',
  },
  {
    nome: 'Rumo',
    pergunta: 'Quanto está claro para você para onde a terapia está indo?',
    zero: 'Nada claro',
    dez: 'Muito claro',
  },
  {
    nome: 'Vontade de seguir',
    pergunta: 'Com quanta vontade você sai daqui para continuar o processo?',
    zero: 'Nenhuma',
    dez: 'Muita',
  },
];

export const NOME_INSTRUMENTO = 'Parceria na sessão (Psixia)';

/** Média com uma casa decimal. */
export function mediaAlianca(respostas: readonly number[]): number {
  if (!respostas.length) return 0;
  return Math.round((respostas.reduce((a, b) => a + b, 0) / respostas.length) * 10) / 10;
}

/**
 * Queda que vale olhar: média de agora pelo menos 2 pontos abaixo da média das três anteriores.
 * É só um lembrete para conversar sobre a parceria, não um resultado.
 */
export function quedaNaAlianca(medias: readonly number[]): boolean {
  if (medias.length < 2) return false;
  const atual = medias.at(-1) as number;
  const antes = medias.slice(-4, -1);
  const base = antes.reduce((a, b) => a + b, 0) / antes.length;
  return base - atual >= 2;
}
