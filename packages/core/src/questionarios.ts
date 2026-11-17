// Questionários com pontuação: escalas e inventários (pedido do Bruno, 31/10). A psicóloga monta as
// perguntas, as respostas com pontos e as faixas de resultado; o Psixia soma sozinho e diz em que
// faixa o total caiu.
//
// O app dá só as ferramentas (pedido do Bruno, 01/11): nenhum instrumento real vem pronto, apenas um
// exemplo fictício. Instrumentos como o BAI têm direitos autorais e, no Brasil, testes psicológicos
// são regulados pelo CFP (SATEPSI): a psicóloga monta ou importa o que ela tem direito de usar.

export type OpcaoResposta = { rotulo: string; pontos: number };

export type ItemQuestionario = {
  /** Fixo para sempre: liga a resposta guardada à pergunta, mesmo se a ordem mudar. */
  id: string;
  texto: string;
  /** Respostas só desta pergunta; sem elas, valem as do questionário. */
  opcoes?: OpcaoResposta[];
  /** Pontuação invertida: a resposta de mais pontos vale o mínimo e vice-versa. */
  invertido?: boolean;
  /** Avisa na hora (ex.: item 9 do PHQ-9) quando a resposta vale esses pontos ou mais. */
  alertaAPartirDe?: number;
};

export type TomFaixa = 'sucesso' | 'info' | 'aviso' | 'perigo' | 'neutro';

export type FaixaResultado = {
  /** Inclusivo dos dois lados: 0 a 4, 5 a 9… */
  de: number;
  ate: number;
  rotulo: string;
  /** Interpretação que sai no resultado e no PDF. */
  texto?: string;
  tom?: TomFaixa;
};

export type EstruturaQuestionario = {
  /** O que se lê para o paciente antes das perguntas. */
  instrucao: string;
  opcoes: OpcaoResposta[];
  itens: ItemQuestionario[];
  /** Soma dos pontos (o comum) ou média das respondidas. */
  calculo: 'soma' | 'media';
  faixas: FaixaResultado[];
  /** Fonte, referência e observações da psicóloga (sai no rodapé do resultado). */
  referencia?: string;
};

/** Respostas: para cada pergunta (pelo id), o índice da opção escolhida. */
export type RespostasQuestionario = Record<string, number | null>;

export type ResultadoQuestionario = {
  respondidas: number;
  total: number;
  /** Soma (ou média) dos pontos das respondidas; `null` sem nenhuma resposta. */
  pontuacao: number | null;
  minimo: number;
  maximo: number;
  faixa: FaixaResultado | null;
  completo: boolean;
  /** Perguntas que acenderam o alerta, na ordem do questionário. */
  alertas: { item: number; texto: string; resposta: string }[];
};

export const opcoesDoItem = (e: EstruturaQuestionario, item: ItemQuestionario) =>
  item.opcoes && item.opcoes.length > 0 ? item.opcoes : e.opcoes;

/** Os pontos que uma resposta vale, já com a inversão. */
export function pontosDaResposta(
  e: EstruturaQuestionario,
  item: ItemQuestionario,
  indice: number,
): number | null {
  const opcoes = opcoesDoItem(e, item);
  const o = opcoes[indice];
  if (!o) return null;
  if (!item.invertido) return o.pontos;
  const pts = opcoes.map((x) => x.pontos);
  return Math.min(...pts) + Math.max(...pts) - o.pontos;
}

const arredondar = (n: number) => Math.round(n * 100) / 100;

function limitesDoItem(e: EstruturaQuestionario, item: ItemQuestionario): [number, number] {
  const pts = opcoesDoItem(e, item).map((o) => o.pontos);
  if (pts.length === 0) return [0, 0];
  return [Math.min(...pts), Math.max(...pts)];
}

/** Menor e maior total possível (para a régua do resultado e para conferir as faixas). */
export function limitesDoTotal(e: EstruturaQuestionario): { minimo: number; maximo: number } {
  if (e.itens.length === 0) return { minimo: 0, maximo: 0 };
  const lim = e.itens.map((i) => limitesDoItem(e, i));
  const soma = lim.reduce((a, [mi, ma]) => [a[0] + mi, a[1] + ma], [0, 0]);
  if (e.calculo === 'media')
    return {
      minimo: arredondar(soma[0] / e.itens.length),
      maximo: arredondar(soma[1] / e.itens.length),
    };
  return { minimo: soma[0], maximo: soma[1] };
}

export function faixaDe(e: EstruturaQuestionario, pontuacao: number): FaixaResultado | null {
  const exata = e.faixas.find((f) => pontuacao >= f.de && pontuacao <= f.ate);
  if (exata || e.calculo !== 'media') return exata ?? null;
  // Na média o resultado tem casas decimais e cai entre faixas escritas como "1 a 2" e "3 a 4"
  // (2,5) ou "1 a 1,9" e "2 a 2,9" (1,95). Regra: cada faixa vale até o início da seguinte
  // (de <= valor < de da próxima). Abaixo da primeira ou acima da última continua sem faixa.
  const ordenadas = [...e.faixas].sort((a, b) => a.de - b.de);
  for (const [i, f] of ordenadas.entries()) {
    const proxima = ordenadas[i + 1];
    if (proxima && pontuacao >= f.de && pontuacao < proxima.de) return f;
  }
  return null;
}

/** O cálculo do resultado: total (ou média), faixa e alertas. */
export function calcularResultado(
  e: EstruturaQuestionario,
  respostas: RespostasQuestionario,
): ResultadoQuestionario {
  let soma = 0;
  let respondidas = 0;
  const alertas: ResultadoQuestionario['alertas'] = [];
  e.itens.forEach((item, i) => {
    const r = respostas[item.id];
    if (r === null || r === undefined) return;
    const p = pontosDaResposta(e, item, r);
    if (p === null) return;
    soma += p;
    respondidas++;
    if (item.alertaAPartirDe !== undefined && p >= item.alertaAPartirDe)
      alertas.push({
        item: i + 1,
        texto: item.texto,
        resposta: opcoesDoItem(e, item)[r]?.rotulo ?? '',
      });
  });
  const { minimo, maximo } = limitesDoTotal(e);
  const pontuacao =
    respondidas === 0 ? null : e.calculo === 'media' ? arredondar(soma / respondidas) : soma;
  return {
    respondidas,
    total: e.itens.length,
    pontuacao,
    minimo,
    maximo,
    faixa: pontuacao === null ? null : faixaDe(e, pontuacao),
    completo: respondidas === e.itens.length,
    alertas,
  };
}

export class ErroQuestionario extends Error {
  constructor(public readonly erros: string[]) {
    super(erros.join(' '));
    this.name = 'ErroQuestionario';
  }
}

const numero = (n: unknown) => typeof n === 'number' && Number.isFinite(n);

/** Limpa e confere a estrutura antes de gravar. Lança `ErroQuestionario` com o que falta. */
export function validarEstrutura(e: EstruturaQuestionario): EstruturaQuestionario {
  const erros: string[] = [];
  const limparOpcoes = (ops: OpcaoResposta[] | undefined) =>
    (ops ?? [])
      .map((o) => ({ rotulo: String(o.rotulo ?? '').trim(), pontos: Number(o.pontos) }))
      .filter((o) => o.rotulo !== '' || numero(o.pontos));
  const opcoes = limparOpcoes(e.opcoes);
  const ids = new Set<string>();
  const itens = (e.itens ?? [])
    .map((i) => {
      const proprias = limparOpcoes(i.opcoes);
      const item: ItemQuestionario = { id: String(i.id ?? '').trim(), texto: i.texto.trim() };
      if (proprias.length > 0) item.opcoes = proprias;
      if (i.invertido) item.invertido = true;
      if (numero(i.alertaAPartirDe)) item.alertaAPartirDe = Number(i.alertaAPartirDe);
      return item;
    })
    .filter((i) => i.texto !== '' || i.opcoes);
  if (itens.length === 0) erros.push('Escreva pelo menos uma pergunta.');
  itens.forEach((i, n) => {
    if (!i.id || ids.has(i.id)) i.id = `i${n + 1}-${Math.random().toString(36).slice(2, 8)}`;
    ids.add(i.id);
    if (!i.texto) erros.push(`A pergunta ${n + 1} está sem texto.`);
    const ops = i.opcoes ?? opcoes;
    if (ops.length < 2) erros.push(`A pergunta ${n + 1} precisa de pelo menos duas respostas.`);
  });
  for (const [n, o] of [...opcoes, ...itens.flatMap((i) => i.opcoes ?? [])].entries()) {
    if (!o.rotulo) erros.push(`Uma resposta (nº ${n + 1}) está sem texto.`);
    if (!numero(o.pontos)) erros.push(`A resposta "${o.rotulo}" está sem pontos.`);
  }
  const faixas = (e.faixas ?? [])
    .map((f) => {
      const faixa: FaixaResultado = {
        de: Number(f.de),
        ate: Number(f.ate),
        rotulo: String(f.rotulo ?? '').trim(),
      };
      const texto = f.texto?.trim();
      if (texto) faixa.texto = texto;
      if (f.tom) faixa.tom = f.tom;
      return faixa;
    })
    .filter((f) => f.rotulo !== '' || numero(f.de) || numero(f.ate))
    .sort((a, b) => a.de - b.de);
  faixas.forEach((f, n) => {
    if (!f.rotulo) erros.push(`A faixa ${n + 1} está sem nome.`);
    if (!numero(f.de) || !numero(f.ate))
      erros.push(`A faixa "${f.rotulo}" precisa de "de" e "até".`);
    else if (f.ate < f.de) erros.push(`Na faixa "${f.rotulo}", "até" é menor que "de".`);
    const anterior = faixas[n - 1];
    if (anterior && f.de <= anterior.ate)
      erros.push(`As faixas "${anterior.rotulo}" e "${f.rotulo}" se sobrepõem.`);
  });
  if (erros.length) throw new ErroQuestionario([...new Set(erros)]);
  const limpa: EstruturaQuestionario = {
    instrucao: (e.instrucao ?? '').trim(),
    opcoes,
    itens,
    calculo: e.calculo === 'media' ? 'media' : 'soma',
    faixas,
  };
  const referencia = e.referencia?.trim();
  if (referencia) limpa.referencia = referencia;
  return limpa;
}

/** Faixas que não cobrem algum total possível (aviso, não erro: a psicóloga pode querer assim). */
export function buracosNasFaixas(e: EstruturaQuestionario): string | null {
  if (e.faixas.length === 0) return null;
  const { minimo, maximo } = limitesDoTotal(e);
  if (e.calculo === 'media') {
    // Na média os totais não são inteiros: confere os vazios entre as faixas e as pontas.
    // (O resultado que cair num vazio entre faixas é classificado pela de baixo, ver `faixaDe`.)
    const ordenadas = [...e.faixas].sort((a, b) => a.de - b.de);
    const vazios: string[] = [];
    const primeira = ordenadas[0];
    const ultima = ordenadas.at(-1);
    if (primeira && primeira.de > minimo) vazios.push(`entre ${minimo} e ${primeira.de}`);
    for (const [i, f] of ordenadas.entries()) {
      const proxima = ordenadas[i + 1];
      if (proxima && proxima.de - f.ate > 1e-9) vazios.push(`entre ${f.ate} e ${proxima.de}`);
    }
    if (ultima && ultima.ate < maximo) vazios.push(`entre ${ultima.ate} e ${maximo}`);
    if (vazios.length === 0) return null;
    return `Nenhuma faixa cobre as médias ${vazios.slice(0, 3).join(', ')}${vazios.length > 3 ? '…' : ''} (as médias vão de ${minimo} a ${maximo}).`;
  }
  const passo = e.itens.every((i) => opcoesDoItem(e, i).every((o) => Number.isInteger(o.pontos)))
    ? 1
    : null;
  if (passo === null) return null;
  const faltam: number[] = [];
  for (let t = minimo; t <= maximo && faltam.length < 4; t++) if (!faixaDe(e, t)) faltam.push(t);
  if (faltam.length === 0) return null;
  return `Nenhuma faixa cobre o total ${faltam.join(', ')}${faltam.length === 4 ? '…' : ''} (os totais vão de ${minimo} a ${maximo}).`;
}

// ─── Exemplo ─────────────────────────────────────────────────────────────────────────────────

export type ModeloPronto = {
  origem: string;
  nome: string;
  sigla: string;
  /** Por que está aqui e o que a psicóloga precisa fazer. */
  sobre: string;
  estrutura: EstruturaQuestionario;
};

/**
 * O único questionário que vem com o app (pedido do Bruno, 01/11): FICTÍCIO, só para mostrar as
 * ferramentas (respostas com pontos, pergunta invertida, alerta, faixas com interpretação). Segue o
 * formato comum das escalas de frequência, mas as perguntas foram escritas para o Psixia e não têm
 * validade clínica.
 */
export const MODELOS_PRONTOS: readonly ModeloPronto[] = [
  {
    origem: 'exemplo:ficticio',
    nome: 'Escala Fictícia de Estresse do Dia a Dia (exemplo)',
    sigla: 'EFE',
    sobre:
      'Exemplo fictício para conhecer as ferramentas: 8 perguntas de 0 a 3, uma invertida, uma com alerta e quatro faixas. Sem validade clínica.',
    estrutura: {
      instrucao:
        'Nas últimas duas semanas, com que frequência você passou pelas situações abaixo? Marque uma resposta em cada linha.',
      opcoes: [
        { rotulo: 'Nunca', pontos: 0 },
        { rotulo: 'Às vezes', pontos: 1 },
        { rotulo: 'Frequentemente', pontos: 2 },
        { rotulo: 'Quase sempre', pontos: 3 },
      ],
      itens: [
        { id: 'efe1', texto: 'Senti dificuldade para relaxar depois do trabalho ou dos estudos' },
        { id: 'efe2', texto: 'Fiquei irritado(a) com coisas pequenas' },
        { id: 'efe3', texto: 'Tive pensamentos que não conseguia tirar da cabeça' },
        { id: 'efe4', texto: 'Dormi mal por estar preocupado(a)' },
        { id: 'efe5', texto: 'Senti tensão no corpo ou o coração acelerado sem motivo claro' },
        { id: 'efe6', texto: 'Consegui aproveitar momentos de descanso', invertido: true },
        { id: 'efe7', texto: 'Evitei compromissos por me sentir sobrecarregado(a)' },
        {
          id: 'efe8',
          texto: 'Senti que não daria conta das minhas responsabilidades',
          alertaAPartirDe: 3,
        },
      ],
      calculo: 'soma',
      faixas: [
        {
          de: 0,
          ate: 6,
          rotulo: 'Baixo',
          texto: 'Poucos sinais de estresse no período.',
          tom: 'sucesso',
        },
        {
          de: 7,
          ate: 12,
          rotulo: 'Leve',
          texto: 'Alguns sinais de estresse; vale acompanhar.',
          tom: 'info',
        },
        {
          de: 13,
          ate: 18,
          rotulo: 'Moderado',
          texto: 'Sinais frequentes de estresse; vale aprofundar na sessão.',
          tom: 'aviso',
        },
        {
          de: 19,
          ate: 24,
          rotulo: 'Alto',
          texto: 'Sinais intensos de estresse; vale avaliar com atenção.',
          tom: 'perigo',
        },
      ],
      referencia:
        'Questionário fictício, criado pelo Psixia só como exemplo das ferramentas. Não use para avaliar pacientes.',
    },
  },
];

/** Um questionário vazio, com as respostas de 0 a 3 sugeridas. */
export function estruturaEmBranco(): EstruturaQuestionario {
  return {
    instrucao: '',
    opcoes: [
      { rotulo: 'Nada', pontos: 0 },
      { rotulo: 'Pouco', pontos: 1 },
      { rotulo: 'Moderadamente', pontos: 2 },
      { rotulo: 'Muito', pontos: 3 },
    ],
    itens: [{ id: 'i1', texto: '' }],
    calculo: 'soma',
    faixas: [],
  };
}
