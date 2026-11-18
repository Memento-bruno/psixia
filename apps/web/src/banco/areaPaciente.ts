// Área do paciente (ADR 0029), lado da psicóloga. Roda no worker do banco, como o envelope (0026).
//
// - Convite de uso único: um par X25519 só dele; a pública vai no link (fragmento), a privada fica
//   aqui. O paciente entra na área e devolve, selada para o convite, a chave pública DELE.
// - Ligado, o app libera itens: cria o pedido (o mesmo do 0026, marcado `na_area`) e sela uma
//   "carta" para a chave do paciente na `caixa_saida`. A chamada "publicar e buscar" da agenda
//   (ADR 0028) leva a fila para a caixa de passagem e marca a entrega.
// - "Meu cadastro" é um pedido de cadastro só com os dados do cadastro, já preenchido com a ficha.
//   A cada resposta dele, sai outro com os valores novos (a ficha só muda quando ela aceitar).
// - As respostas voltam como hoje (PSIXIA-R1 para a chave do pedido): `receberNaArea` passa tudo
//   pelo recebimento do 0026 e trata, a mais, a resposta ao convite.
import {
  type CartaParaPaciente,
  CODIGO_CONTA,
  type ConviteLink,
  ErroEnvelope,
  limparVinculo,
  primeiroNome,
  TITULO_MEU_CADASTRO,
  VALIDADE_CONVITE_DIAS,
  type ValorEnvelope,
} from '@psixia/core';
import {
  abrirChaveDaAgenda,
  abrirResposta,
  acharEnvelopes,
  codificarFragmento,
  type EnvelopeAchado,
  novasChavesPedido,
  PacoteInvalido,
  PREFIXO_CHAVE,
  selarParaPaciente,
} from '@psixia/crypto/envelope';
import { type Banco, emTransacao, inserir, schema, uuidv7 } from '@psixia/db';
import { chavesDaCaixa } from './agendaPublica';
import {
  CAMPOS_CADASTRO,
  cancelarPedido,
  criarPedido,
  type NovoPedido,
  type ResultadoRecebimento,
  receberRespostas,
} from './envelope';
import { ErroValidacao, obterPaciente } from './pacientes';
import { obterProfissional } from './profissional';

const DIA_MS = 86_400_000;
/** Folga para o relógio do celular do paciente adiantado (a mesma do 0026). */
const FOLGA_RELOGIO_MS = 10 * 60 * 1000;
/** Dias do "Meu cadastro" e do diário liberados na área (o máximo do 0026); renovam sozinhos. */
const VALIDADE_NA_AREA_DIAS = 120;

type LinhaArea = {
  id: string;
  paciente_id: string;
  chave_publica: string | null;
  codigo: string | null;
  ligado_em: string | null;
  desligado_em: string | null;
  convite_id: string | null;
  convite_chave_publica: string | null;
  convite_chave_privada: string | null;
  convite_expira_em: string | null;
};

const COLUNAS = `id, paciente_id, chave_publica, codigo, ligado_em, desligado_em, convite_id,
  convite_chave_publica, convite_chave_privada, convite_expira_em`;

function linhaDoPaciente(banco: Banco, pacienteId: string): LinhaArea | undefined {
  return banco.all<LinhaArea>(
    `SELECT ${COLUNAS} FROM area_paciente WHERE paciente_id = ? AND excluido_em IS NULL`,
    [pacienteId],
  )[0];
}

function linhaDoConvite(banco: Banco, conviteId: string): LinhaArea | undefined {
  return banco.all<LinhaArea>(
    `SELECT ${COLUNAS} FROM area_paciente WHERE convite_id = ? AND excluido_em IS NULL`,
    [conviteId],
  )[0];
}

const estaLigado = (l: LinhaArea | undefined): l is LinhaArea & { chave_publica: string } =>
  !!l?.chave_publica && !!l.ligado_em && !l.desligado_em;

// ─── O que a tela vê ──────────────────────────────────────────────────────────────────────────

export type SituacaoArea = {
  ligado: boolean;
  ligadoEm: string | null;
  desligadoEm: string | null;
  /** Convite esperando o paciente (vence sozinho). */
  convite: { id: string; expiraEm: string } | null;
  /** Já tem o endereço da caixa (código da agenda). Sem ele, os envelopes esperam aqui. */
  temEndereco: boolean;
  /** Envelopes selados esperando ir para a caixa. */
  aEnviar: number;
};

export function situacaoArea(banco: Banco, pacienteId: string, agora = new Date()): SituacaoArea {
  const l = linhaDoPaciente(banco, pacienteId);
  const conviteValido =
    l?.convite_id &&
    l.convite_chave_privada &&
    l.convite_expira_em &&
    agora.getTime() <= Date.parse(l.convite_expira_em);
  const aEnviar =
    banco.all<{ n: number }>(
      `SELECT count(*) AS n FROM caixa_saida
        WHERE paciente_id = ? AND entregue_em IS NULL AND excluido_em IS NULL`,
      [pacienteId],
    )[0]?.n ?? 0;
  return {
    ligado: estaLigado(l),
    ligadoEm: l?.ligado_em ?? null,
    desligadoEm: l?.desligado_em ?? null,
    convite:
      conviteValido && l.convite_id && l.convite_expira_em
        ? { id: l.convite_id, expiraEm: l.convite_expira_em }
        : null,
    temEndereco: !!l?.codigo,
    aEnviar,
  };
}

// ─── Convite ──────────────────────────────────────────────────────────────────────────────────

/**
 * Convite de uso único (troca o anterior, que deixa de abrir). Devolve o fragmento do link
 * (`/paciente/#<fragmento>`, na origem da agenda) e o que a mensagem pronta precisa.
 */
export async function convidarArea(
  banco: Banco,
  pacienteId: string,
  agenda?: string,
  agora = new Date(),
): Promise<{ id: string; fragmento: string; para: string; de: string; expiraEm: string }> {
  const paciente = obterPaciente(banco, pacienteId);
  if (!paciente) throw new Error('Paciente não encontrado.');
  const chaves = await novasChavesPedido();
  const id = uuidv7();
  const iso = agora.toISOString();
  const fim = new Date(agora.getTime() + VALIDADE_CONVITE_DIAS * DIA_MS);
  fim.setHours(23, 59, 59, 999);
  const expiraEm = fim.toISOString();
  const convite = {
    convite_id: id,
    convite_chave_publica: chaves.publica,
    convite_chave_privada: chaves.privada,
    convite_expira_em: expiraEm,
    atualizado_em: iso,
  };
  const l = linhaDoPaciente(banco, pacienteId);
  if (l) {
    banco.run(
      `UPDATE area_paciente SET convite_id = ?, convite_chave_publica = ?,
         convite_chave_privada = ?, convite_expira_em = ?, atualizado_em = ? WHERE id = ?`,
      [id, chaves.publica, chaves.privada, expiraEm, iso, l.id],
    );
  } else {
    inserir(banco, schema.area_paciente, {
      id: uuidv7(),
      criado_em: iso,
      paciente_id: pacienteId,
      ...convite,
    });
  }
  const de = obterProfissional(banco)?.nome?.trim() ?? '';
  const para = primeiroNome(paciente.nome);
  const link: ConviteLink = {
    v: 1,
    tipo: 'convite',
    id,
    k: chaves.publica,
    exp: expiraEm,
    para,
    de,
    ...(agenda ? { agenda } : {}),
  };
  return { id, fragmento: await codificarFragmento(link), para, de, expiraEm };
}

/** Título do resultado da resposta ao convite (a tela conta como "entrou na área"). */
export const TITULO_CONVITE = 'Convite para a área do paciente';

const resultadoConvite = (
  conviteId: string,
  l: LinhaArea | undefined,
  nome: string | null,
  r: ResultadoRecebimento['resultado'],
  mensagem: string,
): ResultadoRecebimento => ({
  pedidoId: conviteId,
  pacienteId: l?.paciente_id ?? null,
  paciente: nome,
  tipo: null,
  titulo: TITULO_CONVITE,
  resultado: r,
  mensagem,
});

/** A resposta ao convite: grava a chave do paciente e libera o "Meu cadastro". */
async function receberVinculo(
  banco: Banco,
  env: EnvelopeAchado,
  agora: Date,
  codigoDaCaixa?: string,
): Promise<ResultadoRecebimento | null> {
  const l = linhaDoConvite(banco, env.pedidoId);
  if (!l) return null;
  const nome = obterPaciente(banco, l.paciente_id)?.nome ?? null;
  if (!l.convite_chave_privada || !l.convite_chave_publica || !l.convite_expira_em)
    return resultadoConvite(
      env.pedidoId,
      l,
      nome,
      estaLigado(l) ? 'repetido' : 'vencido',
      estaLigado(l) ? 'Este convite já foi aceito.' : 'O convite venceu. Mande um novo.',
    );
  let aberto: Awaited<ReturnType<typeof abrirResposta>>;
  try {
    aberto = await abrirResposta(
      { publica: l.convite_chave_publica, privada: l.convite_chave_privada },
      env,
    );
  } catch (e) {
    if (!(e instanceof PacoteInvalido)) throw e;
    return resultadoConvite(env.pedidoId, l, nome, 'invalido', 'O convite voltou alterado.');
  }
  const expira = Date.parse(l.convite_expira_em);
  const respondido = Date.parse(aberto.respondidoEm);
  if (
    Number.isNaN(respondido) ||
    respondido > expira + FOLGA_RELOGIO_MS ||
    agora.getTime() > expira + 30 * DIA_MS
  )
    return resultadoConvite(env.pedidoId, l, nome, 'vencido', 'O convite venceu. Mande um novo.');
  let vinculo: ReturnType<typeof limparVinculo>;
  try {
    vinculo = limparVinculo(aberto.dados);
  } catch (e) {
    if (!(e instanceof ErroEnvelope)) throw e;
    return resultadoConvite(env.pedidoId, l, nome, 'invalido', e.message);
  }
  const iso = agora.toISOString();
  banco.run(
    `UPDATE area_paciente SET chave_publica = ?, codigo = coalesce(?, codigo), ligado_em = ?,
       desligado_em = NULL, convite_chave_privada = NULL, atualizado_em = ? WHERE id = ?`,
    [vinculo.chave, codigoDaCaixa ?? vinculo.codigo ?? null, iso, iso, l.id],
  );
  await liberarMeuCadastro(banco, l.paciente_id, null, agora);
  return resultadoConvite(
    env.pedidoId,
    l,
    nome,
    'recebido',
    'Paciente ligado à área do paciente. O cadastro dele já foi liberado.',
  );
}

/**
 * Grava o endereço da caixa (o "código do paciente na agenda", ADR 0028) quando ele chega por
 * outro caminho, como o 1º pedido de horário feito com login. Só se ainda não tem: a conta que
 * aceitou o convite (e guarda a chave) pode não ser a mesma que marcou o horário.
 */
export function gravarEnderecoDaArea(
  banco: Banco,
  pacienteId: string,
  codigo: string,
  agora = new Date(),
): void {
  const iso = agora.toISOString();
  banco.run(
    'UPDATE area_paciente SET codigo = ?, atualizado_em = ? WHERE paciente_id = ? AND codigo IS NULL',
    [codigo, iso, pacienteId],
  );
}

// ─── Liberar, recolher, desligar ──────────────────────────────────────────────────────────────

async function guardarCarta(
  banco: Banco,
  l: LinhaArea & { chave_publica: string },
  carta: CartaParaPaciente,
  agora: Date,
): Promise<void> {
  const envelope = await selarParaPaciente(l.chave_publica, carta, agora);
  const iso = agora.toISOString();
  inserir(banco, schema.caixa_saida, {
    id: uuidv7(),
    criado_em: iso,
    atualizado_em: iso,
    paciente_id: l.paciente_id,
    envelope,
  });
}

function exigirLigado(banco: Banco, pacienteId: string) {
  const l = linhaDoPaciente(banco, pacienteId);
  if (!estaLigado(l))
    throw new ErroValidacao({ area: 'Este paciente ainda não entrou na área do paciente.' });
  return l;
}

/** Os valores do cadastro como estão na ficha, para o "Meu cadastro" já vir preenchido. */
function valoresDaFicha(banco: Banco, pacienteId: string): Record<string, ValorEnvelope> {
  const f = obterPaciente(banco, pacienteId) as unknown as Record<string, unknown> | null;
  const valores: Record<string, ValorEnvelope> = {};
  if (!f) return valores;
  for (const c of CAMPOS_CADASTRO) {
    const v = f[c.coluna];
    if (typeof v !== 'string' || !v.trim()) continue;
    valores[c.id] = c.tipo === 'data' ? { data: v } : { texto: v };
  }
  return valores;
}

async function liberarMeuCadastro(
  banco: Banco,
  pacienteId: string,
  enviados: Record<string, ValorEnvelope> | null,
  agora: Date,
): Promise<void> {
  const l = exigirLigado(banco, pacienteId);
  // Só um "Meu cadastro" aberto por vez: o anterior sai antes do novo.
  const abertos = banco.all<{ id: string }>(
    `SELECT id FROM pedidos_paciente
      WHERE paciente_id = ? AND na_area = 1 AND titulo = ? AND recebido_em IS NULL
        AND cancelado_em IS NULL AND excluido_em IS NULL`,
    [pacienteId, TITULO_MEU_CADASTRO],
  );
  for (const a of abertos) cancelarPedido(banco, a.id, agora);
  const criado = await criarPedido(
    banco,
    { pacienteId, tipo: 'cadastro', meuCadastro: true, naArea: true, dias: VALIDADE_NA_AREA_DIAS },
    agora,
  );
  await guardarCarta(
    banco,
    l,
    {
      tipo: 'liberar',
      pedido: criado.link,
      valores: { ...valoresDaFicha(banco, pacienteId), ...(enviados ?? {}) },
    },
    agora,
  );
}

/** Libera um item na área do paciente (o mesmo pedido do 0026, sem link). */
export async function liberarNaArea(
  banco: Banco,
  p: Omit<NovoPedido, 'naArea' | 'meuCadastro'>,
  agora = new Date(),
): Promise<{ id: string }> {
  const l = exigirLigado(banco, p.pacienteId);
  const diasPadrao = p.tipo === 'diario' ? VALIDADE_NA_AREA_DIAS : undefined;
  const criado = await criarPedido(
    banco,
    { ...p, naArea: true, ...(p.dias || !diasPadrao ? {} : { dias: diasPadrao }) },
    agora,
  );
  await guardarCarta(banco, l, { tipo: 'liberar', pedido: criado.link }, agora);
  return { id: criado.id };
}

/** Recolhe um item ainda não respondido (cancela o pedido e avisa a área dele). */
export async function recolherDaArea(banco: Banco, pedidoId: string, agora = new Date()) {
  const p = banco.all<{ paciente_id: string; na_area: number | null }>(
    'SELECT paciente_id, na_area FROM pedidos_paciente WHERE id = ? AND excluido_em IS NULL',
    [pedidoId],
  )[0];
  if (!p) throw new Error('Pedido não encontrado.');
  cancelarPedido(banco, pedidoId, agora);
  const l = linhaDoPaciente(banco, p.paciente_id);
  if (p.na_area && estaLigado(l))
    await guardarCarta(banco, l, { tipo: 'recolher', pedidoId }, agora);
}

/**
 * Desliga a área deste paciente: os itens abertos são recolhidos e ele é avisado. O que ele já
 * mandou continua na ficha; o que ele guardou continua no Drive dele.
 */
export async function desligarArea(banco: Banco, pacienteId: string, agora = new Date()) {
  const l = exigirLigado(banco, pacienteId);
  const iso = agora.toISOString();
  await guardarCarta(banco, l, { tipo: 'desligar' }, agora);
  emTransacao(banco, () => {
    banco.run(
      `UPDATE pedidos_paciente SET cancelado_em = ?, chave_privada = NULL, atualizado_em = ?
        WHERE paciente_id = ? AND na_area = 1 AND cancelado_em IS NULL AND excluido_em IS NULL
          AND (recebido_em IS NULL OR tipo = 'diario')`,
      [iso, iso, pacienteId],
    );
    banco.run(
      `UPDATE area_paciente SET desligado_em = ?, convite_chave_privada = NULL, atualizado_em = ?
        WHERE id = ?`,
      [iso, iso, l.id],
    );
  });
}

// ─── Receber (o 0026 mais o convite e o "Meu cadastro") ───────────────────────────────────────

/**
 * Recebe tudo o que achar no texto (ou o que veio da caixa): respostas a pedidos, como no 0026, e
 * respostas a convites. Depois de um "Meu cadastro" recebido, libera outro já com os valores novos.
 */
export async function receberNaArea(
  banco: Banco,
  texto: string,
  agora = new Date(),
  /** Quando veio pela caixa da agenda: o código da conta de quem mandou (dito pelo servidor). */
  codigo?: string,
): Promise<ResultadoRecebimento[]> {
  const saida: ResultadoRecebimento[] = [];
  for (const r of await receberRespostas(banco, texto, agora)) {
    if (r.resultado === 'desconhecido') {
      const env = acharEnvelopes(texto).find((e) => e.pedidoId === r.pedidoId);
      const convite = env
        ? await receberVinculo(
            banco,
            env,
            agora,
            codigo && CODIGO_CONTA.test(codigo) ? codigo : undefined,
          )
        : null;
      saida.push(convite ?? r);
      continue;
    }
    if (r.resultado === 'recebido' && r.pacienteId && r.titulo === TITULO_MEU_CADASTRO) {
      const p = banco.all<{ na_area: number | null; resposta: string | null }>(
        'SELECT na_area, resposta FROM pedidos_paciente WHERE id = ?',
        [r.pedidoId],
      )[0];
      if (p?.na_area && estaLigado(linhaDoPaciente(banco, r.pacienteId))) {
        const resposta = p.resposta ? (JSON.parse(p.resposta) as { valores?: unknown }) : null;
        await liberarMeuCadastro(
          banco,
          r.pacienteId,
          (resposta?.valores as Record<string, ValorEnvelope> | undefined) ?? null,
          agora,
        );
      }
    }
    saida.push(r);
  }
  return saida;
}

// ─── A fila para a caixa de passagem (usada pelo "publicar e buscar" da agenda) ───────────────

export type EnvelopeParaEnviar = { id: string; codigo: string; envelope: string };

/** Envelopes esperando ir para a caixa, só dos pacientes com endereço. */
export function envelopesParaEnviar(banco: Banco, limite = 50): EnvelopeParaEnviar[] {
  return banco.all<EnvelopeParaEnviar>(
    `SELECT c.id, a.codigo, c.envelope FROM caixa_saida c
       JOIN area_paciente a ON a.paciente_id = c.paciente_id AND a.excluido_em IS NULL
      WHERE c.entregue_em IS NULL AND c.excluido_em IS NULL AND a.codigo IS NOT NULL
      ORDER BY c.criado_em LIMIT ?`,
    [limite],
  );
}

/** O servidor confirmou: o envelope sai da fila (o texto selado é apagado daqui). */
export function marcarEntregues(banco: Banco, ids: readonly string[], agora = new Date()): void {
  const iso = agora.toISOString();
  emTransacao(banco, () => {
    for (const id of ids)
      banco.run(
        `UPDATE caixa_saida SET entregue_em = ?, envelope = '', atualizado_em = ?
          WHERE id = ? AND entregue_em IS NULL`,
        [iso, iso, id],
      );
  });
}

// ─── O que chega pela caixa da agenda ─────────────────────────────────────────────────────────

/**
 * A chave do paciente que entrou na área pela agenda pública (PSIXIA-K1, selada para a caixa da
 * agenda). Só liga se a conta dele já está ligada a um paciente (ela confirmou um pedido feito
 * com login, ADR 0028); senão ignora, e a página dele manda de novo numa próxima visita. Área
 * desligada por ela não volta sozinha: precisa de convite.
 */
export async function receberChaveDaAgenda(
  banco: Banco,
  codigo: string,
  envelope: string,
  agora = new Date(),
): Promise<'ligado' | 'igual' | 'ignorado'> {
  if (!CODIGO_CONTA.test(codigo)) return 'ignorado';
  const chaves = chavesDaCaixa(banco);
  if (!chaves) return 'ignorado';
  let chave: string;
  try {
    chave = (await abrirChaveDaAgenda(chaves, envelope)).chave;
  } catch (e) {
    if (e instanceof PacoteInvalido) return 'ignorado';
    throw e;
  }
  const conta = banco.all<{ paciente_id: string }>(
    'SELECT paciente_id FROM contas_agenda WHERE id = ? AND excluido_em IS NULL',
    [codigo],
  )[0];
  if (!conta || !obterPaciente(banco, conta.paciente_id)) return 'ignorado';
  const l = linhaDoPaciente(banco, conta.paciente_id);
  if (l?.desligado_em) return 'ignorado';
  const iso = agora.toISOString();
  if (estaLigado(l) && l.chave_publica === chave) {
    gravarEnderecoDaArea(banco, conta.paciente_id, codigo, agora);
    return 'igual';
  }
  // Ligar, ou trocar a chave (ele perdeu a pasta escondida e fez outra): sai um "Meu cadastro".
  if (l)
    banco.run(
      `UPDATE area_paciente SET chave_publica = ?, codigo = ?, ligado_em = coalesce(ligado_em, ?),
         atualizado_em = ? WHERE id = ?`,
      [chave, codigo, iso, iso, l.id],
    );
  else
    inserir(banco, schema.area_paciente, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: conta.paciente_id,
      chave_publica: chave,
      codigo,
      ligado_em: iso,
    });
  await liberarMeuCadastro(banco, conta.paciente_id, null, agora);
  return 'ligado';
}

/** O que o servidor da agenda manda da caixa: id, código da conta de quem mandou e o envelope. */
export type RespostaDaCaixa = { id: string; codigo: string; envelope: string };

/**
 * Recebe o que os pacientes deixaram na caixa da agenda: respostas (R1, como no 0026, inclusive ao
 * convite) e chaves (K1). `tratados` volta ao servidor na busca seguinte, para apagar de lá.
 */
export async function receberCaixaDaAgenda(
  banco: Banco,
  respostas: readonly RespostaDaCaixa[],
  agora = new Date(),
): Promise<{ tratados: string[]; resultados: ResultadoRecebimento[]; ligados: number }> {
  const tratados: string[] = [];
  const resultados: ResultadoRecebimento[] = [];
  let ligados = 0;
  for (const r of respostas.slice(0, 100)) {
    if (
      typeof r?.id !== 'string' ||
      !/^[A-Za-z0-9_-]{8,64}$/.test(r.id) ||
      typeof r.codigo !== 'string' ||
      typeof r.envelope !== 'string'
    )
      continue;
    if (r.envelope.startsWith(`${PREFIXO_CHAVE}.`)) {
      if ((await receberChaveDaAgenda(banco, r.codigo, r.envelope, agora)) === 'ligado') ligados++;
    } else
      for (const x of await receberNaArea(banco, r.envelope, agora, r.codigo)) {
        if (x.titulo === TITULO_CONVITE && x.resultado === 'recebido') ligados++;
        else resultados.push(x);
      }
    tratados.push(r.id);
  }
  return { tratados, resultados, ligados };
}
