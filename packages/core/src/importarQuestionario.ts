// Ler um questionário a partir do texto de um PDF (pedido do Bruno, 31/10): a psicóloga sobe o
// arquivo do teste que ela tem (a cópia licenciada dela, que fica só no aparelho) e o Psixia monta
// as perguntas, as respostas com pontos e as faixas para ela revisar antes de salvar.
//
// É uma leitura por regras, sem internet: perguntas numeradas ("1.", "2)"), respostas com pontos
// ("0 = Nada", "Nada (0)", ou "0 Não me sinto triste" embaixo de cada pergunta, como em alguns inventários) e
// faixas ("0 a 4 Mínima", "Leve: 5-9"). Nenhum instrumento real vem no app: o que o texto não traz
// fica para a psicóloga preencher. O resultado sempre passa pela revisão no editor.
import type {
  EstruturaQuestionario,
  FaixaResultado,
  ItemQuestionario,
  OpcaoResposta,
  TomFaixa,
} from './questionarios';

export type QuestionarioLido = {
  nome: string;
  sigla: string | null;
  estrutura: EstruturaQuestionario;
  /** O que a psicóloga precisa conferir. */
  avisos: string[];
};

const TONS: TomFaixa[] = ['sucesso', 'info', 'aviso', 'perigo', 'perigo', 'perigo'];

const limpar = (s: string) =>
  s
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Caixinhas, sublinhados e pontos de preenchimento que sobram de tabelas e formulários. */
const LIXO = /[☐☑☒□■○●◯◻◼_]+|\(\s*\)|\[\s*\]|\.{3,}/g;

/** "Sentir-se nervoso 0 1 2 3" → "Sentir-se nervoso" (a régua da tabela, não a pergunta). */
const semReguaNoFim = (s: string) =>
  limpar(s.replace(LIXO, ' ').replace(/(\s+\d{1,2}){2,}\s*$/, ''));

const ITEM = /^(\d{1,3})\s*[.)\-–]\s*(.*)$/;
/** Resposta com os pontos na frente: "0 = Nada", "(1) Pouco", "2 - Moderado", "3: Muito". */
const OPCAO_ANTES = /^\(?(\d{1,2})\)?\s*(?:=|:|–|-|\))\s*(\S.*)$/;
/** Resposta com os pontos depois: "Nada (0)", "Nada = 0", "Nada - 0 pontos". */
const OPCAO_DEPOIS = /^(\D.*?)\s*(?:\((\d{1,2})\)|[=:–-]\s*(\d{1,2})(?:\s*pontos?)?)$/i;
/** Resposta do BDI, embaixo da pergunta: "0 Não me sinto triste." */
const OPCAO_SOLTA = /^(\d)\s+(\D.*)$/;
/** Faixas: "0 a 4 Mínima", "0-10 = mínimo", "De 11 a 19 pontos: leve", "Leve: 5 a 9". */
const NUM = String.raw`\d{1,3}(?:[.,]\d{1,2})?`;
/** "Pontuação: 0 a 10 mínimo": o prefixo é só uma etiqueta, a faixa vem depois dele. */
const PREFIXO_FAIXA = String.raw`(?:(?:pontua[cç][aãõo]\w*|escore|total|resultado|classifica[cç][aã]o)\s*[:=\-–]?\s*)?`;
const FAIXA_NUMEROS_ANTES = new RegExp(
  String.raw`^${PREFIXO_FAIXA}(?:de\s+)?(${NUM})\s*(?:a|até|-|–)\s*(${NUM})\s*(?:pontos?)?\s*[:=\-–]?\s*([A-Za-zÀ-ú][A-Za-zÀ-ú ]{1,40})$`,
  'i',
);
const FAIXA_NUMEROS_DEPOIS = new RegExp(
  String.raw`^([A-Za-zÀ-ú][A-Za-zÀ-ú ]{1,40}?)\s*[:=\-–(]\s*(?:de\s+)?(${NUM})\s*(?:a|até|-|–)\s*(${NUM})\s*(?:pontos?)?\)?$`,
  'i',
);
const decimal = (s: string) => Number(s.replace(',', '.'));

function lerOpcao(linha: string): OpcaoResposta | null {
  const a = OPCAO_ANTES.exec(linha);
  if (a?.[1] && a[2]) return { pontos: Number(a[1]), rotulo: semReguaNoFim(a[2]) };
  const d = OPCAO_DEPOIS.exec(linha);
  const pts = d?.[2] ?? d?.[3];
  if (d?.[1] && pts !== undefined && d[1].length <= 60)
    return { pontos: Number(pts), rotulo: limpar(d[1]) };
  return null;
}

function lerFaixa(linha: string): FaixaResultado | null {
  const a = FAIXA_NUMEROS_ANTES.exec(linha);
  if (a?.[1] && a[2] && a[3])
    return { de: decimal(a[1]), ate: decimal(a[2]), rotulo: maiuscula(limpar(a[3])) };
  const d = FAIXA_NUMEROS_DEPOIS.exec(linha);
  if (d?.[1] && d[2] && d[3])
    return { de: decimal(d[2]), ate: decimal(d[3]), rotulo: maiuscula(limpar(d[1])) };
  return null;
}

const maiuscula = (s: string) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);

/** Respostas que parecem uma escala de verdade: pontos diferentes, pelo menos duas. */
function opcoesValidas(ops: OpcaoResposta[]): OpcaoResposta[] | null {
  const vistos = new Set<number>();
  const unicas = ops.filter((o) => o.rotulo && !vistos.has(o.pontos) && vistos.add(o.pontos));
  return unicas.length >= 2 ? unicas.sort((a, b) => a.pontos - b.pontos) : null;
}

/** Faixas em ordem e sem sobrepor; o resto é descartado. */
function faixasValidas(fs: FaixaResultado[]): FaixaResultado[] {
  const ordenadas = fs.filter((f) => f.ate >= f.de).sort((a, b) => a.de - b.de);
  const boas: FaixaResultado[] = [];
  for (const f of ordenadas) {
    const ultima = boas.at(-1);
    if (ultima && f.de <= ultima.ate) continue;
    boas.push(f);
  }
  return boas.length >= 2 ? boas.map((f, i) => ({ ...f, tom: TONS[i] ?? 'perigo' })) : [];
}

/**
 * Monta um questionário a partir do texto (uma linha por linha do PDF). Nunca lança: o que não
 * deu para ler vira aviso, e o editor mostra o resto para revisar.
 */
export function lerQuestionarioDoTexto(
  texto: string,
  origem: 'pdf' | 'texto' = 'pdf',
): QuestionarioLido {
  const linhas = texto
    .split(/\r?\n/)
    .map(limpar)
    .filter((l) => l !== '');
  const avisos: string[] = [];

  // Perguntas: a sequência 1, 2, 3… mais longa. Uma linha que não começa com número continua a
  // pergunta anterior; respostas soltas embaixo dela viram as respostas próprias da pergunta.
  type Bloco = { n: number; texto: string; proprias: OpcaoResposta[]; linha: number };
  const blocos: Bloco[] = [];
  const antes: string[] = [];
  const depois: string[] = [];
  /** "0 = Nada" depois das perguntas: as respostas do questionário vindo no fim (teste geral, 03/11). */
  const opcoesDepois: OpcaoResposta[] = [];
  let atual: Bloco | undefined;
  /** Os pontos da linha anterior, quando ela foi uma resposta depois das perguntas. */
  let respostaAnterior: number | undefined;
  /** "Nada (0)": a resposta com os pontos no fim (sem "0 = " na frente). */
  const comPontosNoFim = (l: string | undefined) =>
    l !== undefined && !OPCAO_ANTES.test(l) && !lerFaixa(l) ? lerOpcao(l) : null;
  for (const [i, linha] of linhas.entries()) {
    const m = ITEM.exec(linha);
    const n = m ? Number(m[1]) : Number.NaN;
    const esperado = (atual?.n ?? 0) + 1;
    const ultimaAntes = antes.at(-1);
    // "1 - Pouco" depois de "0 - Nada" continua as respostas. Mas se o número não passa dos pontos
    // da última resposta ("2 - Muito" e então "1 - Pergunta"), a numeração recomeçou: é pergunta.
    const pontosAntes = ultimaAntes === undefined ? undefined : lerOpcao(ultimaAntes)?.pontos;
    const continuaRespostas =
      !atual && pontosAntes !== undefined && lerOpcao(linha) && !(n <= pontosAntes);
    // O mesmo depois das perguntas (teste 10.2, 26/11): com 3 perguntas, "4 - Sempre" logo depois
    // de "3 - Muito" é resposta, não a pergunta 4. Só é pergunta se a próxima linha recomeça as
    // respostas ("4 - Pergunta" e então "0 - Nada").
    const pontosProxima = lerOpcao(linhas[i + 1] ?? '')?.pontos;
    const continuaDepois =
      respostaAnterior !== undefined &&
      lerOpcao(linha) !== null &&
      n > respostaAnterior &&
      !(pontosProxima !== undefined && pontosProxima < n);
    if (m && m[2] !== undefined && n === esperado && !continuaRespostas && !continuaDepois) {
      atual = { n, texto: m[2], proprias: [], linha: i };
      blocos.push(atual);
      respostaAnterior = undefined;
      continue;
    }
    if (!atual) {
      antes.push(linha);
      continue;
    }
    const comSinal = OPCAO_ANTES.exec(linha);
    if (comSinal?.[1] && comSinal[2] && !lerFaixa(linha)) {
      opcoesDepois.push({ pontos: Number(comSinal[1]), rotulo: semReguaNoFim(comSinal[2]) });
      respostaAnterior = Number(comSinal[1]);
      continue;
    }
    // "Nada (0)", "Pouco (1)"… depois das perguntas: só em sequência (duas ou mais seguidas), para
    // não confundir com o fim de uma pergunta.
    const noFim = comPontosNoFim(linha);
    if (noFim && (comPontosNoFim(linhas[i - 1]) || comPontosNoFim(linhas[i + 1]))) {
      opcoesDepois.push(noFim);
      respostaAnterior = noFim.pontos;
      continue;
    }
    respostaAnterior = undefined;
    const solta = OPCAO_SOLTA.exec(linha);
    if (solta?.[1] && solta[2] && !lerFaixa(linha) && Number(solta[1]) === atual.proprias.length) {
      atual.proprias.push({ pontos: Number(solta[1]), rotulo: semReguaNoFim(solta[2]) });
      continue;
    }
    if (
      lerFaixa(linha) ||
      /^(pontua|classifica|interpreta|resultado|total|escore|corre[cç])/i.test(linha)
    ) {
      depois.push(linha);
      continue;
    }
    // Texto longo depois da última pergunta (rodapé, instruções de correção) não é pergunta.
    if (atual.proprias.length === 0 && linha.length < 160 && !/^p[aá]gina\s+\d/i.test(linha))
      atual.texto = `${atual.texto} ${linha}`;
    else depois.push(linha);
  }

  // Respostas do questionário: as linhas de antes da primeira pergunta.
  // Sem nada antes, valem as com sinal ("0 = Nada") que vieram depois das perguntas.
  const gerais =
    opcoesValidas(antes.map(lerOpcao).filter((o): o is OpcaoResposta => o !== null)) ??
    opcoesValidas(opcoesDepois);
  const faixas = faixasValidas(
    [...antes, ...depois].map(lerFaixa).filter((f): f is FaixaResultado => f !== null),
  );

  const itens: ItemQuestionario[] = blocos.map((b, i) => {
    const item: ItemQuestionario = {
      id: `p${i + 1}`,
      texto: semReguaNoFim(b.texto) || `Pergunta ${b.n}`,
    };
    const proprias = opcoesValidas(b.proprias);
    if (proprias) item.opcoes = proprias;
    return item;
  });
  const todasProprias = itens.length > 0 && itens.every((i) => i.opcoes);

  let opcoes = gerais ?? null;
  if (!opcoes && todasProprias) {
    // Cada pergunta com as suas: as do questionário viram a régua de 0 ao maior ponto.
    const max = Math.max(...itens.flatMap((i) => (i.opcoes ?? []).map((o) => o.pontos)));
    opcoes = Array.from({ length: max + 1 }, (_, p) => ({ rotulo: String(p), pontos: p }));
  }
  if (!opcoes) {
    opcoes = [0, 1, 2, 3].map((p) => ({ rotulo: `Resposta ${p}`, pontos: p }));
    avisos.push(
      'Não achei as respostas com os pontos: deixei de 0 a 3. Confira em "Respostas e pontos".',
    );
  }

  if (itens.length === 0)
    avisos.push(
      'Não achei perguntas numeradas (1., 2., 3.…). Se o PDF é uma foto ou digitalização, cole o texto ou digite as perguntas.',
    );

  if (!faixas.length)
    avisos.push('Não achei as faixas de resultado. Preencha em "Faixas de resultado".');

  // Instrução: a frase de antes das perguntas que pede algo ao paciente.
  const instrucao =
    antes.find(
      (l) =>
        l.length > 40 &&
        !lerOpcao(l) &&
        /(marque|assinale|leia|indique|responda|com que frequ|durante|nas [uú]ltimas|abaixo)/i.test(
          l,
        ),
    ) ?? '';

  const titulo = antes.find(
    (l) => l.length >= 4 && l.length <= 90 && /[A-Za-zÀ-ú]{3}/.test(l) && !lerOpcao(l),
  );
  const nome = titulo ? limpar(titulo) : 'Questionário importado';

  return {
    nome,
    sigla: null,
    estrutura: {
      instrucao,
      opcoes,
      itens: itens.length ? itens : [{ id: 'p1', texto: 'Pergunta 1' }],
      calculo: 'soma',
      faixas,
      referencia: `${origem === 'pdf' ? 'Importado de um PDF' : 'Montado a partir do texto colado'}. Confira as perguntas, os pontos e as faixas com o manual.`,
    },
    avisos,
  };
}

/** Lê a resposta da IA (JSON) e completa o que faltou com a leitura por regras. */
export function juntarRespostaDaIA(textoIA: string, regras: QuestionarioLido): QuestionarioLido {
  const json = /\{[\s\S]*\}/.exec(textoIA)?.[0];
  if (!json) return regras;
  let d: {
    nome?: unknown;
    instrucao?: unknown;
    opcoes?: unknown;
    itens?: unknown;
    faixas?: unknown;
  };
  try {
    d = JSON.parse(json);
  } catch {
    return regras;
  }
  const texto = (v: unknown) => (typeof v === 'string' ? limpar(v) : '');
  const num = (v: unknown) => (typeof v === 'number' ? v : Number(v));
  const opcoes = Array.isArray(d.opcoes)
    ? opcoesValidas(
        d.opcoes
          .map((o: { rotulo?: unknown; pontos?: unknown }) => ({
            rotulo: texto(o?.rotulo),
            pontos: num(o?.pontos),
          }))
          .filter((o) => Number.isFinite(o.pontos)),
      )
    : null;
  const itens = Array.isArray(d.itens)
    ? d.itens
        .map((i: unknown) =>
          texto(typeof i === 'object' && i ? (i as { texto?: unknown }).texto : i),
        )
        .filter(Boolean)
    : [];
  const faixas = Array.isArray(d.faixas)
    ? faixasValidas(
        d.faixas
          .map((f: { de?: unknown; ate?: unknown; rotulo?: unknown }) => ({
            de: num(f?.de),
            ate: num(f?.ate),
            rotulo: maiuscula(texto(f?.rotulo)),
          }))
          .filter((f) => Number.isFinite(f.de) && Number.isFinite(f.ate) && f.rotulo),
      )
    : [];
  // A IA só ganha onde achou mais do que as regras.
  const usarItens = itens.length > 0 && itens.length >= regras.estrutura.itens.length;
  const avisos = regras.avisos.filter(
    (a) =>
      !(opcoes && /respostas/.test(a)) &&
      !(faixas.length && /faixas/.test(a)) &&
      !(usarItens && /perguntas/.test(a)),
  );
  return {
    ...regras,
    nome: texto(d.nome) || regras.nome,
    estrutura: {
      ...regras.estrutura,
      instrucao: regras.estrutura.instrucao || texto(d.instrucao),
      opcoes: opcoes ?? regras.estrutura.opcoes,
      itens: usarItens
        ? itens.map((t, i) => ({ ...(regras.estrutura.itens[i] ?? {}), id: `p${i + 1}`, texto: t }))
        : regras.estrutura.itens,
      faixas: faixas.length ? faixas : regras.estrutura.faixas,
    },
    avisos: [...avisos, 'A IA do aparelho ajudou a organizar: confira tudo antes de usar.'],
  };
}

/** O pedido à IA do aparelho: devolver só o JSON da estrutura. */
export const INSTRUCAO_IA_QUESTIONARIO =
  'Você recebe o texto extraído de um PDF de um questionário psicológico (escala ou inventário). ' +
  'Devolva SOMENTE um JSON, sem comentários, no formato: ' +
  '{"nome": "...", "instrucao": "...", "opcoes": [{"rotulo": "...", "pontos": 0}], ' +
  '"itens": ["texto da pergunta 1", "..."], "faixas": [{"de": 0, "ate": 4, "rotulo": "..."}]}. ' +
  'Copie as perguntas exatamente como estão, na ordem, sem o número. "opcoes" são as respostas ' +
  'com os pontos de cada uma; "faixas" são as faixas de interpretação do total, se houver. ' +
  'Use apenas o que está escrito: nunca invente perguntas, pontos ou faixas; deixe a lista vazia se não houver.';
