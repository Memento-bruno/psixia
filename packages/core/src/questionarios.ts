// Questionários com pontuação: escalas e inventários (pedido do Bruno, 31/10). A psicóloga monta as
// perguntas, as respostas com pontos e as faixas de resultado; o Psixia soma sozinho e diz em que
// faixa o total caiu.
//
// Direitos autorais: instrumentos como o BAI e o BDI (Beck) têm dono (Pearson, Casa do Psicólogo) e,
// no Brasil, testes psicológicos são regulados pelo CFP (SATEPSI). Por isso o app NÃO traz o texto
// deles: traz a estrutura (quantas perguntas, de quanto a quanto, faixas) para a psicóloga digitar
// os itens da cópia licenciada dela. Prontos, só os de domínio público (GAD-7 e PHQ-9, da Pfizer,
// livres para uso, em português do Brasil).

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
  return e.faixas.find((f) => pontuacao >= f.de && pontuacao <= f.ate) ?? null;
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
  if (e.faixas.length === 0 || e.calculo === 'media') return null;
  const { minimo, maximo } = limitesDoTotal(e);
  const passo = e.itens.every((i) => opcoesDoItem(e, i).every((o) => Number.isInteger(o.pontos)))
    ? 1
    : null;
  if (passo === null) return null;
  const faltam: number[] = [];
  for (let t = minimo; t <= maximo && faltam.length < 4; t++) if (!faixaDe(e, t)) faltam.push(t);
  if (faltam.length === 0) return null;
  return `Nenhuma faixa cobre o total ${faltam.join(', ')}${faltam.length === 4 ? '…' : ''} (os totais vão de ${minimo} a ${maximo}).`;
}

// ─── Modelos prontos ─────────────────────────────────────────────────────────────────────────

const FREQUENCIA_2_SEMANAS: OpcaoResposta[] = [
  { rotulo: 'Nenhuma vez', pontos: 0 },
  { rotulo: 'Vários dias', pontos: 1 },
  { rotulo: 'Mais da metade dos dias', pontos: 2 },
  { rotulo: 'Quase todos os dias', pontos: 3 },
];

const itens = (prefixo: string, textos: string[]): ItemQuestionario[] =>
  textos.map((texto, i) => ({ id: `${prefixo}${i + 1}`, texto }));

export type ModeloPronto = {
  origem: string;
  nome: string;
  sigla: string;
  /** Por que está aqui e o que a psicóloga precisa fazer. */
  sobre: string;
  /** Domínio público (com texto) ou só a estrutura (itens a preencher). */
  dominioPublico: boolean;
  estrutura: EstruturaQuestionario;
};

export const MODELOS_PRONTOS: readonly ModeloPronto[] = [
  {
    origem: 'exemplo:gad7',
    nome: 'Transtorno de Ansiedade Generalizada (GAD-7)',
    sigla: 'GAD-7',
    sobre: 'Rastreio de ansiedade, 7 perguntas. Domínio público: pode usar como está.',
    dominioPublico: true,
    estrutura: {
      instrucao:
        'Durante as últimas 2 semanas, com que frequência você foi incomodado(a) pelos problemas abaixo?',
      opcoes: FREQUENCIA_2_SEMANAS,
      itens: itens('gad', [
        'Sentir-se nervoso(a), ansioso(a) ou muito tenso(a)',
        'Não ser capaz de impedir ou de controlar as preocupações',
        'Preocupar-se muito com diversas coisas',
        'Dificuldade para relaxar',
        'Ficar tão agitado(a) que se torna difícil permanecer sentado(a)',
        'Ficar facilmente aborrecido(a) ou irritado(a)',
        'Sentir medo como se algo horrível fosse acontecer',
      ]),
      calculo: 'soma',
      faixas: [
        { de: 0, ate: 4, rotulo: 'Mínima', tom: 'sucesso' },
        { de: 5, ate: 9, rotulo: 'Leve', tom: 'info' },
        { de: 10, ate: 14, rotulo: 'Moderada', tom: 'aviso' },
        { de: 15, ate: 21, rotulo: 'Grave', tom: 'perigo' },
      ],
      referencia:
        'Spitzer, Kroenke, Williams e Löwe (2006). Desenvolvido com apoio da Pfizer; uso livre, sem necessidade de autorização. Rastreio: não substitui a avaliação clínica.',
    },
  },
  {
    origem: 'exemplo:phq9',
    nome: 'Questionário sobre a Saúde do Paciente (PHQ-9)',
    sigla: 'PHQ-9',
    sobre: 'Rastreio de depressão, 9 perguntas. Domínio público: pode usar como está.',
    dominioPublico: true,
    estrutura: {
      instrucao:
        'Durante as últimas 2 semanas, com que frequência você foi incomodado(a) por qualquer um dos problemas abaixo?',
      opcoes: FREQUENCIA_2_SEMANAS,
      itens: [
        ...itens('phq', [
          'Pouco interesse ou pouco prazer em fazer as coisas',
          'Se sentir "para baixo", deprimido(a) ou sem perspectiva',
          'Dificuldade para pegar no sono ou permanecer dormindo, ou dormir mais do que de costume',
          'Se sentir cansado(a) ou com pouca energia',
          'Falta de apetite ou comendo demais',
          'Se sentir mal consigo mesmo(a), ou achar que você é um fracasso ou que decepcionou sua família ou você mesmo(a)',
          'Dificuldade para se concentrar nas coisas, como ler o jornal ou ver televisão',
          'Lentidão para se movimentar ou falar, a ponto das outras pessoas perceberem; ou o oposto: estar tão agitado(a) ou inquieto(a) que você fica andando de um lado para o outro muito mais do que de costume',
        ]),
        {
          id: 'phq9',
          texto: 'Pensar em se ferir de alguma maneira ou que seria melhor estar morto(a)',
          alertaAPartirDe: 1,
        },
      ],
      calculo: 'soma',
      faixas: [
        { de: 0, ate: 4, rotulo: 'Mínima', tom: 'sucesso' },
        { de: 5, ate: 9, rotulo: 'Leve', tom: 'info' },
        { de: 10, ate: 14, rotulo: 'Moderada', tom: 'aviso' },
        { de: 15, ate: 19, rotulo: 'Moderadamente grave', tom: 'perigo' },
        { de: 20, ate: 27, rotulo: 'Grave', tom: 'perigo' },
      ],
      referencia:
        'Kroenke, Spitzer e Williams (2001). Desenvolvido com apoio da Pfizer; uso livre, sem necessidade de autorização. Qualquer resposta diferente de "Nenhuma vez" na pergunta 9 pede avaliação de risco.',
    },
  },
  {
    origem: 'modelo:21x4',
    nome: 'Inventário de 21 itens (0 a 3)',
    sigla: '',
    sobre:
      'Só a estrutura de um inventário como o de ansiedade de Beck (BAI): 21 itens de 0 a 3, total de 0 a 63. Troque "Item 1", "Item 2"… pelos itens e as respostas da sua cópia licenciada e confira as faixas no manual.',
    dominioPublico: false,
    estrutura: {
      instrucao: '',
      opcoes: [0, 1, 2, 3].map((pontos) => ({ rotulo: `Resposta ${pontos}`, pontos })),
      itens: Array.from({ length: 21 }, (_, i) => ({ id: `inv${i + 1}`, texto: `Item ${i + 1}` })),
      calculo: 'soma',
      faixas: [
        { de: 0, ate: 10, rotulo: 'Mínimo', tom: 'sucesso' },
        { de: 11, ate: 19, rotulo: 'Leve', tom: 'info' },
        { de: 20, ate: 30, rotulo: 'Moderado', tom: 'aviso' },
        { de: 31, ate: 63, rotulo: 'Grave', tom: 'perigo' },
      ],
      referencia: 'Confira os pontos de corte no manual do instrumento.',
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
