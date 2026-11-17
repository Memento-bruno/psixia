// Envelope cifrado (ADR 0026): pedidos ao paciente e as respostas que voltam de casa.
//
// Tudo aqui roda no worker do banco: a chave privada de cada pedido nasce, fica e morre no banco
// cifrado; a tela só recebe o fragmento do link (que leva a chave PÚBLICA) e o resultado já aberto.
//
// Regras:
// - a resposta é conferida contra o pedido guardado (nunca contra o que veio no envelope);
// - uso único: a primeira resposta válida apaga a chave privada; outra cópia é ignorada. O diário
//   é a exceção: aceita vários envios até vencer, cada envio uma vez só;
// - validade: a página do paciente não abre um pedido vencido, e o app só aceita resposta feita
//   até o vencimento e entregue até PRAZO_ENTREGA_DIAS depois dele. Passado isso, a chave sai.
import {
  type CampoEnvelope,
  type ConteudoPedido,
  type DadosResposta,
  type DiaDiario,
  ErroEnvelope,
  hojeLocal,
  type ItemQuestionarioEnvelope,
  LIMITES_ENVELOPE,
  lerModeloTarefa,
  limparResposta,
  type ModeloTarefa,
  opcoesDoItem,
  type PedidoLink,
  primeiroNome,
  sha256Hex,
  TAREFAS_PADRAO,
  TITULO_MEU_CADASTRO,
  type TipoPedido,
  textoAssinado,
  VALIDADE_PADRAO,
  type ValorEnvelope,
} from '@psixia/core';
import {
  abrirResposta,
  acharEnvelopes,
  codificarFragmento,
  type EnvelopeAchado,
  novasChavesPedido,
  PacoteInvalido,
} from '@psixia/crypto/envelope';
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';
import type { DadosDocumento } from '../documentos/textos';
import { type CampoFormulario, idModelo, lerEstrutura, salvarFormulario } from './formularios';
import { type DadosPaciente, ErroValidacao, editarPaciente, obterPaciente } from './pacientes';
import { obterProfissional, registrarDocumento } from './profissional';
import { obterQuestionario, salvarAplicacao } from './questionarios';

/** Depois de vencer, quantos dias a psicóloga ainda tem para colar uma resposta feita no prazo. */
export const PRAZO_ENTREGA_DIAS = 30;
/** Folga para o relógio do celular do paciente adiantado. */
const FOLGA_RELOGIO_MS = 10 * 60 * 1000;
const DIA_MS = 86_400_000;
const CHAVE_TAREFAS = 'envelope.tarefas';

// ─── Campos do cadastro que o paciente pode preencher ────────────────────────────────────────

type CampoCadastro = 'nascimento' | 'cpf' | 'email' | 'celular' | 'profissao' | 'contato_nome';
export const CAMPOS_CADASTRO: readonly (CampoEnvelope & {
  coluna: CampoCadastro | 'contato_telefone';
})[] = [
  { id: 'cad.nascimento', coluna: 'nascimento', rotulo: 'Data de nascimento', tipo: 'data' },
  { id: 'cad.cpf', coluna: 'cpf', rotulo: 'CPF', tipo: 'texto_curto' },
  { id: 'cad.email', coluna: 'email', rotulo: 'E-mail', tipo: 'texto_curto' },
  { id: 'cad.celular', coluna: 'celular', rotulo: 'Celular com DDD', tipo: 'texto_curto' },
  { id: 'cad.profissao', coluna: 'profissao', rotulo: 'Profissão', tipo: 'texto_curto' },
  {
    id: 'cad.contato_nome',
    coluna: 'contato_nome',
    rotulo: 'Contato de emergência: nome',
    tipo: 'texto_curto',
  },
  {
    id: 'cad.contato_telefone',
    coluna: 'contato_telefone',
    rotulo: 'Contato de emergência: telefone',
    tipo: 'texto_curto',
  },
];

const campoParaEnvelope = (c: CampoFormulario): CampoEnvelope => ({
  id: c.id,
  rotulo: c.rotulo,
  tipo: c.tipo,
  ...(c.ajuda ? { ajuda: c.ajuda } : {}),
  ...(c.opcoes.escolhas ? { escolhas: c.opcoes.escolhas } : {}),
  ...(c.opcoes.min !== undefined ? { min: c.opcoes.min } : {}),
  ...(c.opcoes.max !== undefined ? { max: c.opcoes.max } : {}),
  ...(c.opcoes.rotuloMin ? { rotuloMin: c.opcoes.rotuloMin } : {}),
  ...(c.opcoes.rotuloMax ? { rotuloMax: c.opcoes.rotuloMax } : {}),
  ...(c.mostrarSe ? { mostrarSe: c.mostrarSe } : {}),
});

// ─── Tipos que a tela vê ──────────────────────────────────────────────────────────────────────

export type SituacaoPedido = 'aguardando' | 'recebido' | 'vencido' | 'cancelado';

export type Decisao = 'aceito' | 'ignorado';

/** Termo: o que entra no documento assinado (a "foto" de documentos_emitidos). */
export type AssinaturaPaciente = {
  nome: string;
  cpf: string;
  assinadoEm: string;
  recebidoEm: string;
  hash: string;
  rubrica: number[][];
};

export type PedidoPaciente = {
  id: string;
  tipo: TipoPedido;
  titulo: string;
  criadoEm: string;
  expiraEm: string;
  recebidoEm: string | null;
  situacao: SituacaoPedido;
  conteudo: ConteudoPedido;
  resposta: DadosResposta | null;
  /** Cadastro e anamnese: o que já foi aceito ou ignorado, campo a campo. */
  decisoes: Record<string, Decisao>;
  /** Termo: a assinatura que entrou no documento. */
  assinatura: AssinaturaPaciente | null;
  /** Diário: quantos envios chegaram. */
  envios: number;
  /** Liberado na área do paciente (ADR 0029), não por link. */
  naArea: boolean;
};

export type NovoPedido = {
  pacienteId: string;
  tipo: TipoPedido;
  /** Dias de validade (padrão por tipo). */
  dias?: number;
  /** Questionário: o id. */
  questionarioId?: string;
  /** Termo: o documento já montado pela tela (como sai no PDF) e o modelo. */
  termo?: { dados: DadosDocumento; modelo: { id: string; versao: number } };
  /** Tarefa: o texto (da biblioteca, já editado se a psicóloga quis). */
  tarefa?: ModeloTarefa;
  /** Área do paciente (ADR 0029): liberado na área, não mandado por link. */
  naArea?: boolean;
  /** Área do paciente: o "Meu cadastro" (só os dados do cadastro, sem a anamnese). */
  meuCadastro?: boolean;
};

export type ResultadoRecebimento = {
  pedidoId: string;
  pacienteId: string | null;
  paciente: string | null;
  tipo: TipoPedido | null;
  titulo: string | null;
  resultado: 'recebido' | 'repetido' | 'vencido' | 'cancelado' | 'desconhecido' | 'invalido';
  mensagem: string;
};

// ─── Ler e gravar ─────────────────────────────────────────────────────────────────────────────

type Linha = {
  id: string;
  paciente_id: string;
  tipo: TipoPedido;
  titulo: string;
  conteudo: string;
  referencia: string | null;
  chave_publica: string;
  chave_privada: string | null;
  criado_em: string;
  expira_em: string;
  recebido_em: string | null;
  cancelado_em: string | null;
  resposta: string | null;
  envios: string | null;
  decisoes: string | null;
  na_area: number | null;
};

const COLUNAS = `id, paciente_id, tipo, titulo, conteudo, referencia, chave_publica, chave_privada,
  criado_em, expira_em, recebido_em, cancelado_em, resposta, envios, decisoes, na_area`;

function lerJson<T>(t: string | null, padrao: T): T {
  if (!t) return padrao;
  try {
    return JSON.parse(t) as T;
  } catch {
    return padrao;
  }
}

function linha(banco: Banco, id: string): Linha | undefined {
  return banco.all<Linha>(
    `SELECT ${COLUNAS} FROM pedidos_paciente WHERE id = ? AND excluido_em IS NULL`,
    [id],
  )[0];
}

function situacao(l: Linha, agora: Date): SituacaoPedido {
  if (l.cancelado_em) return 'cancelado';
  if (l.recebido_em && l.tipo !== 'diario') return 'recebido';
  if (agora.getTime() > Date.parse(l.expira_em)) return l.recebido_em ? 'recebido' : 'vencido';
  return 'aguardando';
}

type Referencia = {
  /** Área do paciente: o "Meu cadastro" permanente. */
  meuCadastro?: boolean;
  modeloId?: string;
  questionarioId?: string;
  termo?: { dados: DadosDocumento; modelo: { id: string; versao: number }; hash: string };
  assinatura?: AssinaturaPaciente;
};

function paraPedido(l: Linha, agora: Date): PedidoPaciente {
  const ref = lerJson<Referencia>(l.referencia, {});
  return {
    id: l.id,
    tipo: l.tipo,
    titulo: l.titulo,
    criadoEm: l.criado_em,
    expiraEm: l.expira_em,
    recebidoEm: l.recebido_em,
    situacao: situacao(l, agora),
    conteudo: lerJson<ConteudoPedido>(l.conteudo, { tipo: 'diario', instrucao: '' }),
    resposta: lerJson<DadosResposta | null>(l.resposta, null),
    decisoes: lerJson<Record<string, Decisao>>(l.decisoes, {}),
    assinatura: ref.assinatura ?? null,
    envios: lerJson<string[]>(l.envios, []).length,
    naArea: !!l.na_area,
  };
}

/** Apaga a chave privada dos pedidos vencidos há mais de PRAZO_ENTREGA_DIAS. */
export function esquecerChavesVencidas(banco: Banco, agora = new Date()): number {
  const limite = new Date(agora.getTime() - PRAZO_ENTREGA_DIAS * DIA_MS).toISOString();
  const n = Number(
    valor(
      banco,
      'SELECT count(*) FROM pedidos_paciente WHERE chave_privada IS NOT NULL AND expira_em < ?',
      [limite],
    ) ?? 0,
  );
  if (n > 0)
    banco.run(
      `UPDATE pedidos_paciente SET chave_privada = NULL, atualizado_em = ?
        WHERE chave_privada IS NOT NULL AND expira_em < ?`,
      [agora.toISOString(), limite],
    );
  return n;
}

export function listarPedidos(
  banco: Banco,
  pacienteId: string,
  agora = new Date(),
): PedidoPaciente[] {
  esquecerChavesVencidas(banco, agora);
  return banco
    .all<Linha>(
      `SELECT ${COLUNAS} FROM pedidos_paciente
        WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY criado_em DESC`,
      [pacienteId],
    )
    .map((l) => paraPedido(l, agora));
}

/** O conteúdo do link e o que fica guardado para conferir a resposta. */
async function montarConteudo(
  banco: Banco,
  p: NovoPedido,
  agora: Date,
): Promise<{ titulo: string; conteudo: ConteudoPedido; referencia: Referencia }> {
  switch (p.tipo) {
    case 'cadastro': {
      const seusDados = {
        titulo: 'Seus dados',
        campos: CAMPOS_CADASTRO.map(({ coluna: _c, ...c }) => c),
      };
      if (p.meuCadastro)
        return {
          titulo: TITULO_MEU_CADASTRO,
          conteudo: { tipo: 'cadastro', secoes: [seusDados] },
          referencia: { meuCadastro: true },
        };
      const modeloId = idModelo(banco, 'anamnese', agora.toISOString());
      const { secoes } = lerEstrutura(banco, modeloId);
      return {
        titulo: 'Cadastro e anamnese',
        conteudo: {
          tipo: 'cadastro',
          secoes: [
            seusDados,
            ...secoes
              .map((s) => ({ titulo: s.titulo, campos: s.campos.map(campoParaEnvelope) }))
              .filter((s) => s.campos.length > 0),
          ],
        },
        referencia: { modeloId },
      };
    }
    case 'questionario': {
      const q = p.questionarioId ? obterQuestionario(banco, p.questionarioId) : null;
      if (!q || q.arquivado) throw new ErroValidacao({ questionario: 'Escolha um questionário.' });
      const e = q.estrutura;
      // Só os textos: pontos, inversões e faixas ficam no app.
      const itens: ItemQuestionarioEnvelope[] = e.itens.map((i) => ({
        id: i.id,
        texto: i.texto,
        ...(i.opcoes?.length ? { opcoes: opcoesDoItem(e, i).map((o) => o.rotulo) } : {}),
      }));
      return {
        titulo: q.nome,
        conteudo: {
          tipo: 'questionario',
          instrucao: e.instrucao,
          opcoes: e.opcoes.map((o) => o.rotulo),
          itens,
        },
        referencia: { questionarioId: q.id },
      };
    }
    case 'termo': {
      const t = p.termo;
      if (!t?.dados.texto.trim()) throw new ErroValidacao({ termo: 'Escolha um modelo de termo.' });
      const hash = await sha256Hex(textoAssinado(t.dados.titulo, t.dados.texto));
      return {
        titulo: t.dados.titulo,
        conteudo: { tipo: 'termo', titulo: t.dados.titulo.trim(), texto: t.dados.texto.trim() },
        referencia: { termo: { dados: t.dados, modelo: t.modelo, hash } },
      };
    }
    case 'tarefa': {
      const t = p.tarefa ? lerModeloTarefa(p.tarefa) : null;
      if (!t || t.campos.length === 0)
        throw new ErroValidacao({ tarefa: 'Escolha uma tarefa com pelo menos uma pergunta.' });
      return {
        titulo: t.titulo,
        conteudo: { tipo: 'tarefa', instrucao: t.instrucao, campos: t.campos },
        referencia: {},
      };
    }
    case 'diario':
      return {
        titulo: 'Diário de humor',
        conteudo: {
          tipo: 'diario',
          instrucao:
            'Uma vez por dia, marque como foi seu humor e quantas horas dormiu. Os registros ficam guardados só neste celular até você enviar.',
        },
        referencia: {},
      };
  }
}

/**
 * Cria o pedido (com um par de chaves só dele) e devolve o fragmento do link. A tela monta o
 * endereço: `<app>/responder/#<fragmento>`.
 */
export async function criarPedido(
  banco: Banco,
  p: NovoPedido,
  agora = new Date(),
): Promise<{
  id: string;
  fragmento: string;
  expiraEm: string;
  para: string;
  de: string;
  link: PedidoLink;
}> {
  const paciente = obterPaciente(banco, p.pacienteId);
  if (!paciente) throw new Error('Paciente não encontrado.');
  const dias = Math.min(
    LIMITES_ENVELOPE.validadeMaxDias,
    Math.max(1, Math.round(p.dias ?? VALIDADE_PADRAO[p.tipo])),
  );
  const { titulo, conteudo, referencia } = await montarConteudo(banco, p, agora);
  const chaves = await novasChavesPedido();
  const id = uuidv7();
  const iso = agora.toISOString();
  // Vale até o fim do último dia.
  const fim = new Date(agora.getTime() + dias * DIA_MS);
  fim.setHours(23, 59, 59, 999);
  const expiraEm = fim.toISOString();
  inserir(banco, schema.pedidos_paciente, {
    id,
    criado_em: iso,
    atualizado_em: iso,
    paciente_id: p.pacienteId,
    tipo: p.tipo,
    titulo,
    conteudo: JSON.stringify(conteudo),
    referencia: JSON.stringify(referencia),
    chave_publica: chaves.publica,
    chave_privada: chaves.privada,
    expira_em: expiraEm,
    ...(p.naArea ? { na_area: true } : {}),
  });
  const de = obterProfissional(banco)?.nome?.trim() ?? '';
  const para = primeiroNome(paciente.nome);
  const link: PedidoLink = {
    v: 1,
    id,
    k: chaves.publica,
    exp: expiraEm,
    titulo,
    para,
    de,
    conteudo,
  };
  return { id, fragmento: await codificarFragmento(link), expiraEm, para, de, link };
}

/** O link de novo (reenviar): só enquanto o pedido espera resposta. */
export async function linkDoPedido(
  banco: Banco,
  id: string,
  agora = new Date(),
): Promise<{ fragmento: string; para: string; de: string; expiraEm: string }> {
  const l = linha(banco, id);
  if (!l || situacao(l, agora) !== 'aguardando' || !l.chave_privada)
    throw new ErroValidacao({ pedido: 'Este pedido não espera mais resposta.' });
  const paciente = obterPaciente(banco, l.paciente_id);
  const de = obterProfissional(banco)?.nome?.trim() ?? '';
  const para = primeiroNome(paciente?.nome ?? '');
  const link: PedidoLink = {
    v: 1,
    id: l.id,
    k: l.chave_publica,
    exp: l.expira_em,
    titulo: l.titulo,
    para,
    de,
    conteudo: lerJson<ConteudoPedido>(l.conteudo, { tipo: 'diario', instrucao: '' }),
  };
  return { fragmento: await codificarFragmento(link), para, de, expiraEm: l.expira_em };
}

export function cancelarPedido(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE pedidos_paciente SET cancelado_em = ?, chave_privada = NULL, atualizado_em = ?
      WHERE id = ? AND cancelado_em IS NULL`,
    [iso, iso, id],
  );
}

/** Tira o pedido da lista (o que ele gravou na ficha, como a aplicação, continua). */
export function apagarPedido(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run(
    `UPDATE pedidos_paciente SET excluido_em = ?, chave_privada = NULL, atualizado_em = ?
      WHERE id = ?`,
    [iso, iso, id],
  );
}

// ─── Receber ──────────────────────────────────────────────────────────────────────────────────

const resultado = (
  pedidoId: string,
  l: Linha | undefined,
  nome: string | null,
  r: ResultadoRecebimento['resultado'],
  mensagem: string,
): ResultadoRecebimento => ({
  pedidoId,
  pacienteId: l?.paciente_id ?? null,
  paciente: nome,
  tipo: l?.tipo ?? null,
  titulo: l?.titulo ?? null,
  resultado: r,
  mensagem,
});

const MENSAGEM_TIPO: Record<TipoPedido, string> = {
  cadastro: 'Cadastro e anamnese recebidos: revise e aceite campo a campo.',
  questionario: 'Questionário recebido, pontuado e guardado na ficha.',
  termo: 'Termo assinado e guardado nos documentos do paciente.',
  tarefa: 'Tarefa recebida: aparece no cartão da próxima sessão.',
  diario: 'Diário recebido: aparece no gráfico da ficha.',
};

async function receberUm(
  banco: Banco,
  env: EnvelopeAchado,
  agora: Date,
): Promise<ResultadoRecebimento> {
  const l = linha(banco, env.pedidoId);
  if (!l)
    return resultado(
      env.pedidoId,
      undefined,
      null,
      'desconhecido',
      'Esta resposta é de um pedido que não está neste consultório (ou foi apagado).',
    );
  const nome = obterPaciente(banco, l.paciente_id)?.nome ?? null;
  if (l.cancelado_em)
    return resultado(env.pedidoId, l, nome, 'cancelado', 'O pedido foi cancelado.');
  if (l.recebido_em && l.tipo !== 'diario')
    return resultado(env.pedidoId, l, nome, 'repetido', 'Esta resposta já tinha sido recebida.');
  if (!l.chave_privada)
    return resultado(env.pedidoId, l, nome, 'vencido', 'O pedido venceu. Mande um novo.');
  let aberto: Awaited<ReturnType<typeof abrirResposta>>;
  try {
    aberto = await abrirResposta({ publica: l.chave_publica, privada: l.chave_privada }, env);
  } catch (e) {
    if (!(e instanceof PacoteInvalido)) throw e;
    return resultado(
      env.pedidoId,
      l,
      nome,
      'invalido',
      'A resposta chegou alterada ou cortada. Peça para o paciente mandar de novo.',
    );
  }
  const envios = lerJson<string[]>(l.envios, []);
  if (envios.includes(aberto.envio))
    return resultado(env.pedidoId, l, nome, 'repetido', 'Esta resposta já tinha sido recebida.');
  const expira = Date.parse(l.expira_em);
  const respondido = Date.parse(aberto.respondidoEm);
  if (
    Number.isNaN(respondido) ||
    respondido > expira + FOLGA_RELOGIO_MS ||
    agora.getTime() > expira + PRAZO_ENTREGA_DIAS * DIA_MS
  )
    return resultado(env.pedidoId, l, nome, 'vencido', 'A resposta foi feita depois do prazo.');

  const conteudo = lerJson<ConteudoPedido | null>(l.conteudo, null);
  let dados: DadosResposta;
  try {
    if (!conteudo) throw new ErroEnvelope('Pedido estragado.');
    dados = limparResposta(conteudo, aberto.dados);
  } catch (e) {
    if (!(e instanceof ErroEnvelope)) throw e;
    return resultado(env.pedidoId, l, nome, 'invalido', e.message);
  }
  const ref = lerJson<Referencia>(l.referencia, {});
  if (dados.tipo === 'termo' && dados.hash !== ref.termo?.hash)
    return resultado(
      env.pedidoId,
      l,
      nome,
      'invalido',
      'O texto assinado não é o mesmo que foi mandado. A assinatura não foi aceita.',
    );

  const iso = agora.toISOString();
  emTransacao(banco, () => {
    let registro: string | null = null;
    let referencia = l.referencia;
    if (dados.tipo === 'questionario' && ref.questionarioId) {
      registro = salvarAplicacao(
        banco,
        {
          id: null,
          questionarioId: ref.questionarioId,
          pacienteId: l.paciente_id,
          dados: {
            aplicadoEm: hojeLocal(new Date(Math.min(respondido, agora.getTime()))),
            respostas: dados.respostas,
            observacoes: 'Respondido pelo paciente em casa (link do Psixia).',
          },
        },
        agora,
      );
    }
    if (dados.tipo === 'termo' && ref.termo) {
      const assinatura: AssinaturaPaciente = {
        nome: dados.nome,
        cpf: dados.cpf,
        assinadoEm: dados.assinadoEm,
        recebidoEm: iso,
        hash: dados.hash,
        rubrica: dados.rubrica,
      };
      const numero = registrarDocumento(
        banco,
        l.paciente_id,
        {
          ...ref.termo.dados,
          texto: textoComAssinatura(ref.termo.dados.texto, assinatura),
          assinaturaPaciente: assinatura,
        } as DadosDocumento,
        agora,
        // O modelo pode ter sido apagado de outro aparelho: o documento fica sem o vínculo.
        valor(banco, 'SELECT 1 FROM modelos_documento WHERE id = ?', [ref.termo.modelo.id])
          ? ref.termo.modelo
          : undefined,
      );
      registro =
        valor<string>(
          banco,
          'SELECT id FROM documentos_emitidos WHERE numero = ? AND tipo = ? AND paciente_id = ?',
          [numero, ref.termo.dados.tipo, l.paciente_id],
        ) ?? null;
      referencia = JSON.stringify({ ...ref, assinatura });
    }
    if (dados.tipo === 'diario') gravarDiario(banco, l.paciente_id, l.id, dados.dias, agora);
    const diario = l.tipo === 'diario';
    banco.run(
      `UPDATE pedidos_paciente SET recebido_em = ?, resposta = ?, envios = ?, referencia = ?,
         registro_id = coalesce(?, registro_id), chave_privada = ?, atualizado_em = ?
        WHERE id = ?`,
      [
        iso,
        diario ? null : JSON.stringify(dados),
        JSON.stringify([...envios, aberto.envio]),
        referencia,
        registro,
        // Uso único: a chave sai junto com a primeira resposta. O diário a guarda até vencer.
        diario ? l.chave_privada : null,
        iso,
        l.id,
      ],
    );
  });
  return resultado(env.pedidoId, l, nome, 'recebido', MENSAGEM_TIPO[l.tipo]);
}

/** O texto do termo com a assinatura eletrônica simples no fim (Lei 14.063/2020). */
export function textoComAssinatura(texto: string, a: AssinaturaPaciente): string {
  const quando = new Date(a.assinadoEm);
  const data = quando.toLocaleDateString('pt-BR');
  const hora = quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const cpf =
    a.cpf.length === 11
      ? `, CPF ${a.cpf.slice(0, 3)}.${a.cpf.slice(3, 6)}.${a.cpf.slice(6, 9)}-${a.cpf.slice(9)}`
      : '';
  return `${texto.trim()}\n\nAssinado eletronicamente por ${a.nome}${cpf}, em ${data} às ${hora}, pelo link enviado pelo Psixia (assinatura eletrônica simples, Lei 14.063/2020). Código do texto lido (SHA-256): ${a.hash}`;
}

/** Acha e recebe todas as respostas num texto colado ou no conteúdo de um arquivo. */
export async function receberRespostas(
  banco: Banco,
  texto: string,
  agora = new Date(),
): Promise<ResultadoRecebimento[]> {
  const achados = acharEnvelopes(texto.slice(0, 4 * 1024 * 1024));
  const saida: ResultadoRecebimento[] = [];
  for (const env of achados) saida.push(await receberUm(banco, env, agora));
  return saida;
}

// ─── Cadastro e anamnese: aceitar campo a campo ───────────────────────────────────────────────

const paraValorCampo = (v: ValorEnvelope) => ({
  texto: v.texto ?? null,
  sim: v.sim ?? null,
  numero: v.numero ?? null,
  data: v.data ?? null,
  lista: v.lista ?? null,
  medicamentos: v.medicamentos ?? null,
});

function dadosDoPaciente(f: NonNullable<ReturnType<typeof obterPaciente>>): DadosPaciente {
  return {
    nome: f.nome,
    nascimento: f.nascimento,
    sexo: f.sexo,
    escolaridade: f.escolaridade,
    formacao: f.formacao,
    profissao: f.profissao,
    nacionalidade: f.nacionalidade,
    naturalidade: f.naturalidade,
    cpf: f.cpf,
    email: f.email,
    celular: f.celular,
    valor_sessao_centavos: f.valor_sessao_centavos,
    status: f.status,
    contato_nome: f.contato_nome,
    contato_telefone: f.contato_telefone,
  };
}

/**
 * Aceita ou ignora respostas do cadastro e anamnese. Aceitar grava no cadastro ou na anamnese do
 * paciente; o que a psicóloga não aceitar não entra em lugar nenhum.
 */
export function decidirCampos(
  banco: Banco,
  pedidoId: string,
  decisoes: Record<string, Decisao>,
  agora = new Date(),
): void {
  const l = linha(banco, pedidoId);
  if (l?.tipo !== 'cadastro' || !l.resposta) throw new Error('Resposta não encontrada.');
  const resposta = lerJson<DadosResposta | null>(l.resposta, null);
  if (resposta?.tipo !== 'cadastro') throw new Error('Resposta não encontrada.');
  const ref = lerJson<Referencia>(l.referencia, {});
  const ja = lerJson<Record<string, Decisao>>(l.decisoes, {});
  const aceitos = Object.entries(decisoes).filter(
    ([id, d]) => d === 'aceito' && resposta.valores[id],
  );
  emTransacao(banco, () => {
    const cadastro = aceitos.filter(([id]) => id.startsWith('cad.'));
    if (cadastro.length) {
      const f = obterPaciente(banco, l.paciente_id);
      if (!f) throw new Error('Paciente não encontrado.');
      const d = dadosDoPaciente(f);
      for (const [id] of cadastro) {
        const c = CAMPOS_CADASTRO.find((x) => x.id === id);
        const v = resposta.valores[id];
        if (!c || !v) continue;
        d[c.coluna] = c.tipo === 'data' ? (v.data ?? null) : (v.texto ?? null);
      }
      editarPaciente(banco, l.paciente_id, d, agora);
    }
    const anamnese = aceitos.filter(([id]) => !id.startsWith('cad.'));
    if (anamnese.length && ref.modeloId) {
      const valores = Object.fromEntries(
        anamnese.map(([id]) => [id, paraValorCampo(resposta.valores[id] as ValorEnvelope)]),
      );
      salvarFormulario(banco, l.paciente_id, ref.modeloId, valores, agora);
    }
    banco.run('UPDATE pedidos_paciente SET decisoes = ?, atualizado_em = ? WHERE id = ?', [
      JSON.stringify({ ...ja, ...decisoes }),
      agora.toISOString(),
      pedidoId,
    ]);
  });
}

// ─── Diário de humor ──────────────────────────────────────────────────────────────────────────

function gravarDiario(
  banco: Banco,
  pacienteId: string,
  pedidoId: string,
  dias: readonly DiaDiario[],
  agora: Date,
) {
  const iso = agora.toISOString();
  for (const d of dias)
    banco.run(
      `INSERT INTO diario_humor
         (id, criado_em, atualizado_em, paciente_id, data, humor, sono, nota, pedido_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(paciente_id, data) DO UPDATE SET humor = excluded.humor,
         sono = excluded.sono, nota = excluded.nota, pedido_id = excluded.pedido_id,
         atualizado_em = excluded.atualizado_em, excluido_em = NULL`,
      [uuidv7(), iso, iso, pacienteId, d.data, d.humor, d.sono, d.nota, pedidoId],
    );
}

export function diarioDoPaciente(banco: Banco, pacienteId: string): DiaDiario[] {
  return banco
    .all<{ data: string; humor: number; sono: number | null; nota: string | null }>(
      `SELECT data, humor, sono, nota FROM diario_humor
        WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY data`,
      [pacienteId],
    )
    .map((d) => ({
      data: d.data,
      humor: Number(d.humor),
      sono: d.sono === null ? null : Number(d.sono),
      nota: d.nota,
    }));
}

// ─── Biblioteca de tarefas ────────────────────────────────────────────────────────────────────

export function tarefasDaBiblioteca(banco: Banco): ModeloTarefa[] {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_TAREFAS],
  );
  if (!v) return TAREFAS_PADRAO.map((t) => structuredClone(t));
  return lerJson<unknown[]>(v, [])
    .map(lerModeloTarefa)
    .filter((t): t is ModeloTarefa => t !== null);
}

export function salvarTarefas(banco: Banco, tarefas: readonly ModeloTarefa[], agora = new Date()) {
  const limpas = tarefas.map(lerModeloTarefa).filter((t): t is ModeloTarefa => t !== null);
  const erros: Record<string, string> = {};
  limpas.forEach((t, i) => {
    if (t.campos.length === 0) erros[`tarefa${i}`] = `"${t.titulo}" precisa de uma pergunta.`;
  });
  if (limpas.length !== tarefas.length) erros.tarefas = 'Toda tarefa precisa de um título.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_TAREFAS, JSON.stringify(limpas)],
  );
}
