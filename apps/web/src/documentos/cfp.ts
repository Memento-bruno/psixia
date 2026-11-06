// Documentos psicológicos no padrão da Resolução CFP nº 06/2019 (grupo C, 06/11/2026): os seis
// tipos (declaração, atestado, relatório, relatório multiprofissional, laudo e parecer), a estrutura
// obrigatória de cada um como seções guiadas, as checagens antes de emitir e a montagem dos dados
// do PDF (molde cfp.typ). Tudo aqui é lógica pura, sem tela e sem banco, para ser testado à parte.
import { dataBr } from '@psixia/core';
import type { DadosDocumento } from './textos';

export const ESPECIES_CFP = [
  'declaracao',
  'atestado',
  'relatorio',
  'relatorio_multiprofissional',
  'laudo',
  'parecer',
] as const;
export type EspecieCfp = (typeof ESPECIES_CFP)[number];

export const ehEspecieCfp = (t: string): t is EspecieCfp =>
  (ESPECIES_CFP as readonly string[]).includes(t);

export type DefSecao = {
  id: string;
  titulo: string;
  /** O que a Resolução pede nesta seção, em poucas palavras (vai no ⓘ). */
  ajuda: string;
  /** O que a IA do aparelho deve escrever, quando ela pode rascunhar a seção. */
  ia?: string;
};

export type DefEspecie = {
  nome: string;
  /** Título que sai no papel (o que a Resolução manda). */
  titulo: string;
  artigo: string;
  /** Uma linha para a psicóloga escolher o tipo certo. */
  sobre: string;
  /** Pede quem solicitou o documento (todos, menos a declaração). */
  solicitante: boolean;
  /** Atestado: texto corrido, sem parágrafos (art. 10, § 5º). */
  corrido?: true;
  /** Relatório, relatório multiprofissional e laudo: devolutiva obrigatória (art. 18). */
  devolutiva: boolean;
  /** Parecer: a qualificação da psicóloga na área em questão (art. 14, § 2º). */
  qualificacao?: true;
  /** Relatório multiprofissional: os outros profissionais que assinam (art. 12). */
  multiprofissional?: true;
  /** Seções numeradas (1. Identificação, 2. Descrição da demanda…). */
  numerado: boolean;
  secoes: DefSecao[];
  /** Observação opcional que a Resolução prevê no fim (sigilo, uso extrajudicial). */
  nota: string;
};

const DEMANDA: DefSecao = {
  id: 'demanda',
  titulo: 'Descrição da demanda',
  ajuda:
    'O que motivou o pedido, de quem vieram as informações e as demandas que levaram ao pedido. Inclua a análise que justifica o procedimento adotado.',
  ia: 'Escreva a seção "Descrição da demanda": o que motivou a busca pelo atendimento ou o pedido do documento, de quem vieram as informações e a razão técnica que justifica o procedimento adotado.',
};
const PROCEDIMENTO: DefSecao = {
  id: 'procedimento',
  titulo: 'Procedimento',
  ajuda:
    'O raciocínio técnico e o referencial teórico; os recursos usados; as pessoas ouvidas; o número de encontros e o tempo de duração.',
  ia: 'Escreva a seção "Procedimento": o método e o referencial de trabalho, os recursos usados, as pessoas ouvidas, o número de encontros e o período do acompanhamento, conforme os registros.',
};
const ANALISE: DefSecao = {
  id: 'analise',
  titulo: 'Análise',
  ajuda:
    'Exposição descritiva, metódica e objetiva do trabalho, com base teórica. Só o necessário para responder à demanda, sem transcrever falas e sem afirmar nada sem sustentação.',
  ia: 'Escreva a seção "Análise": uma exposição descritiva e objetiva do processo de trabalho e de sua evolução, só com o necessário para responder à demanda, sem transcrever falas literais.',
};
const CONCLUSAO: DefSecao = {
  id: 'conclusao',
  titulo: 'Conclusão',
  ajuda:
    'O que se conclui a partir da análise. Pode trazer encaminhamentos, orientações e sugestões de continuidade.',
  ia: 'Escreva a seção "Conclusão": o que se conclui a partir da análise, com encaminhamentos, orientações e sugestões de continuidade do atendimento, se houver.',
};
const REFERENCIAS: DefSecao = {
  id: 'referencias',
  titulo: 'Referências',
  ajuda: 'Obrigatória: as fontes científicas e referências bibliográficas usadas.',
};
const NOTA_SIGILO =
  'Este documento não poderá ser utilizado para fins diferentes do apontado no item de identificação, possui caráter sigiloso, trata-se de documento extrajudicial e não responsabiliza a psicóloga por seu uso após a entrevista devolutiva.';

export const ESPECIES: Record<EspecieCfp, DefEspecie> = {
  declaracao: {
    nome: 'Declaração',
    titulo: 'Declaração',
    artigo: 'art. 9º',
    sobre:
      'Registra que houve atendimento: dias, horários e duração. Sem sintomas nem diagnóstico.',
    solicitante: false,
    devolutiva: false,
    numerado: false,
    secoes: [
      {
        id: 'acompanhamento',
        titulo: 'Informações do acompanhamento',
        ajuda:
          'Local, dias, horários e duração do acompanhamento. É proibido registrar sintomas, situações ou estados psicológicos (art. 9º, § 1º).',
      },
    ],
    nota: 'Este documento não poderá ser utilizado para fins diferentes do apontado e possui caráter sigiloso.',
  },
  atestado: {
    nome: 'Atestado psicológico',
    titulo: 'Atestado Psicológico',
    artigo: 'art. 10',
    sobre:
      'Certifica uma condição psicológica verificada em avaliação: falta, afastamento, aptidão.',
    solicitante: true,
    corrido: true,
    devolutiva: false,
    numerado: false,
    secoes: [
      {
        id: 'condicoes',
        titulo: 'Descrição das condições psicológicas',
        ajuda:
          'Só o que foi verificado na avaliação e está ligado à finalidade. Texto corrido, sem parágrafos. CID só quando for justificado.',
        ia: 'Escreva, em um único parágrafo corrido e sem quebras de linha, a descrição das condições psicológicas verificadas, estritamente ligadas à finalidade informada.',
      },
    ],
    nota: 'Este atestado não poderá ser utilizado para fins diferentes do apontado, possui caráter sigiloso e trata-se de documento extrajudicial.',
  },
  relatorio: {
    nome: 'Relatório psicológico',
    titulo: 'Relatório Psicológico',
    artigo: 'art. 11',
    sobre: 'Descreve o atendimento e sua evolução. Não produz diagnóstico.',
    solicitante: true,
    devolutiva: true,
    numerado: true,
    secoes: [DEMANDA, PROCEDIMENTO, ANALISE, CONCLUSAO],
    nota: NOTA_SIGILO,
  },
  relatorio_multiprofissional: {
    nome: 'Relatório multiprofissional',
    titulo: 'Relatório Multiprofissional',
    artigo: 'art. 12',
    sobre: 'Feito com outros profissionais; cada um assina e faz a sua análise.',
    solicitante: true,
    devolutiva: true,
    multiprofissional: true,
    numerado: true,
    secoes: [
      DEMANDA,
      {
        ...PROCEDIMENTO,
        ajuda: `${PROCEDIMENTO.ajuda} Separe os procedimentos da Psicologia dos de outros profissionais.`,
      },
      ANALISE,
      { ...CONCLUSAO, ajuda: `${CONCLUSAO.ajuda} Pode ser conjunta.` },
    ],
    nota: NOTA_SIGILO,
  },
  laudo: {
    nome: 'Laudo psicológico',
    titulo: 'Laudo Psicológico',
    artigo: 'art. 13',
    sobre: 'Resultado de uma avaliação psicológica: pode trazer diagnóstico e prognóstico.',
    solicitante: true,
    devolutiva: true,
    numerado: true,
    secoes: [
      DEMANDA,
      {
        ...PROCEDIMENTO,
        ajuda: `${PROCEDIMENTO.ajuda} Recursos reconhecidos pela ciência psicológica (Res. CFP 09/2018).`,
      },
      ANALISE,
      {
        ...CONCLUSAO,
        ajuda:
          'O que se conclui da avaliação: encaminhamentos, intervenções, diagnóstico, prognóstico, hipótese diagnóstica, evolução do caso e orientação ou sugestão de projeto terapêutico.',
        ia: 'Escreva a seção "Conclusão" de um laudo a partir da análise: encaminhamentos, orientações e sugestões. Não crie diagnóstico que não esteja escrito nos registros; se faltar, deixe [completar: diagnóstico ou hipótese diagnóstica].',
      },
      REFERENCIAS,
    ],
    nota: NOTA_SIGILO,
  },
  parecer: {
    nome: 'Parecer psicológico',
    titulo: 'Parecer Psicológico',
    artigo: 'art. 14',
    sobre:
      'Resposta técnica a uma consulta ou a um documento psicológico. Não é fruto de avaliação.',
    solicitante: true,
    devolutiva: false,
    qualificacao: true,
    numerado: true,
    secoes: [
      {
        ...DEMANDA,
        ajuda:
          'Transcreva o objetivo da consulta e os quesitos ou propósitos do parecer. A descrição precisa justificar a análise.',
        ia: 'Escreva a seção "Descrição da demanda" de um parecer: o objetivo da consulta e os propósitos do parecer, a partir do pedido informado.',
      },
      {
        ...ANALISE,
        ajuda:
          'Discussão minuciosa da questão, com base nos princípios éticos, técnicos e conceituais da Psicologia e nas normas da profissão.',
        ia: 'Escreva a seção "Análise" de um parecer: uma discussão técnica da questão consultada, sem inventar referências.',
      },
      {
        ...CONCLUSAO,
        ajuda: 'O posicionamento sobre a questão ou os documentos questionados.',
        ia: 'Escreva a seção "Conclusão" de um parecer: o posicionamento sobre a questão consultada, a partir da análise.',
      },
      REFERENCIAS,
    ],
    nota: 'Este parecer não poderá ser utilizado para fins diferentes do apontado, possui caráter sigiloso, trata-se de documento extrajudicial e não responsabiliza a psicóloga por seu uso após a entrega.',
  },
};

export const TIPOS_SOLICITANTE = [
  'O próprio atendido',
  'Responsável legal',
  'Empresa',
  'Instituição de ensino',
  'Instituição pública',
  'Instituição privada',
  'Poder Judiciário',
  'Outro profissional',
  'Outro',
] as const;

export type Autor = { nome: string; categoria: string; registro: string };

/** O que a psicóloga preenche no assistente. Também é o rascunho guardado no aparelho. */
export type RascunhoCfp = {
  especie: EspecieCfp;
  /** Nome completo ou nome social de quem foi atendido. */
  atendido: string;
  /** Dados sociodemográficos, quando necessários (atestado). */
  sociodemografico: string;
  solicitante: string;
  tipoSolicitante: string;
  finalidade: string;
  /** Para quem o documento vai, se não é o solicitante (fica no registro). */
  destinatario: string;
  qualificacao: string;
  autores: Autor[];
  /** Texto de cada seção, pelo `id` (no multiprofissional: `analise:0`, `analise:1`…). */
  secoes: Record<string, string>;
  /** "30 dias", "6 meses"… */
  validade: string;
  /** Incluir a observação de sigilo e uso extrajudicial no fim. */
  nota: boolean;
};

export function rascunhoVazio(especie: EspecieCfp, atendido: string): RascunhoCfp {
  return {
    especie,
    atendido,
    sociodemografico: '',
    solicitante: '',
    tipoSolicitante: especie === 'declaracao' ? '' : TIPOS_SOLICITANTE[0],
    finalidade: '',
    destinatario: '',
    qualificacao: '',
    autores:
      especie === 'relatorio_multiprofissional' ? [{ nome: '', categoria: '', registro: '' }] : [],
    secoes: {},
    validade: especie === 'declaracao' || especie === 'atestado' ? '30 dias' : '6 meses',
    nota: especie !== 'declaracao',
  };
}

/**
 * As seções do documento, na ordem. No relatório multiprofissional cada profissional faz a sua
 * análise, com subtítulo de nome e categoria (art. 12, § 6º): a da psicóloga e uma por autor.
 */
export function secoesDe(especie: EspecieCfp, autores: readonly Autor[] = []): DefSecao[] {
  const def = ESPECIES[especie];
  if (!def.multiprofissional) return def.secoes;
  return def.secoes.flatMap((s) => {
    if (s.id !== 'analise') return [s];
    return [
      { ...s, id: 'analise:0', titulo: 'Análise: Psicologia' },
      ...autores.map((a, i) => ({
        id: `analise:${i + 1}`,
        titulo: `Análise: ${a.nome.trim() || `profissional ${i + 1}`}${a.categoria.trim() ? ` (${a.categoria.trim()})` : ''}`,
        ajuda:
          'A análise deste profissional, escrita por ele, com a ética e as técnicas da profissão dele.',
      })),
    ];
  });
}

export type Aviso = {
  /** `erro` impede emitir; `aviso` só alerta. */
  nivel: 'erro' | 'aviso';
  texto: string;
  /** O campo ou a seção a que se refere, para a tela pôr o aviso no lugar. */
  onde?: string;
};

/** Palavras de sintoma, estado psicológico ou diagnóstico (a declaração não pode ter, art. 9º). */
const L = '[\\p{L}\\d]';
const palavra = (raizes: string, flags = 'giu') =>
  new RegExp(`(?<!${L})(?:${raizes})(?!${L})`, flags);
const CLINICO = palavra(
  [
    'cid(?:-1[01])?',
    '[fgz]\\d{2}(?:\\.\\d)?',
    'diagn[oó]stic\\p{L}*',
    'transtorno\\p{L}*',
    's[ií]ndrome\\p{L}*',
    'sintoma\\p{L}*',
    'depress\\p{L}*',
    'deprimid\\p{L}*',
    'ansiedade',
    'ansios\\p{L}*',
    'p[aâ]nico',
    'fobia\\p{L}*',
    'tdah',
    'autis\\p{L}*',
    'tea',
    'bipolar\\p{L}*',
    'esquizofren\\p{L}*',
    'borderline',
    'obsess\\p{L}*',
    'compuls\\p{L}*',
    'surto\\p{L}*',
    'crises?',
    'idea[cç][aã]o',
    'suic\\p{L}*',
    'automutila\\p{L}*',
    'ins[oô]nia',
    'estresse',
    'burnout',
    'luto',
    'trauma\\p{L}*',
    'psic[oó]tic\\p{L}*',
    'del[ií]rio\\p{L}*',
    'alucina\\p{L}*',
  ].join('|'),
);

const CID = palavra('cid(?:-1[01])?|[fgz]\\d{2}(?:\\.\\d)?', 'iu');
const PRIMEIRA_PESSOA = palavra(
  'eu|meu|minha|meus|minhas|percebi|observei|atendi|avaliei|conclu[ií]',
  'iu',
);
/** Uma fala entre aspas com mais de 40 letras: parece transcrição literal. */
const FALA_LITERAL = /["“”][^"“”]{40,}["“”]/;

export const termosClinicos = (texto: string): string[] => [
  ...new Set([...texto.matchAll(CLINICO)].map((m) => m[0].toLowerCase())),
];

const vazio = (s: string | undefined) => !s?.trim();

/** As checagens antes de emitir. Erros impedem; avisos só alertam. */
export function conferir(r: RascunhoCfp): Aviso[] {
  const def = ESPECIES[r.especie];
  const avisos: Aviso[] = [];
  const erro = (texto: string, onde?: string) =>
    avisos.push({ nivel: 'erro', texto, ...(onde ? { onde } : {}) });
  const aviso = (texto: string, onde?: string) =>
    avisos.push({ nivel: 'aviso', texto, ...(onde ? { onde } : {}) });

  if (vazio(r.atendido))
    erro('Escreva o nome (ou o nome social) de quem foi atendido.', 'atendido');
  if (def.solicitante && vazio(r.solicitante)) erro('Diga quem pediu o documento.', 'solicitante');
  if (vazio(r.finalidade)) erro('Diga a finalidade do documento.', 'finalidade');
  if (def.qualificacao && vazio(r.qualificacao))
    erro('No parecer, informe sua qualificação na área em questão (art. 14).', 'qualificacao');
  if (def.multiprofissional) {
    if (r.autores.length === 0)
      erro('Inclua os outros profissionais que assinam o relatório.', 'autores');
    r.autores.forEach((a, i) => {
      if (vazio(a.nome) || vazio(a.categoria))
        erro(`Profissional ${i + 1}: escreva o nome e a categoria (ex.: Psiquiatra).`, 'autores');
    });
  }
  const secoes = secoesDe(r.especie, r.autores);
  for (const s of secoes) if (vazio(r.secoes[s.id])) erro(`Preencha a seção "${s.titulo}".`, s.id);
  if (vazio(r.validade))
    erro('Diga o prazo de validade do documento (art. 17). Ex.: 30 dias.', 'validade');

  const textos = secoes.map((s) => ({ id: s.id, texto: r.secoes[s.id] ?? '' }));
  if (r.especie === 'declaracao') {
    const termos = termosClinicos([r.finalidade, ...textos.map((t) => t.texto)].join(' '));
    if (termos.length)
      erro(
        `A declaração não pode registrar sintomas, situações ou estados psicológicos (art. 9º, § 1º). Tire: ${termos.join(', ')}.`,
        'acompanhamento',
      );
  }
  if (def.corrido) {
    for (const t of textos)
      if (/\n/.test(t.texto.trim()))
        erro(
          'O atestado é um texto corrido, sem parágrafos (art. 10, § 5º). Toque em "Juntar em texto corrido".',
          t.id,
        );
    if (textos.some((t) => CID.test(t.texto)))
      aviso('CID no atestado só quando for justificado (art. 10, § 6º).', 'condicoes');
  }
  if (r.especie === 'relatorio' || r.especie === 'relatorio_multiprofissional') {
    const comDiagnostico = textos.find((t) => CID.test(t.texto) || /diagn[oó]stic/i.test(t.texto));
    if (comDiagnostico)
      aviso(
        'O relatório não produz diagnóstico (art. 11). Se é o resultado de uma avaliação, use o laudo.',
        comDiagnostico.id,
      );
  }
  if (def.numerado) {
    const primeira = textos.find((t) => PRIMEIRA_PESSOA.test(t.texto));
    if (primeira)
      aviso(
        'A Resolução pede a terceira pessoa, de forma impessoal (art. 6º). Ex.: "observou-se" em vez de "observei".',
        primeira.id,
      );
  }
  const literal = textos.find((t) => FALA_LITERAL.test(t.texto));
  if (literal)
    aviso(
      'Parece uma fala transcrita. A Resolução pede para não transcrever as sessões, a não ser que seja justificado (art. 6º).',
      literal.id,
    );
  return avisos;
}

export const podeEmitir = (avisos: readonly Aviso[]) => avisos.every((a) => a.nivel !== 'erro');

/** Junta os parágrafos numa linha só (atestado em texto corrido). */
export const emTextoCorrido = (t: string) => t.replace(/\s*\n+\s*/g, ' ').trim();

/** Tudo que o molde cfp.typ precisa. Também é a "foto" guardada em documentos_emitidos. */
export type DadosCfp = {
  tipo: 'cfp';
  especie: EspecieCfp;
  titulo: string;
  /** Nome do atendido, no pé de cada folha. */
  atendido: string;
  identificacao: { rotulo: string; valor: string }[];
  secoes: { titulo: string; texto: string }[];
  numerado: boolean;
  corrido: boolean;
  /** O último parágrafo: o prazo de validade (art. 17). */
  validade: string;
  nota: string | null;
  /** Os outros profissionais que assinam (multiprofissional). */
  autores: Autor[];
  profissional: DadosDocumento['profissional'];
  localData: string;
  cor?: string;
};

export function fraseValidade(validade: string): string {
  const v = validade.trim().replace(/\.$/, '');
  return `Este documento tem validade de ${v}, a contar da data de emissão.`;
}

/** Monta os dados do PDF a partir do que a psicóloga preencheu (sem checar: use `conferir`). */
export function montarCfp(
  r: RascunhoCfp,
  profissional: DadosDocumento['profissional'],
  localData: string,
): DadosCfp {
  const def = ESPECIES[r.especie];
  const t = (s: string) => s.trim();
  const identificacao: DadosCfp['identificacao'] = [
    { rotulo: 'Nome', valor: t(r.atendido) },
    ...(t(r.sociodemografico) ? [{ rotulo: 'Dados', valor: t(r.sociodemografico) }] : []),
    ...(def.solicitante
      ? [
          {
            rotulo: 'Solicitante',
            valor: t(r.tipoSolicitante)
              ? `${t(r.solicitante)} (${t(r.tipoSolicitante)})`
              : t(r.solicitante),
          },
        ]
      : []),
    { rotulo: 'Finalidade', valor: t(r.finalidade) },
  ];
  if (def.numerado) {
    const autoria = [
      `${profissional.nome}, psicóloga(o), CRP ${profissional.crp}`,
      ...(def.qualificacao && t(r.qualificacao) ? [`Qualificação: ${t(r.qualificacao)}`] : []),
      ...r.autores.map((a) =>
        [t(a.nome), t(a.categoria), t(a.registro)].filter(Boolean).join(', '),
      ),
    ];
    identificacao.push({
      rotulo: r.autores.length ? 'Autores' : 'Autora/autor',
      valor: autoria.join('\n'),
    });
  }
  const secoes = secoesDe(r.especie, r.autores).map((s) => ({
    titulo: s.titulo,
    texto: def.corrido ? emTextoCorrido(r.secoes[s.id] ?? '') : t(r.secoes[s.id] ?? ''),
  }));
  return {
    tipo: 'cfp',
    especie: r.especie,
    titulo: def.titulo,
    atendido: t(r.atendido),
    identificacao,
    secoes,
    numerado: def.numerado,
    corrido: def.corrido ?? false,
    validade: fraseValidade(r.validade),
    nota: r.nota ? def.nota : null,
    autores: r.autores.map((a) => ({
      nome: t(a.nome),
      categoria: t(a.categoria),
      registro: t(a.registro),
    })),
    profissional,
    localData,
  };
}

type SessaoParaDeclaracao = {
  data: string | null;
  hora_inicio: string | null;
  duracao_min: number | null;
  presenca: string | null;
  online?: boolean | null;
};

const hora = (h: string) => h.replace(':', 'h');

/**
 * O texto da declaração a partir das sessões em que o paciente veio: local, dias, horários e
 * duração, sem nada sobre o estado psicológico. A psicóloga confere e ajusta.
 */
export function textoDeclaracao(
  sessoes: readonly SessaoParaDeclaracao[],
  cidade: string | null,
): string {
  const vieram = sessoes
    .filter(
      (s): s is SessaoParaDeclaracao & { data: string } => !!s.data && s.presenca === 'presente',
    )
    .sort((a, b) => a.data.localeCompare(b.data));
  if (vieram.length === 0) return '';
  const ultimas = vieram.slice(-12);
  const online = ultimas.every((s) => s.online);
  const presencial = ultimas.every((s) => !s.online);
  const local = online
    ? 'de forma online'
    : presencial
      ? `de forma presencial${cidade ? `, em ${cidade}` : ''}`
      : `de forma presencial${cidade ? `, em ${cidade},` : ''} e online`;
  const dias = ultimas.map((s) =>
    s.hora_inicio
      ? `${dataBr(s.data)}, às ${hora(s.hora_inicio)}${s.duracao_min ? ` (${s.duracao_min} minutos)` : ''}`
      : dataBr(s.data),
  );
  const lista = dias.length === 1 ? dias[0] : `${dias.slice(0, -1).join('; ')} e ${dias.at(-1)}`;
  const desde =
    vieram.length > ultimas.length
      ? ` O acompanhamento teve início em ${dataBr((vieram[0] as { data: string }).data)}, com ${vieram.length} sessões até agora.`
      : '';
  return `Compareceu a atendimento psicológico ${local}, ${dias.length === 1 ? 'no dia' : 'nos dias'} ${lista}.${desde}`;
}

/** O que a IA recebe da ficha: o essencial, cortado para caber no modelo do navegador. */
export type ContextoIA = {
  atendido: string;
  idade: number | null;
  profissao: string | null;
  escolaridade: string | null;
  planoTerapeutico: string | null;
  /** Os registros das sessões, já em texto (ia.ts › textoDosRegistros). */
  registros: string;
  quantasSessoes: number;
  primeira: string | null;
  ultima: string | null;
};

const LIMITE_REGISTROS = 6_000;

/** A instrução da IA para uma seção (ou `null`, se a seção não é para a IA). */
export function instrucaoIA(especie: EspecieCfp, secao: DefSecao): string | null {
  if (!secao.ia) return null;
  const def = ESPECIES[especie];
  return (
    `Você ajuda uma psicóloga a rascunhar um ${def.titulo} conforme a Resolução CFP nº 06/2019. ` +
    `${secao.ia} Use linguagem técnica, formal, objetiva e impessoal, em terceira pessoa ` +
    '(ex.: "observou-se"). Não transcreva falas. Use apenas o que está nos dados e nos registros: ' +
    'nunca invente fatos, falas, testes, referências ou diagnósticos. Onde faltar informação, ' +
    'escreva [completar: o que falta]. Responda em português do Brasil, só com o texto da seção, ' +
    'sem título, sem introdução e sem comentários.'
  );
}

/** O texto de entrada da IA: a ficha, o que já foi escrito no documento e os registros. */
export function entradaIA(r: RascunhoCfp, secao: DefSecao, c: ContextoIA): string {
  const ja = secoesDe(r.especie, r.autores)
    .filter((s) => s.id !== secao.id && r.secoes[s.id]?.trim())
    .map((s) => `${s.titulo}:\n${r.secoes[s.id]?.trim()}`);
  const registros =
    c.registros.length > LIMITE_REGISTROS ? `${c.registros.slice(-LIMITE_REGISTROS)}` : c.registros;
  return [
    `Documento: ${ESPECIES[r.especie].titulo}.`,
    `Finalidade: ${r.finalidade.trim() || 'não informada'}.`,
    ...(ESPECIES[r.especie].solicitante
      ? [`Solicitante: ${r.solicitante.trim() || 'não informado'}.`]
      : []),
    `Atendido: ${r.atendido.trim()}${c.idade !== null ? `, ${c.idade} anos` : ''}${c.profissao ? `, ${c.profissao}` : ''}${c.escolaridade ? `, escolaridade ${c.escolaridade}` : ''}.`,
    `Sessões registradas: ${c.quantasSessoes}${c.primeira && c.ultima ? `, de ${dataBr(c.primeira)} a ${dataBr(c.ultima)}` : ''}.`,
    ...(c.planoTerapeutico?.trim() ? [`Plano terapêutico:\n${c.planoTerapeutico.trim()}`] : []),
    ...(ja.length ? ['Seções já escritas:', ...ja] : []),
    `Registros das sessões:\n${registros || 'nenhum registro.'}`,
    `Agora escreva a seção "${secao.titulo}".`,
  ].join('\n\n');
}
