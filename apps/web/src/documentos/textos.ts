// Texto do recibo e da declaração. Corrige o que o app antigo fazia (mapa do legado §7.3):
// - nada de "inscrito" no masculino fixo: a frase não depende do gênero de ninguém;
// - a duração é a da sessão, não 50 minutos fixos;
// - o recibo traz o valor por extenso e pode juntar várias sessões;
// - sem CPF cadastrado, a frase não fica com um buraco.
import {
  calcularResultado,
  dataBr,
  type EstruturaQuestionario,
  formatarCpf,
  formatarReais,
  opcoesDoItem,
  pontosDaResposta,
  type RespostasQuestionario,
  reaisPorExtenso,
} from '@psixia/core';
import { VARIAVEIS_SESSAO, valoresDeSessao } from '../app/variaveisSessao';
import { type Assinante, extrasDo, LINHA_EM_BRANCO, type TipoPronto } from './prontos';

export type Profissional = {
  nome: string;
  crp: string;
  cpf: string | null;
  cidade: string | null;
  uf: string | null;
  cnpj?: string | null;
  telefone?: string | null;
  email?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  cep?: string | null;
};

export type SessaoDocumento = {
  data: string;
  hora_inicio: string | null;
  duracao_min: number | null;
  valor_centavos: number | null;
  /**
   * A sessão foi falta (cobrada). O recibo não pode dizer que ela foi "realizada": diz que estava
   * agendada.
   */
  falta?: boolean;
};

export type PacienteDocumento = { nome: string; cpf: string | null };

export type TipoDocumento = 'recibo' | 'declaracao';

/** Tudo que o molde do PDF precisa, já pronto. Também é a "foto" guardada em documentos_emitidos. */
export type DadosDocumento = {
  /**
   * `documento` = um modelo novo, feito pela psicóloga (atestado, encaminhamento…); os prontos do
   * Psixia (contrato, consentimentos, encaminhamento) saem com o tipo deles.
   */
  tipo: TipoDocumento | TipoPronto | 'documento';
  titulo: string;
  texto: string;
  profissional: {
    nome: string;
    crp: string;
    cpf: string | null;
    cnpj?: string | null;
    /** Endereço, telefone e e-mail numa linha, no pé da folha. */
    contato?: string | null;
  };
  /** "São Paulo, 21 de outubro de 2026". */
  localData: string;
  /** Cor da clínica no papel (borda e título). Sem ela (documentos antigos), a do Psixia. */
  cor?: string;
  /** Quem assina além da psicóloga (contrato, termos), com o nome embaixo da linha. */
  assinantes?: { papel: string; nome: string }[];
  /**
   * Grupo fiscal (06/11): o Pix copia e cola (sem valor) que vira o QR no pé do recibo, e a chave
   * escrita ao lado. Só quando a psicóloga escolheu pôr o Pix no recibo.
   */
  pix?: { codigo: string; chave: string };
};

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** `2026-10-21` → `21 de outubro de 2026`. */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  if (!a || !m || !d || !MESES[m - 1]) return iso;
  return `${d === 1 ? '1º' : d} de ${MESES[m - 1]} de ${a}`;
}

/** `["01/10", "08/10", "15/10"]` → `01/10, 08/10 e 15/10`. */
function lista(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

const quem = (p: PacienteDocumento) =>
  p.cpf ? `${p.nome}, CPF nº ${formatarCpf(p.cpf)},` : `${p.nome}`;

function localData(p: Profissional, emissao: string): string {
  const lugar = p.cidade ? `${p.cidade}${p.uf ? `/${p.uf}` : ''}, ` : '';
  return `${lugar}${dataPorExtenso(emissao)}`;
}

const formatarCnpj = (c: string) =>
  c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const formatarCep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, '$1-$2');

function base(p: Profissional) {
  const endereco = [
    [p.logradouro, p.numero].filter(Boolean).join(', '),
    [p.cidade, p.uf].filter(Boolean).join('/'),
    p.cep ? `CEP ${formatarCep(p.cep)}` : null,
  ].filter(Boolean);
  const contato = [endereco.join(' · '), p.telefone, p.email].filter(Boolean).join(' · ');
  return {
    nome: p.nome,
    crp: p.crp,
    cpf: p.cpf ? formatarCpf(p.cpf) : null,
    cnpj: p.cnpj ? formatarCnpj(p.cnpj) : null,
    contato: contato || null,
  };
}

export type TipoModelo = TipoDocumento | TipoPronto | 'documento';

/**
 * Campos que um modelo de documento pode usar, entre chaves: `{paciente}`. Os de sessão só valem
 * no recibo e na declaração (que nascem de sessões escolhidas). Alguns já trazem a gramática
 * pronta ("à sessão" ou "às 3 sessões"), para o texto padrão sair igual ao que o app sempre gerou.
 */
export const CAMPOS: readonly { campo: string; rotulo: string; sessao?: true }[] = [
  { campo: 'profissional', rotulo: 'Seu nome' },
  { campo: 'crp', rotulo: 'CRP' },
  { campo: 'cpf_profissional', rotulo: 'Seu CPF' },
  { campo: 'cnpj', rotulo: 'CNPJ' },
  { campo: 'paciente', rotulo: 'Nome do paciente' },
  { campo: 'cpf_paciente', rotulo: 'CPF do paciente' },
  { campo: 'paciente_e_cpf', rotulo: 'Paciente e CPF (com vírgulas)' },
  { campo: 'nascimento_paciente', rotulo: 'Nascimento do paciente' },
  { campo: 'valor_sessao', rotulo: 'Valor da sessão do paciente' },
  { campo: 'contato_emergencia', rotulo: 'Contato de emergência' },
  { campo: 'cidade', rotulo: 'Cidade/UF' },
  { campo: 'data_emissao', rotulo: 'Data de hoje por extenso' },
  { campo: 'datas', rotulo: 'Datas das sessões', sessao: true },
  { campo: 'quando', rotulo: 'Dia, hora e duração', sessao: true },
  { campo: 'quantidade', rotulo: 'Número de sessões', sessao: true },
  { campo: 'as_sessoes', rotulo: '"à sessão" ou "às N sessões"', sessao: true },
  { campo: 'realizadas', rotulo: '"realizada" ou "realizadas"', sessao: true },
  { campo: 'hora', rotulo: 'Hora da sessão', sessao: true },
  { campo: 'duracao', rotulo: 'Duração da sessão', sessao: true },
  { campo: 'valor', rotulo: 'Valor', sessao: true },
  { campo: 'valor_extenso', rotulo: 'Valor por extenso', sessao: true },
  // As mesmas variáveis de sessão das campanhas e mensagens (app/variaveisSessao.ts): valem em
  // qualquer modelo, pois vêm do histórico do paciente e não das sessões escolhidas.
  ...VARIAVEIS_SESSAO.map((v) => ({ campo: v.chave, rotulo: v.rotulo })),
];

/** O texto que o Psixia usa quando a psicóloga não personalizou o modelo. */
export const MODELOS_PADRAO: Record<TipoDocumento, { titulo: string; texto: string }> = {
  recibo: {
    titulo: 'Recibo',
    texto:
      'Eu, {profissional}, psicólogo(a), CRP {crp}, declaro que recebi de {paciente_e_cpf} a quantia de {valor} ({valor_extenso}), referente {as_sessoes} de psicoterapia {realizadas} em {datas}.',
  },
  declaracao: {
    titulo: 'Declaração de comparecimento',
    texto:
      'Eu, {profissional}, psicólogo(a), CRP {crp}, declaro, para os devidos fins, que {paciente_e_cpf} esteve em atendimento psicológico {quando}.',
  },
};

/** O recibo padrão quando há falta cobrada entre as sessões: "agendada para", não "realizada". */
export const RECIBO_COM_FALTA = {
  titulo: 'Recibo',
  texto:
    'Eu, {profissional}, psicólogo(a), CRP {crp}, declaro que recebi de {paciente_e_cpf} a quantia de {valor} ({valor_extenso}), referente {as_sessoes} de psicoterapia {realizadas} para {datas}.',
};

export type PacienteCampos = PacienteDocumento & {
  nascimento?: string | null;
  valor_sessao_centavos?: number | null;
  /** Nome e telefone do contato de emergência do cadastro. */
  contato?: string | null;
  /** Valores prontos de valoresDeSessao (próxima sessão, dias desde a última…); sem eles, vazios. */
  variaveisSessao?: Record<string, string>;
};

export function valoresCampos(
  p: Profissional,
  paciente: PacienteCampos,
  sessoes: readonly SessaoDocumento[],
  emissao: string,
): Record<string, string> {
  const todas = [...sessoes].sort((a, b) => a.data.localeCompare(b.data));
  const [primeira] = todas;
  const n = todas.length;
  const total = todas.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
  const datas = lista(todas.map((s) => dataBr(s.data)));
  let quando = '';
  if (n === 1 && primeira) {
    const hora = primeira.hora_inicio ? `, às ${primeira.hora_inicio.replace(':', 'h')}` : '';
    const duracao = primeira.duracao_min ? `, com duração de ${primeira.duracao_min} minutos` : '';
    quando = `no dia ${datas}${hora}${duracao}`;
  } else if (n > 1) {
    quando = `nos dias ${datas}, em ${n} sessões`;
  }
  const b = base(p);
  return {
    ...(paciente.variaveisSessao ?? valoresDeSessao([], emissao)),
    profissional: p.nome,
    crp: p.crp,
    cpf_profissional: b.cpf ?? '',
    cnpj: b.cnpj ?? '',
    paciente: paciente.nome,
    cpf_paciente: paciente.cpf ? formatarCpf(paciente.cpf) : '',
    paciente_e_cpf: quem(paciente),
    nascimento_paciente: paciente.nascimento ? dataBr(paciente.nascimento) : '',
    valor_sessao:
      paciente.valor_sessao_centavos != null
        ? `${formatarReais(paciente.valor_sessao_centavos)} (${reaisPorExtenso(paciente.valor_sessao_centavos)})`
        : LINHA_EM_BRANCO,
    contato_emergencia: paciente.contato || LINHA_EM_BRANCO,
    cidade: [p.cidade, p.uf].filter(Boolean).join('/'),
    data_emissao: dataPorExtenso(emissao),
    datas,
    quando,
    quantidade: n ? String(n) : '',
    as_sessoes: n === 1 ? 'à sessão' : n > 1 ? `às ${n} sessões` : '',
    // Com falta entre as sessões, ninguém "realizou": o campo vira "agendada(s)".
    realizadas: todas.some((s) => s.falta)
      ? n === 1
        ? 'agendada'
        : 'agendadas'
      : n === 1
        ? 'realizada'
        : n > 1
          ? 'realizadas'
          : '',
    hora: n === 1 && primeira?.hora_inicio ? primeira.hora_inicio.replace(':', 'h') : '',
    duracao: n === 1 && primeira?.duracao_min ? `${primeira.duracao_min} minutos` : '',
    valor: n ? formatarReais(total) : '',
    valor_extenso: n ? reaisPorExtenso(total) : '',
  };
}

/**
 * Campos entre chaves que não existem (erro de digitação), para a tela avisar antes de salvar. Os
 * campos extras de um modelo pronto (responsável, destino…) só existem no modelo daquele tipo.
 */
export function camposDesconhecidos(texto: string, tipo?: TipoModelo): string[] {
  const conhecidos = new Set([
    ...CAMPOS.map((c) => c.campo),
    ...(tipo ? extrasDo(tipo).map((c) => c.campo) : []),
  ]);
  return [...new Set([...texto.matchAll(/\{([^{}]*)\}/g)].map((m) => (m[1] ?? '').trim()))].filter(
    (c) => !conhecidos.has(c),
  );
}

/** Troca cada `{campo}` pelo valor; campo desconhecido fica como está, para ninguém perder texto. */
export function preencher(texto: string, valores: Record<string, string>): string {
  return texto.replace(/\{([^{}]*)\}/g, (todo, c: string) => valores[c.trim()] ?? todo);
}

const PAPEL: Record<Assinante, string> = {
  paciente: 'Paciente',
  responsavel: 'Responsável legal',
};

/** Um modelo (padrão ou da psicóloga) já preenchido, pronto para o molde do PDF. */
export function documentoDoModelo(
  tipo: TipoModelo,
  modelo: { titulo: string; texto: string; assinantes?: readonly Assinante[] },
  profissional: Profissional,
  paciente: PacienteCampos,
  sessoes: readonly SessaoDocumento[],
  emissao: string,
  /** Os campos extras do modelo pronto (responsável, destino…), digitados na hora de emitir. */
  extras: Record<string, string> = {},
): DadosDocumento {
  const vazios = Object.fromEntries(extrasDo(tipo).map((c) => [c.campo, LINHA_EM_BRANCO]));
  const preenchidos = Object.fromEntries(
    Object.entries(extras)
      .map(([k, v]) => [k, v.trim()] as const)
      .filter(([, v]) => v !== ''),
  );
  const valores = {
    ...valoresCampos(profissional, paciente, sessoes, emissao),
    ...vazios,
    ...preenchidos,
  };
  const assinantes = (modelo.assinantes ?? []).map((a) => ({
    papel: PAPEL[a],
    nome: a === 'paciente' ? paciente.nome : (preenchidos.responsavel ?? ''),
  }));
  return {
    tipo,
    titulo: preencher(modelo.titulo, valores),
    texto: preencher(modelo.texto, valores),
    profissional: base(profissional),
    localData: localData(profissional, emissao),
    ...(assinantes.length ? { assinantes } : {}),
  };
}

export function recibo(
  profissional: Profissional,
  paciente: PacienteDocumento,
  sessoes: readonly SessaoDocumento[],
  emissao: string,
  modelo?: { titulo: string; texto: string },
): DadosDocumento {
  if (sessoes.length === 0) throw new Error('Escolha ao menos uma sessão.');
  const padrao = sessoes.some((s) => s.falta) ? RECIBO_COM_FALTA : MODELOS_PADRAO.recibo;
  return documentoDoModelo('recibo', modelo ?? padrao, profissional, paciente, sessoes, emissao);
}

export function declaracao(
  profissional: Profissional,
  paciente: PacienteDocumento,
  sessoes: SessaoDocumento | readonly SessaoDocumento[],
  emissao: string,
  modelo: { titulo: string; texto: string } = MODELOS_PADRAO.declaracao,
): DadosDocumento {
  const todas = Array.isArray(sessoes) ? sessoes : [sessoes as SessaoDocumento];
  if (todas.length === 0) throw new Error('Escolha ao menos uma sessão.');
  return documentoDoModelo('declaracao', modelo, profissional, paciente, todas, emissao);
}

/** Relatório de um formulário (anamnese, histórico…). Também é a "foto" em documentos_emitidos. */
export type DadosRelatorio = {
  tipo: 'relatorio';
  titulo: string;
  paciente: { nome: string; codigo: string; nascimento: string | null };
  /** "Preenchido em 12/10/2026 · versão 2 do formulário". */
  sobre: string;
  secoes: { titulo: string; itens: { pergunta: string; resposta: string }[] }[];
  profissional: DadosDocumento['profissional'];
  localData: string;
  cor?: string;
};

export function relatorio(
  profissional: Profissional,
  c: {
    modelo: string;
    paciente: DadosRelatorio['paciente'];
    preenchidoEm: string | null;
    versao: number;
    secoes: DadosRelatorio['secoes'];
  },
  emissao: string,
): DadosRelatorio {
  const sobre = [
    c.preenchidoEm ? `Preenchido em ${dataBr(c.preenchidoEm)}` : null,
    `versão ${c.versao} do formulário`,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    tipo: 'relatorio',
    titulo: c.modelo.replace(/\s*\(padrão (?:Psixia|Solaf|PsiEasy)\)$/, ''),
    paciente: {
      ...c.paciente,
      nascimento: c.paciente.nascimento ? dataBr(c.paciente.nascimento) : null,
    },
    sobre: sobre.charAt(0).toUpperCase() + sobre.slice(1),
    secoes: c.secoes,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}

/** O resultado de um questionário (escala, inventário) no mesmo molde do relatório. */
export function resultadoQuestionario(
  profissional: Profissional,
  paciente: DadosRelatorio['paciente'],
  a: {
    nome: string;
    aplicadoEm: string;
    estrutura: EstruturaQuestionario;
    respostas: RespostasQuestionario;
    observacoes: string | null;
  },
  emissao: string,
): DadosRelatorio {
  const e = a.estrutura;
  const r = calcularResultado(e, a.respostas);
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  const resultado = [
    {
      pergunta: e.calculo === 'media' ? 'Média' : 'Pontuação total',
      resposta:
        r.pontuacao === null
          ? '—'
          : `${fmt(r.pontuacao)} (de ${fmt(r.minimo)} a ${fmt(r.maximo)})${
              r.completo ? '' : ` · ${r.respondidas} de ${r.total} perguntas respondidas`
            }`,
    },
    ...(r.faixa
      ? [
          {
            pergunta: 'Classificação',
            resposta: [r.faixa.rotulo, r.faixa.texto].filter(Boolean).join('\n'),
          },
        ]
      : []),
    ...r.alertas.map((x) => ({
      pergunta: `Atenção: pergunta ${x.item}`,
      resposta: `${x.texto}\nResposta: ${x.resposta}`,
    })),
    ...(a.observacoes ? [{ pergunta: 'Observações', resposta: a.observacoes }] : []),
  ];
  const respostas = e.itens.map((item, i) => {
    const escolha = a.respostas[item.id];
    const opcao =
      escolha === null || escolha === undefined ? undefined : opcoesDoItem(e, item)[escolha];
    const pontos =
      escolha === null || escolha === undefined ? null : pontosDaResposta(e, item, escolha);
    return {
      pergunta: `${i + 1}. ${item.texto}`,
      resposta: opcao
        ? `${opcao.rotulo} (${pontos === 1 ? '1 ponto' : `${fmt(pontos ?? 0)} pontos`})`
        : 'Sem resposta',
    };
  });
  const secoes: DadosRelatorio['secoes'] = [
    { titulo: 'Resultado', itens: resultado },
    {
      titulo: 'Respostas',
      itens: e.instrucao
        ? [{ pergunta: 'Instrução', resposta: e.instrucao }, ...respostas]
        : respostas,
    },
  ];
  if (e.referencia)
    secoes.push({ titulo: 'Referência', itens: [{ pergunta: 'Fonte', resposta: e.referencia }] });
  return {
    tipo: 'relatorio',
    titulo: a.nome,
    paciente: { ...paciente, nascimento: paciente.nascimento ? dataBr(paciente.nascimento) : null },
    sobre: `Aplicado em ${dataBr(a.aplicadoEm)}`,
    secoes,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}

/**
 * Recibo de uma parcela de pacote (grupo fiscal, 06/11): um recibo por pagamento. Quando outra
 * pessoa paga (o responsável), o recibo sai no nome dela, citando o paciente.
 */
export function reciboParcela(
  profissional: Profissional,
  paciente: PacienteDocumento & { pagadorNome?: string | null; pagadorCpf?: string | null },
  parcela: { numero: number; de: number; valor_centavos: number; pacote: string; pago_em: string },
  emissao: string,
): DadosDocumento {
  const outro = paciente.pagadorNome?.trim();
  const pagador = outro ? quem({ nome: outro, cpf: paciente.pagadorCpf ?? null }) : quem(paciente);
  const deQuem = outro ? ` do(a) paciente ${paciente.nome}` : '';
  const pacote = parcela.pacote.toLocaleLowerCase('pt-BR');
  const qual =
    parcela.de > 1
      ? `à parcela ${parcela.numero} de ${parcela.de} do(a) ${pacote}`
      : `ao(à) ${pacote}`;
  return {
    tipo: 'recibo',
    titulo: 'Recibo',
    texto: `Eu, ${profissional.nome}, psicólogo(a), CRP ${profissional.crp}, declaro que recebi de ${pagador} a quantia de ${formatarReais(parcela.valor_centavos)} (${reaisPorExtenso(parcela.valor_centavos)}), em ${dataBr(parcela.pago_em)}, referente ${qual} de psicoterapia${deQuem}.`,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}

/**
 * O pacote para supervisão (06/11), já pseudonimizado, no mesmo molde do relatório. Não entra nos
 * documentos do paciente: é material de estudo da psicóloga.
 */
export function pacoteSupervisao(
  profissional: Profissional,
  p: {
    titulo: string;
    paciente: string;
    contexto: string;
    sessoes: readonly { rotulo: string; texto: string }[];
  },
  emissao: string,
): DadosRelatorio {
  const n = p.sessoes.length;
  return {
    tipo: 'relatorio',
    titulo: p.titulo,
    paciente: { nome: p.paciente, codigo: '', nascimento: null },
    sobre: `${n} ${n === 1 ? 'sessão' : 'sessões'} · nomes, lugares, datas e contatos trocados por marcadores`,
    secoes: [
      ...(p.contexto.trim()
        ? [
            {
              titulo: 'Para a supervisão',
              itens: [{ pergunta: 'Contexto e dúvidas', resposta: p.contexto.trim() }],
            },
          ]
        : []),
      {
        titulo: 'Registros das sessões',
        itens: p.sessoes.map((s) => ({ pergunta: s.rotulo, resposta: s.texto })),
      },
    ],
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}
