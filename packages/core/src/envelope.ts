// Envelope cifrado (ADR 0026): o que vai no link do pedido e o que volta na resposta do paciente.
// A cifra fica em `@psixia/crypto/envelope`; aqui só o formato, a conferência e as contas, que valem
// igual na página do paciente e no app.
//
// Regra de ouro: o app nunca confia no que vem do paciente. A resposta é conferida contra o pedido
// guardado no banco da psicóloga (`limparResposta`): pergunta que não estava no pedido é ignorada,
// texto comprido é cortado, número fora da faixa vira vazio.

/** Extensão do arquivo de resposta que a página do paciente baixa. */
export const EXTENSAO_RESPOSTA = '.psixia-resposta';

export type TipoPedido = 'cadastro' | 'questionario' | 'termo' | 'tarefa' | 'diario';

export const TIPOS_PEDIDO: readonly TipoPedido[] = [
  'cadastro',
  'questionario',
  'termo',
  'tarefa',
  'diario',
];

export const NOME_TIPO_PEDIDO: Record<TipoPedido, string> = {
  cadastro: 'Cadastro e anamnese',
  questionario: 'Questionário',
  termo: 'Termo para assinar',
  tarefa: 'Tarefa entre sessões',
  diario: 'Diário de humor',
};

export type TipoCampoEnvelope =
  | 'texto_curto'
  | 'texto_longo'
  | 'sim_nao'
  | 'sim_nao_detalhe'
  | 'escolha_unica'
  | 'multipla_escolha'
  | 'data'
  | 'numero'
  | 'escala'
  | 'lista_medicamentos'
  | 'instrucao';

const TIPOS_CAMPO: readonly TipoCampoEnvelope[] = [
  'texto_curto',
  'texto_longo',
  'sim_nao',
  'sim_nao_detalhe',
  'escolha_unica',
  'multipla_escolha',
  'data',
  'numero',
  'escala',
  'lista_medicamentos',
  'instrucao',
];

export type CampoEnvelope = {
  id: string;
  rotulo: string;
  ajuda?: string;
  tipo: TipoCampoEnvelope;
  escolhas?: string[];
  min?: number;
  max?: number;
  rotuloMin?: string;
  rotuloMax?: string;
  /** Campo sim/não que, marcado "sim", faz este aparecer. */
  mostrarSe?: string;
};

export type SecaoEnvelope = { titulo: string; campos: CampoEnvelope[] };

export type ItemQuestionarioEnvelope = { id: string; texto: string; opcoes?: string[] };

/** O que a página do paciente mostra. Nunca leva pontos, faixas nem dado clínico. */
export type ConteudoPedido =
  | { tipo: 'cadastro'; secoes: SecaoEnvelope[] }
  | {
      tipo: 'questionario';
      instrucao: string;
      opcoes: string[];
      itens: ItemQuestionarioEnvelope[];
    }
  | { tipo: 'termo'; titulo: string; texto: string }
  | { tipo: 'tarefa'; instrucao: string; campos: CampoEnvelope[] }
  | { tipo: 'diario'; instrucao: string };

/** Tudo que vai no fragmento do link do pedido. */
export type PedidoLink = {
  v: 1;
  /** Id do pedido (UUID). */
  id: string;
  /** Chave pública X25519 do pedido (base64 URL). */
  k: string;
  /** Até quando vale (ISO). */
  exp: string;
  titulo: string;
  /** Primeiro nome do paciente, para a saudação. */
  para: string;
  /** Nome da psicóloga. */
  de: string;
  conteudo: ConteudoPedido;
};

export type Medicamento = { nome: string; dose: string; horario: string };

export type ValorEnvelope = {
  texto?: string | null;
  sim?: boolean | null;
  numero?: number | null;
  data?: string | null;
  lista?: string[] | null;
  medicamentos?: Medicamento[] | null;
};

/** Um dia do diário de humor. */
export type DiaDiario = {
  /** `AAAA-MM-DD`. */
  data: string;
  /** 1 (muito mal) a 5 (muito bem). */
  humor: number;
  /** Horas de sono na noite anterior. */
  sono: number | null;
  nota: string | null;
};

/** Rubrica desenhada: cada traço é uma lista plana `[x0, y0, x1, y1, …]` numa área de 600 × 200. */
export type Rubrica = number[][];

export type DadosResposta =
  | { tipo: 'cadastro'; valores: Record<string, ValorEnvelope> }
  | { tipo: 'questionario'; respostas: Record<string, number | null> }
  | {
      tipo: 'termo';
      nome: string;
      cpf: string;
      /** Quando o paciente assinou (relógio do aparelho dele, ISO). */
      assinadoEm: string;
      /** SHA-256 (hexadecimal) do título e do texto que ele leu. */
      hash: string;
      rubrica: Rubrica;
    }
  | { tipo: 'tarefa'; valores: Record<string, ValorEnvelope> }
  | { tipo: 'diario'; dias: DiaDiario[] };

export class ErroEnvelope extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = 'ErroEnvelope';
  }
}

export const LIMITES_ENVELOPE = {
  textoCurto: 300,
  textoLongo: 5000,
  lista: 50,
  dias: 400,
  rubricaPontos: 6000,
  rubricaLargura: 600,
  rubricaAltura: 200,
  validadeMaxDias: 120,
} as const;

/** Dias de validade padrão de cada tipo de pedido. */
export const VALIDADE_PADRAO: Record<TipoPedido, number> = {
  cadastro: 14,
  questionario: 7,
  termo: 14,
  tarefa: 14,
  diario: 60,
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const ehObjeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const texto = (x: unknown, max: number): string | null => {
  if (typeof x !== 'string') return null;
  const t = x.replaceAll(String.fromCharCode(0), '').trim();
  return t ? t.slice(0, max) : null;
};
const numero = (x: unknown): number | null =>
  typeof x === 'number' && Number.isFinite(x) ? x : null;
const dataValida = (x: unknown): string | null => {
  if (typeof x !== 'string' || !DATA.test(x)) return null;
  const d = new Date(`${x}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== x ? null : x;
};

// ─── O pedido (o que a página do paciente recebe) ─────────────────────────────────────────────

function lerCampo(x: unknown): CampoEnvelope | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.id, 80);
  const rotulo = texto(x.rotulo, 500);
  const tipo = TIPOS_CAMPO.find((t) => t === x.tipo);
  if (!id || !rotulo || !tipo) return null;
  const c: CampoEnvelope = { id, rotulo, tipo };
  const ajuda = texto(x.ajuda, 1000);
  if (ajuda) c.ajuda = ajuda;
  if (Array.isArray(x.escolhas))
    c.escolhas = x.escolhas
      .map((e) => texto(e, 200))
      .filter((e): e is string => !!e)
      .slice(0, LIMITES_ENVELOPE.lista);
  for (const k of ['min', 'max'] as const) {
    const n = numero(x[k]);
    if (n !== null) c[k] = n;
  }
  for (const k of ['rotuloMin', 'rotuloMax', 'mostrarSe'] as const) {
    const t = texto(x[k], 200);
    if (t) c[k] = t;
  }
  return c;
}

const lerCampos = (x: unknown): CampoEnvelope[] =>
  Array.isArray(x) ? x.map(lerCampo).filter((c): c is CampoEnvelope => c !== null) : [];

function lerConteudo(x: unknown): ConteudoPedido {
  if (!ehObjeto(x)) throw new ErroEnvelope('Pedido sem conteúdo.');
  switch (x.tipo) {
    case 'cadastro':
      return {
        tipo: 'cadastro',
        secoes: (Array.isArray(x.secoes) ? x.secoes : []).filter(ehObjeto).map((s) => ({
          titulo: texto(s.titulo, 200) ?? '',
          campos: lerCampos(s.campos),
        })),
      };
    case 'questionario':
      return {
        tipo: 'questionario',
        instrucao: texto(x.instrucao, LIMITES_ENVELOPE.textoLongo) ?? '',
        opcoes: (Array.isArray(x.opcoes) ? x.opcoes : [])
          .map((o) => texto(o, 200))
          .filter((o): o is string => !!o),
        itens: (Array.isArray(x.itens) ? x.itens : []).filter(ehObjeto).flatMap((i) => {
          const id = texto(i.id, 80);
          const t = texto(i.texto, 1000);
          if (!id || !t) return [];
          const item: ItemQuestionarioEnvelope = { id, texto: t };
          if (Array.isArray(i.opcoes) && i.opcoes.length)
            item.opcoes = i.opcoes.map((o) => texto(o, 200) ?? '');
          return [item];
        }),
      };
    case 'termo':
      return {
        tipo: 'termo',
        titulo: texto(x.titulo, 300) ?? '',
        texto: typeof x.texto === 'string' ? x.texto.slice(0, 50_000) : '',
      };
    case 'tarefa':
      return {
        tipo: 'tarefa',
        instrucao: texto(x.instrucao, LIMITES_ENVELOPE.textoLongo) ?? '',
        campos: lerCampos(x.campos),
      };
    case 'diario':
      return { tipo: 'diario', instrucao: texto(x.instrucao, LIMITES_ENVELOPE.textoLongo) ?? '' };
    default:
      throw new ErroEnvelope('Tipo de pedido desconhecido.');
  }
}

/** Confere o que veio no link do pedido. Lança `ErroEnvelope` se faltar algo. */
export function lerPedidoLink(x: unknown): PedidoLink {
  if (!ehObjeto(x) || x.v !== 1) throw new ErroEnvelope('Link de um formato desconhecido.');
  if (typeof x.id !== 'string' || !ID.test(x.id)) throw new ErroEnvelope('Link sem pedido.');
  if (typeof x.k !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(x.k))
    throw new ErroEnvelope('Link sem a chave do pedido.');
  if (typeof x.exp !== 'string' || Number.isNaN(Date.parse(x.exp)))
    throw new ErroEnvelope('Link sem validade.');
  return {
    v: 1,
    id: x.id,
    k: x.k,
    exp: x.exp,
    titulo: texto(x.titulo, 300) ?? 'Pedido',
    para: texto(x.para, 80) ?? '',
    de: texto(x.de, 200) ?? '',
    conteudo: lerConteudo(x.conteudo),
  };
}

export const pedidoVencido = (exp: string, agora = new Date()) => agora.getTime() > Date.parse(exp);

// ─── A resposta (conferida contra o pedido guardado) ──────────────────────────────────────────

function limparValor(c: CampoEnvelope, x: unknown): ValorEnvelope | null {
  if (!ehObjeto(x)) return null;
  switch (c.tipo) {
    case 'instrucao':
      return null;
    case 'texto_curto':
      return { texto: texto(x.texto, LIMITES_ENVELOPE.textoCurto) };
    case 'texto_longo':
      return { texto: texto(x.texto, LIMITES_ENVELOPE.textoLongo) };
    case 'sim_nao':
      return { sim: typeof x.sim === 'boolean' ? x.sim : null };
    case 'sim_nao_detalhe':
      return {
        sim: typeof x.sim === 'boolean' ? x.sim : null,
        texto: texto(x.texto, LIMITES_ENVELOPE.textoLongo),
      };
    case 'escolha_unica': {
      const t = texto(x.texto, 200);
      return { texto: t && (c.escolhas ?? []).includes(t) ? t : null };
    }
    case 'multipla_escolha': {
      const lista = Array.isArray(x.lista) ? x.lista : [];
      const validas = (c.escolhas ?? []).filter((e) => lista.includes(e));
      return { lista: validas.length ? validas : null };
    }
    case 'data':
      return { data: dataValida(x.data) };
    case 'numero':
      return { numero: numero(x.numero) };
    case 'escala': {
      const n = numero(x.numero);
      const min = c.min ?? 0;
      const max = c.max ?? 10;
      return { numero: n !== null && n >= min && n <= max ? Math.round(n) : null };
    }
    case 'lista_medicamentos': {
      const lista = Array.isArray(x.medicamentos) ? x.medicamentos : [];
      const medicamentos = lista
        .filter(ehObjeto)
        .slice(0, LIMITES_ENVELOPE.lista)
        .map((m) => ({
          nome: texto(m.nome, 200) ?? '',
          dose: texto(m.dose, 200) ?? '',
          horario: texto(m.horario, 200) ?? '',
        }))
        .filter((m) => m.nome || m.dose || m.horario);
      return { medicamentos: medicamentos.length ? medicamentos : null };
    }
  }
}

/** Alguma resposta de verdade (vazio não conta). */
export function valorPreenchido(v: ValorEnvelope | undefined): boolean {
  if (!v) return false;
  return (
    (v.sim ?? null) !== null ||
    (v.texto ?? '').trim() !== '' ||
    (v.numero ?? null) !== null ||
    (v.data ?? null) !== null ||
    (v.lista?.length ?? 0) > 0 ||
    (v.medicamentos?.length ?? 0) > 0
  );
}

export function limparValores(campos: CampoEnvelope[], x: unknown): Record<string, ValorEnvelope> {
  const recebidos = ehObjeto(x) ? x : {};
  const saida: Record<string, ValorEnvelope> = {};
  for (const c of campos) {
    if (!Object.hasOwn(recebidos, c.id)) continue;
    const v = limparValor(c, recebidos[c.id]);
    if (v && valorPreenchido(v)) saida[c.id] = v;
  }
  return saida;
}

function limparRubrica(x: unknown): Rubrica {
  if (!Array.isArray(x)) return [];
  const { rubricaLargura: L, rubricaAltura: A, rubricaPontos } = LIMITES_ENVELOPE;
  let pontos = 0;
  const tracos: Rubrica = [];
  for (const t of x) {
    if (!Array.isArray(t)) continue;
    const traco: number[] = [];
    for (let i = 0; i + 1 < t.length && pontos < rubricaPontos; i += 2) {
      const px = numero(t[i]);
      const py = numero(t[i + 1]);
      if (px === null || py === null) continue;
      traco.push(
        Math.round(Math.min(L, Math.max(0, px))),
        Math.round(Math.min(A, Math.max(0, py))),
      );
      pontos++;
    }
    if (traco.length >= 2) tracos.push(traco);
  }
  return tracos;
}

export function limparDiario(x: unknown): DiaDiario[] {
  if (!Array.isArray(x)) return [];
  const porDia = new Map<string, DiaDiario>();
  for (const d of x.slice(0, LIMITES_ENVELOPE.dias * 2)) {
    if (!ehObjeto(d)) continue;
    const data = dataValida(d.data);
    const humor = numero(d.humor);
    if (!data || humor === null || humor < 1 || humor > 5) continue;
    const sono = numero(d.sono);
    porDia.set(data, {
      data,
      humor: Math.round(humor),
      sono: sono !== null && sono >= 0 && sono <= 24 ? Math.round(sono * 2) / 2 : null,
      nota: texto(d.nota, 1000),
    });
  }
  return [...porDia.values()]
    .sort((a, b) => a.data.localeCompare(b.data))
    .slice(-LIMITES_ENVELOPE.dias);
}

/**
 * A resposta do paciente conferida contra o pedido que o app guardou. Tudo o que não estava no
 * pedido sai. Lança `ErroEnvelope` se a resposta é de outro tipo ou está vazia.
 */
export function limparResposta(pedido: ConteudoPedido, x: unknown): DadosResposta {
  if (!ehObjeto(x) || x.tipo !== pedido.tipo)
    throw new ErroEnvelope('A resposta não é deste pedido.');
  switch (pedido.tipo) {
    case 'cadastro': {
      const valores = limparValores(
        pedido.secoes.flatMap((s) => s.campos),
        x.valores,
      );
      if (!Object.keys(valores).length) throw new ErroEnvelope('A resposta veio vazia.');
      return { tipo: 'cadastro', valores };
    }
    case 'tarefa': {
      const valores = limparValores(pedido.campos, x.valores);
      if (!Object.keys(valores).length) throw new ErroEnvelope('A resposta veio vazia.');
      return { tipo: 'tarefa', valores };
    }
    case 'questionario': {
      const recebidas = ehObjeto(x.respostas) ? x.respostas : {};
      const respostas: Record<string, number | null> = {};
      let alguma = false;
      for (const item of pedido.itens) {
        const r = recebidas[item.id];
        const n = (item.opcoes?.length ? item.opcoes : pedido.opcoes).length;
        const ok = typeof r === 'number' && Number.isInteger(r) && r >= 0 && r < n;
        respostas[item.id] = ok ? r : null;
        alguma ||= ok;
      }
      if (!alguma) throw new ErroEnvelope('A resposta veio vazia.');
      return { tipo: 'questionario', respostas };
    }
    case 'termo': {
      const nome = texto(x.nome, 200);
      const cpf = typeof x.cpf === 'string' ? x.cpf.replace(/\D/g, '').slice(0, 11) : '';
      const assinadoEm =
        typeof x.assinadoEm === 'string' && !Number.isNaN(Date.parse(x.assinadoEm))
          ? x.assinadoEm
          : null;
      const hash = typeof x.hash === 'string' && /^[0-9a-f]{64}$/.test(x.hash) ? x.hash : null;
      const rubrica = limparRubrica(x.rubrica);
      if (!nome || !assinadoEm || !hash || rubrica.length === 0)
        throw new ErroEnvelope('A assinatura veio incompleta.');
      return { tipo: 'termo', nome, cpf, assinadoEm, hash, rubrica };
    }
    case 'diario': {
      const dias = limparDiario(x.dias);
      if (!dias.length) throw new ErroEnvelope('O diário veio vazio.');
      return { tipo: 'diario', dias };
    }
  }
}

// ─── Termo: o hash do texto e a rubrica ───────────────────────────────────────────────────────

/** O texto exato que o paciente leu e que o hash cobre: título, linha em branco, texto. */
export const textoAssinado = (titulo: string, corpo: string) =>
  `${titulo.trim()}\n\n${corpo.trim()}`.normalize('NFC');

/** SHA-256 em hexadecimal (WebCrypto: navegador e Node). */
export async function sha256Hex(textoClaro: string): Promise<string> {
  const bytes = new TextEncoder().encode(textoClaro);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Os traços da rubrica como o `d` de um <path> SVG (viewBox 0 0 600 200). */
export function caminhoRubrica(r: Rubrica): string {
  return r
    .map((t) => {
      const partes: string[] = [];
      for (let i = 0; i + 1 < t.length; i += 2) partes.push(`${i ? 'L' : 'M'}${t[i]} ${t[i + 1]}`);
      // Um toque só (um ponto) vira um risquinho, para aparecer.
      if (t.length === 2) partes.push(`L${(t[0] ?? 0) + 1} ${t[1]}`);
      return partes.join(' ');
    })
    .join(' ');
}

/** CPF no formato 000.000.000-00 (ou como veio, se não tiver 11 dígitos). */
export function cpfComPontos(cpf: string): string {
  const d = cpf.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

// ─── Diário de humor ──────────────────────────────────────────────────────────────────────────

export const ROTULOS_HUMOR = ['Muito mal', 'Mal', 'Mais ou menos', 'Bem', 'Muito bem'] as const;

/** Junta dias novos aos que já existiam: o mesmo dia fica com o registro mais novo. */
export function juntarDiario(
  antes: readonly DiaDiario[],
  novos: readonly DiaDiario[],
): DiaDiario[] {
  const m = new Map(antes.map((d) => [d.data, d]));
  for (const d of novos) m.set(d.data, d);
  return [...m.values()].sort((a, b) => a.data.localeCompare(b.data));
}

/** Média de humor e de sono de um período (para o resumo da ficha). */
export function resumoDiario(dias: readonly DiaDiario[]): {
  dias: number;
  humorMedio: number | null;
  sonoMedio: number | null;
} {
  const sonos = dias.map((d) => d.sono).filter((s): s is number => s !== null);
  const media = (xs: number[]) =>
    xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;
  return {
    dias: dias.length,
    humorMedio: media(dias.map((d) => d.humor)),
    sonoMedio: media(sonos),
  };
}

// ─── Tarefas entre sessões: a biblioteca inicial (textos próprios do Psixia) ──────────────────

export type ModeloTarefa = {
  id: string;
  titulo: string;
  instrucao: string;
  campos: CampoEnvelope[];
};

/**
 * Pontos de partida que a psicóloga edita à vontade. Textos escritos para o Psixia, sem copiar
 * material de livro ou de instrumento.
 */
export const TAREFAS_PADRAO: readonly ModeloTarefa[] = [
  {
    id: 'pensamentos',
    titulo: 'Registro de pensamentos',
    instrucao:
      'Quando notar uma mudança forte no seu humor, pare um instante e anote o que aconteceu. Não precisa escrever bonito: o importante é registrar perto da hora.',
    campos: [
      { id: 'situacao', rotulo: 'O que estava acontecendo?', tipo: 'texto_longo' },
      { id: 'pensamento', rotulo: 'O que passou pela sua cabeça?', tipo: 'texto_longo' },
      { id: 'emocao', rotulo: 'O que você sentiu?', tipo: 'texto_curto' },
      {
        id: 'intensidade',
        rotulo: 'Quão forte foi o que você sentiu?',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Fraco',
        rotuloMax: 'Muito forte',
      },
      {
        id: 'outra_forma',
        rotulo: 'Que outro jeito de ver a situação existe?',
        tipo: 'texto_longo',
      },
    ],
  },
  {
    id: 'respiracao',
    titulo: 'Respiração tranquila',
    instrucao:
      'Uma vez por dia, sente-se num lugar confortável. Inspire pelo nariz contando até 4, segure contando até 2 e solte devagar pela boca contando até 6. Repita por 5 minutos e depois responda.',
    campos: [
      {
        id: 'vezes',
        rotulo: 'Em quantos dias você conseguiu praticar?',
        tipo: 'numero',
      },
      {
        id: 'antes',
        rotulo: 'Como estava antes de praticar?',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Calmo',
        rotuloMax: 'Muito agitado',
      },
      {
        id: 'depois',
        rotulo: 'E depois?',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Calmo',
        rotuloMax: 'Muito agitado',
      },
      { id: 'observacoes', rotulo: 'O que você percebeu?', tipo: 'texto_longo' },
    ],
  },
  {
    id: 'exposicao',
    titulo: 'Exposição gradual',
    instrucao:
      'Escolha um passo pequeno da lista que combinamos na sessão. Faça esse passo e fique na situação até o desconforto começar a baixar. Depois anote como foi.',
    campos: [
      { id: 'passo', rotulo: 'Qual passo você fez?', tipo: 'texto_curto' },
      {
        id: 'desconforto_inicio',
        rotulo: 'Desconforto no começo',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Nenhum',
        rotuloMax: 'Máximo',
      },
      {
        id: 'desconforto_fim',
        rotulo: 'Desconforto no fim',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Nenhum',
        rotuloMax: 'Máximo',
      },
      { id: 'aprendizado', rotulo: 'O que você aprendeu com isso?', tipo: 'texto_longo' },
    ],
  },
  {
    id: 'atividades',
    titulo: 'Registro de atividades',
    instrucao:
      'Ao fim de cada dia, anote o que você fez e como se sentiu. Inclua coisas pequenas, como tomar um café com calma ou sair para caminhar.',
    campos: [
      { id: 'atividades', rotulo: 'O que você fez nesses dias?', tipo: 'texto_longo' },
      { id: 'prazer', rotulo: 'O que trouxe mais prazer?', tipo: 'texto_longo' },
      {
        id: 'disposicao',
        rotulo: 'Como esteve sua disposição, em geral?',
        tipo: 'escala',
        min: 0,
        max: 10,
        rotuloMin: 'Sem energia',
        rotuloMax: 'Com muita energia',
      },
    ],
  },
];

/** Confere uma tarefa da biblioteca (vinda do banco ou do editor). */
export function lerModeloTarefa(x: unknown): ModeloTarefa | null {
  if (!ehObjeto(x)) return null;
  const id = texto(x.id, 80);
  const titulo = texto(x.titulo, 200);
  if (!id || !titulo) return null;
  return {
    id,
    titulo,
    instrucao: texto(x.instrucao, LIMITES_ENVELOPE.textoLongo) ?? '',
    campos: lerCampos(x.campos),
  };
}
