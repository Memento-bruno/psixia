// Questionários com pontuação (escalas e inventários) e as aplicações em cada paciente. A
// estrutura e o cálculo ficam em `@psieasy/core` › questionarios; aqui só o que vai e vem do banco.
//
// Cada aplicação guarda uma foto da estrutura da hora em que foi feita: se a psicóloga muda o
// questionário depois, o resultado antigo continua saindo igual (como as versões dos formulários).
import {
  calcularResultado,
  ErroQuestionario,
  type EstruturaQuestionario,
  estruturaEmBranco,
  MODELOS_PRONTOS,
  type RespostasQuestionario,
  type ResultadoQuestionario,
  validarEstrutura,
} from '@psieasy/core';
import { type Banco, inserir, schema, uuidv7, valor } from '@psieasy/db';
import { ErroValidacao } from './pacientes';

export type ResumoQuestionario = {
  id: string;
  nome: string;
  sigla: string | null;
  perguntas: number;
  aplicacoes: number;
  arquivado: boolean;
  origem: string | null;
};

export type Questionario = {
  id: string;
  nome: string;
  sigla: string | null;
  versao: number;
  origem: string | null;
  arquivado: boolean;
  aplicacoes: number;
  estrutura: EstruturaQuestionario;
};

export type DadosQuestionario = {
  nome: string;
  sigla: string | null;
  estrutura: EstruturaQuestionario;
};

export type Aplicacao = {
  id: string;
  questionarioId: string;
  nome: string;
  sigla: string | null;
  aplicadoEm: string;
  versao: number;
  estrutura: EstruturaQuestionario;
  respostas: RespostasQuestionario;
  pontuacao: number | null;
  faixa: string | null;
  observacoes: string | null;
  resultado: ResultadoQuestionario;
};

export type DadosAplicacao = {
  aplicadoEm: string;
  respostas: RespostasQuestionario;
  observacoes: string | null;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

function lerJson<T>(texto: string, padrao: T): T {
  try {
    return JSON.parse(texto) as T;
  } catch {
    return padrao;
  }
}

/** A foto guardada na aplicação traz também o nome e a sigla do questionário daquela hora. */
type Foto = EstruturaQuestionario & { nome?: string; sigla?: string | null };

export function listarQuestionarios(banco: Banco): ResumoQuestionario[] {
  return banco
    .all<{
      id: string;
      nome: string;
      sigla: string | null;
      estrutura: string;
      arquivado_em: string | null;
      origem: string | null;
      aplicacoes: number;
    }>(
      `SELECT q.id, q.nome, q.sigla, q.estrutura, q.arquivado_em, q.origem,
              (SELECT count(*) FROM aplicacoes_questionario a
                 JOIN pacientes p ON p.id = a.paciente_id AND p.excluido_em IS NULL
                WHERE a.questionario_id = q.id AND a.excluido_em IS NULL) AS aplicacoes
         FROM questionarios q WHERE q.excluido_em IS NULL
        ORDER BY q.nome COLLATE NOCASE`,
    )
    .map((q) => ({
      id: q.id,
      nome: q.nome,
      sigla: q.sigla,
      perguntas: lerJson<EstruturaQuestionario>(q.estrutura, estruturaEmBranco()).itens.length,
      aplicacoes: Number(q.aplicacoes),
      arquivado: q.arquivado_em !== null,
      origem: q.origem,
    }));
}

export function obterQuestionario(banco: Banco, id: string): Questionario | null {
  const q = banco.all<{
    id: string;
    nome: string;
    sigla: string | null;
    versao: number;
    origem: string | null;
    arquivado_em: string | null;
    estrutura: string;
  }>(
    `SELECT id, nome, sigla, versao, origem, arquivado_em, estrutura
       FROM questionarios WHERE id = ? AND excluido_em IS NULL`,
    [id],
  )[0];
  if (!q) return null;
  return {
    id: q.id,
    nome: q.nome,
    sigla: q.sigla,
    versao: Number(q.versao),
    origem: q.origem,
    arquivado: q.arquivado_em !== null,
    aplicacoes: Number(
      valor<number>(
        banco,
        'SELECT count(*) FROM aplicacoes_questionario WHERE questionario_id = ? AND excluido_em IS NULL',
        [id],
      ) ?? 0,
    ),
    estrutura: lerJson<EstruturaQuestionario>(q.estrutura, estruturaEmBranco()),
  };
}

function limparDados(d: DadosQuestionario): DadosQuestionario {
  const nome = d.nome.trim().replace(/\s+/g, ' ');
  const erros: Record<string, string> = {};
  if (!nome) erros.nome = 'Dê um nome ao questionário.';
  let estrutura: EstruturaQuestionario | undefined;
  try {
    estrutura = validarEstrutura(d.estrutura);
  } catch (e) {
    if (!(e instanceof ErroQuestionario)) throw e;
    erros.estrutura = e.erros.join(' ');
  }
  if (Object.keys(erros).length || !estrutura) throw new ErroValidacao(erros);
  return { nome, sigla: d.sigla?.trim() || null, estrutura };
}

/**
 * Cria um questionário: em branco, de um modelo pronto (`origem`, ex.: `exemplo:ficticio`) ou com a
 * estrutura dada (cópia, importação). Devolve o id.
 */
export function criarQuestionario(
  banco: Banco,
  pedido: { origem?: string; dados?: DadosQuestionario },
  agora = new Date(),
): string {
  const modelo = pedido.origem
    ? MODELOS_PRONTOS.find((m) => m.origem === pedido.origem)
    : undefined;
  if (pedido.origem && !modelo && !pedido.dados) throw new Error('Modelo não encontrado.');
  const d: DadosQuestionario =
    pedido.dados ??
    (modelo
      ? { nome: modelo.nome, sigla: modelo.sigla || null, estrutura: modelo.estrutura }
      : {
          nome: 'Novo questionário',
          sigla: null,
          estrutura: { ...estruturaEmBranco(), itens: [{ id: 'i1', texto: 'Pergunta 1' }] },
        });
  const limpo = limparDados(d);
  const iso = agora.toISOString();
  const id = uuidv7();
  inserir(banco, schema.questionarios, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    nome: limpo.nome,
    sigla: limpo.sigla,
    estrutura: JSON.stringify(limpo.estrutura),
    versao: 1,
    origem: pedido.origem ?? null,
  });
  return id;
}

export function salvarQuestionario(
  banco: Banco,
  id: string,
  dados: DadosQuestionario,
  agora = new Date(),
) {
  const d = limparDados(dados);
  const atual = obterQuestionario(banco, id);
  if (!atual) throw new Error('Questionário não encontrado.');
  const mudouEstrutura = JSON.stringify(atual.estrutura) !== JSON.stringify(d.estrutura);
  banco.run(
    `UPDATE questionarios SET nome = ?, sigla = ?, estrutura = ?, versao = ?, atualizado_em = ?
      WHERE id = ?`,
    [
      d.nome,
      d.sigla,
      JSON.stringify(d.estrutura),
      atual.versao + (mudouEstrutura ? 1 : 0),
      agora.toISOString(),
      id,
    ],
  );
}

export function arquivarQuestionario(
  banco: Banco,
  id: string,
  arquivar: boolean,
  agora = new Date(),
) {
  const iso = agora.toISOString();
  banco.run('UPDATE questionarios SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
    arquivar ? iso : null,
    iso,
    id,
  ]);
}

/** Excluir de vez só sem aplicações: com aplicações, o certo é arquivar (o histórico fica). */
export function excluirQuestionario(banco: Banco, id: string, agora = new Date()) {
  const n = obterQuestionario(banco, id)?.aplicacoes ?? 0;
  if (n > 0)
    throw new ErroValidacao({
      questionario: `Já foi aplicado ${n} ${n === 1 ? 'vez' : 'vezes'}. Arquive em vez de excluir: o histórico dos pacientes continua.`,
    });
  const iso = agora.toISOString();
  banco.run('UPDATE questionarios SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}

// ─── Aplicações ──────────────────────────────────────────────────────────────────────────────

type LinhaAplicacao = {
  id: string;
  questionario_id: string;
  aplicado_em: string;
  versao_questionario: number;
  estrutura: string;
  respostas: string;
  pontuacao: number | null;
  faixa: string | null;
  observacoes: string | null;
  nome_atual: string | null;
  sigla_atual: string | null;
};

function paraAplicacao(l: LinhaAplicacao): Aplicacao {
  const foto = lerJson<Foto>(l.estrutura, estruturaEmBranco());
  const respostas = lerJson<RespostasQuestionario>(l.respostas, {});
  return {
    id: l.id,
    questionarioId: l.questionario_id,
    nome: foto.nome ?? l.nome_atual ?? 'Questionário',
    sigla: foto.sigla ?? l.sigla_atual ?? null,
    aplicadoEm: l.aplicado_em,
    versao: Number(l.versao_questionario),
    estrutura: foto,
    respostas,
    pontuacao: l.pontuacao === null ? null : Number(l.pontuacao),
    faixa: l.faixa,
    observacoes: l.observacoes,
    resultado: calcularResultado(foto, respostas),
  };
}

const SELECT_APLICACAO = `SELECT a.id, a.questionario_id, a.aplicado_em, a.versao_questionario,
       a.estrutura, a.respostas, a.pontuacao, a.faixa, a.observacoes,
       q.nome AS nome_atual, q.sigla AS sigla_atual
  FROM aplicacoes_questionario a LEFT JOIN questionarios q ON q.id = a.questionario_id`;

/** As aplicações do paciente, da mais recente para a mais antiga. */
export function listarAplicacoes(banco: Banco, pacienteId: string): Aplicacao[] {
  return banco
    .all<LinhaAplicacao>(
      `${SELECT_APLICACAO} WHERE a.paciente_id = ? AND a.excluido_em IS NULL
        ORDER BY a.aplicado_em DESC, a.criado_em DESC`,
      [pacienteId],
    )
    .map(paraAplicacao);
}

export function obterAplicacao(banco: Banco, id: string): Aplicacao | null {
  const l = banco.all<LinhaAplicacao>(
    `${SELECT_APLICACAO} WHERE a.id = ? AND a.excluido_em IS NULL`,
    [id],
  )[0];
  return l ? paraAplicacao(l) : null;
}

function conferirAplicacao(estrutura: EstruturaQuestionario, d: DadosAplicacao) {
  const erros: Record<string, string> = {};
  if (!DATA.test(d.aplicadoEm)) erros.aplicadoEm = 'Diga quando foi aplicado.';
  const respostas: RespostasQuestionario = {};
  for (const item of estrutura.itens) {
    const r = d.respostas[item.id];
    const n = item.opcoes?.length ? item.opcoes.length : estrutura.opcoes.length;
    respostas[item.id] = typeof r === 'number' && Number.isInteger(r) && r >= 0 && r < n ? r : null;
  }
  const resultado = calcularResultado(estrutura, respostas);
  if (resultado.respondidas === 0) erros.respostas = 'Marque pelo menos uma resposta.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return { respostas, resultado };
}

/**
 * Grava uma aplicação nova (`id` nulo), com a foto da estrutura de agora, ou corrige uma antiga
 * (que continua com a foto dela). Devolve o id.
 */
export function salvarAplicacao(
  banco: Banco,
  pedido: { id: string | null; questionarioId: string; pacienteId: string; dados: DadosAplicacao },
  agora = new Date(),
): string {
  const iso = agora.toISOString();
  const observacoes = pedido.dados.observacoes?.trim() || null;
  if (pedido.id) {
    const antiga = obterAplicacao(banco, pedido.id);
    if (!antiga) throw new Error('Aplicação não encontrada.');
    const { respostas, resultado } = conferirAplicacao(antiga.estrutura, pedido.dados);
    banco.run(
      `UPDATE aplicacoes_questionario SET aplicado_em = ?, respostas = ?, pontuacao = ?, faixa = ?,
         observacoes = ?, atualizado_em = ? WHERE id = ?`,
      [
        pedido.dados.aplicadoEm,
        JSON.stringify(respostas),
        resultado.pontuacao,
        resultado.faixa?.rotulo ?? null,
        observacoes,
        iso,
        pedido.id,
      ],
    );
    return pedido.id;
  }
  const q = obterQuestionario(banco, pedido.questionarioId);
  if (!q) throw new Error('Questionário não encontrado.');
  const { respostas, resultado } = conferirAplicacao(q.estrutura, pedido.dados);
  const foto: Foto = { ...q.estrutura, nome: q.nome, sigla: q.sigla };
  const id = uuidv7();
  inserir(banco, schema.aplicacoes_questionario, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    questionario_id: q.id,
    paciente_id: pedido.pacienteId,
    aplicado_em: pedido.dados.aplicadoEm,
    versao_questionario: q.versao,
    estrutura: JSON.stringify(foto),
    respostas: JSON.stringify(respostas),
    pontuacao: resultado.pontuacao,
    faixa: resultado.faixa?.rotulo ?? null,
    observacoes,
  });
  return id;
}

export function excluirAplicacao(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE aplicacoes_questionario SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}
