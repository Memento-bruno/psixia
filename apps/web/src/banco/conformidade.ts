// Prontuário em conformidade com o CFP e a LGPD (grupo G, pedido do Bruno em 06/11):
// - guarda mínima de 5 anos desde o último atendimento (Res. CFP 01/2009): antes de apagar
//   paciente, sessão ou anexo, a tela avisa e pede confirmação;
// - pedido de exclusão do paciente (LGPD art. 18): fica marcado com a data a partir da qual pode
//   apagar, e o Início lembra quando chegar;
// - pasta restrita (testes psicológicos e anexos que só a psicóloga vê);
// - registro do atendimento online (Res. CFP 11/2018);
// - e-Psi e o destino dos arquivos (Código de Ética, art. 15), nas configurações.
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';

export const ANOS_DE_GUARDA = 5;

/** `2024-02-29` + 5 anos → `2029-02-28` (o dia que não existe vira o último do mês). */
export function somarAnos(iso: string, anos: number): string {
  const a = Number(iso.slice(0, 4)) + anos;
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  const ultimoDia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${a}-${p(m)}-${p(Math.min(d, ultimoDia))}`;
}

export type Guarda = {
  /** `AAAA-MM-DD` do último registro do prontuário (sessão, formulário, documento, anexo). */
  ultimoRegistro: string | null;
  /** Até quando o prontuário precisa ser guardado; `null` sem registro nenhum. */
  guardaAte: string | null;
  /** Ainda dentro dos 5 anos. */
  protegido: boolean;
};

export function guardaPelaData(ultimo: string | null, hoje: string): Guarda {
  if (!ultimo) return { ultimoRegistro: null, guardaAte: null, protegido: false };
  const guardaAte = somarAnos(ultimo, ANOS_DE_GUARDA);
  return { ultimoRegistro: ultimo, guardaAte, protegido: hoje < guardaAte };
}

/**
 * Data do último registro de cada paciente (inclusive o que está na lixeira, que continua guardado).
 * Sessões futuras não contam: ainda não aconteceram. Itens apagados de vez já não têm data.
 */
function ultimosRegistros(
  banco: Banco,
  hoje: string,
  pacienteId?: string,
): Map<string, string | null> {
  const so = (coluna: string, junto: boolean) =>
    pacienteId ? `${junto ? 'AND' : 'WHERE'} ${coluna} = ?` : '';
  const um = pacienteId ? [pacienteId] : [];
  const linhas = banco.all<{ paciente_id: string; ultimo: string | null }>(
    `SELECT paciente_id, max(d) AS ultimo FROM (
       SELECT id AS paciente_id, substr(cadastrado_em, 1, 10) AS d FROM pacientes ${so('id', false)}
       UNION ALL SELECT paciente_id, data FROM sessoes ${so('paciente_id', false)}
       UNION ALL SELECT paciente_id, preenchido_em FROM respostas_formulario ${so('paciente_id', false)}
       UNION ALL SELECT paciente_id, aplicado_em FROM aplicacoes_questionario ${so('paciente_id', false)}
       UNION ALL SELECT paciente_id, substr(emitido_em, 1, 10) FROM documentos_emitidos
         WHERE paciente_id IS NOT NULL ${so('paciente_id', true)}
       UNION ALL SELECT paciente_id, data FROM anexos_restritos ${so('paciente_id', false)}
     ) WHERE d IS NOT NULL AND d <= ? GROUP BY paciente_id`,
    [...um, ...um, ...um, ...um, ...um, ...um, hoje],
  );
  return new Map(linhas.map((l) => [l.paciente_id, l.ultimo]));
}

export function guardaDoPaciente(banco: Banco, pacienteId: string, hoje: string): Guarda {
  return guardaPelaData(ultimosRegistros(banco, hoje, pacienteId).get(pacienteId) ?? null, hoje);
}

/** A guarda de cada paciente do banco (para a lixeira e para "Apagar o banco atual"). */
export function guardas(banco: Banco, hoje: string): Map<string, Guarda> {
  const r = new Map<string, Guarda>();
  for (const [id, ultimo] of ultimosRegistros(banco, hoje)) r.set(id, guardaPelaData(ultimo, hoje));
  return r;
}

/** O que a tela mostra antes de apagar: quem está na guarda e até quando. */
export type AvisoGuarda = { nome: string; ultimoRegistro: string; guardaAte: string };

/**
 * Antes de mandar para a lixeira (ou apagar de vez): os pacientes envolvidos que ainda estão nos 5
 * anos. Uma sessão só conta se já é registro (aconteceu ou tem texto): desmarcar um horário futuro
 * vazio não mexe no prontuário.
 */
export function avisoDeGuarda(
  banco: Banco,
  alvo: { pacienteId?: string; sessaoIds?: readonly string[]; anexoIds?: readonly string[] },
  hoje: string,
): AvisoGuarda[] {
  const ids = new Set<string>();
  if (alvo.pacienteId) ids.add(alvo.pacienteId);
  for (const id of alvo.sessaoIds ?? []) {
    const s = banco.all<{ paciente_id: string; registro: number }>(
      `SELECT paciente_id,
              (data <= ? OR coalesce(evolucao, objetivo, observacoes, transcricao) IS NOT NULL) AS registro
         FROM sessoes WHERE id = ?`,
      [hoje, id],
    )[0];
    if (s && Number(s.registro) === 1) ids.add(s.paciente_id);
  }
  for (const id of alvo.anexoIds ?? []) {
    const p = valor<string>(banco, 'SELECT paciente_id FROM anexos_restritos WHERE id = ?', [id]);
    if (p) ids.add(p);
  }
  const r: AvisoGuarda[] = [];
  for (const id of ids) {
    const g = guardaDoPaciente(banco, id, hoje);
    if (!g.protegido || !g.ultimoRegistro || !g.guardaAte) continue;
    const nome = valor<string>(banco, 'SELECT nome FROM pacientes WHERE id = ?', [id]) ?? '';
    r.push({ nome, ultimoRegistro: g.ultimoRegistro, guardaAte: g.guardaAte });
  }
  return r;
}

/** Quantos pacientes do banco (inclusive na lixeira) ainda estão nos 5 anos de guarda. */
export function contarProtegidos(banco: Banco, hoje: string): number {
  let n = 0;
  for (const g of guardas(banco, hoje).values()) if (g.protegido) n++;
  return n;
}

// ─── Por paciente: pedido de exclusão e atendimento online ──────────────────────────────────

export type PedidoExclusao = { pedidoEm: string; aPartirDe: string };
export type RegistroOnline = {
  justificativa: string | null;
  responsavel: boolean;
  registradoEm: string | null;
};
export type ConformidadePaciente = {
  guarda: Guarda;
  pedido: PedidoExclusao | null;
  online: RegistroOnline | null;
};

type LinhaConformidade = {
  exclusao_pedida_em: string | null;
  exclusao_a_partir_de: string | null;
  online_justificativa: string | null;
  online_responsavel: number | null;
  online_registrado_em: string | null;
};

function linhaConformidade(banco: Banco, pacienteId: string): LinhaConformidade | undefined {
  return banco.all<LinhaConformidade>(
    `SELECT exclusao_pedida_em, exclusao_a_partir_de, online_justificativa, online_responsavel,
            online_registrado_em
       FROM conformidade_pacientes WHERE paciente_id = ? AND excluido_em IS NULL`,
    [pacienteId],
  )[0];
}

export function obterConformidadePaciente(
  banco: Banco,
  pacienteId: string,
  hoje: string,
): ConformidadePaciente {
  const l = linhaConformidade(banco, pacienteId);
  return {
    guarda: guardaDoPaciente(banco, pacienteId, hoje),
    pedido:
      l?.exclusao_pedida_em && l.exclusao_a_partir_de
        ? { pedidoEm: l.exclusao_pedida_em, aPartirDe: l.exclusao_a_partir_de }
        : null,
    online:
      l && (l.online_justificativa || l.online_registrado_em)
        ? {
            justificativa: l.online_justificativa,
            responsavel: Number(l.online_responsavel) === 1,
            registradoEm: l.online_registrado_em,
          }
        : null,
  };
}

/** Grava só as colunas dadas, criando a linha do paciente se ainda não existe. */
function gravarConformidade(
  banco: Banco,
  pacienteId: string,
  colunas: Partial<Record<keyof LinhaConformidade, string | number | null>>,
  agora: Date,
): void {
  const iso = agora.toISOString();
  const nomes = Object.keys(colunas);
  const valores = Object.values(colunas) as (string | number | null)[];
  banco.run(
    `INSERT INTO conformidade_pacientes (id, criado_em, atualizado_em, paciente_id${nomes
      .map((n) => `, ${n}`)
      .join('')})
     VALUES (?, ?, ?, ?${nomes.map(() => ', ?').join('')})
     ON CONFLICT(paciente_id) DO UPDATE SET atualizado_em = excluded.atualizado_em,
       excluido_em = NULL${nomes.map((n) => `, ${n} = excluded.${n}`).join('')}`,
    [uuidv7(), iso, iso, pacienteId, ...valores],
  );
}

/**
 * O paciente pediu para apagar os dados (LGPD art. 18, VI). O prontuário fica guardado até o fim
 * dos 5 anos (a guarda é obrigação legal, LGPD art. 16, I); a partir daí pode apagar.
 */
export function registrarPedidoExclusao(
  banco: Banco,
  pacienteId: string,
  pedidoEm: string,
  hoje: string,
  agora = new Date(),
): PedidoExclusao {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(pedidoEm)) throw new Error('Escolha a data do pedido.');
  if (pedidoEm > hoje) throw new Error('A data do pedido não pode ser depois de hoje.');
  const g = guardaDoPaciente(banco, pacienteId, hoje);
  const aPartirDe = g.guardaAte && g.guardaAte > pedidoEm ? g.guardaAte : pedidoEm;
  gravarConformidade(
    banco,
    pacienteId,
    { exclusao_pedida_em: pedidoEm, exclusao_a_partir_de: aPartirDe },
    agora,
  );
  return { pedidoEm, aPartirDe };
}

export function cancelarPedidoExclusao(banco: Banco, pacienteId: string, agora = new Date()) {
  gravarConformidade(
    banco,
    pacienteId,
    { exclusao_pedida_em: null, exclusao_a_partir_de: null },
    agora,
  );
}

export function registrarOnline(
  banco: Banco,
  pacienteId: string,
  d: { justificativa: string | null; responsavel: boolean },
  agora = new Date(),
): void {
  const justificativa = d.justificativa?.trim() || null;
  if (!justificativa) throw new Error('Escreva a justificativa do atendimento online.');
  gravarConformidade(
    banco,
    pacienteId,
    {
      online_justificativa: justificativa,
      online_responsavel: d.responsavel ? 1 : 0,
      online_registrado_em: agora.toISOString(),
    },
    agora,
  );
}

// ─── Lembretes do Início ────────────────────────────────────────────────────────────────────

export type LembretePedido = {
  pacienteId: string;
  nome: string;
  pedidoEm: string;
  aPartirDe: string;
  /** A data chegou: já pode apagar. */
  liberado: boolean;
};

/** Pedidos de exclusão ainda abertos (de quem não foi apagado de vez), os liberados primeiro. */
export function listarPedidosExclusao(banco: Banco, hoje: string): LembretePedido[] {
  return banco
    .all<{ id: string; nome: string; pedido: string; apartir: string }>(
      `SELECT p.id, p.nome, c.exclusao_pedida_em AS pedido, c.exclusao_a_partir_de AS apartir
         FROM conformidade_pacientes c JOIN pacientes p ON p.id = c.paciente_id
        WHERE c.excluido_em IS NULL AND c.exclusao_a_partir_de IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM registros_apagados r
                           WHERE r.tabela = 'pacientes' AND r.registro_id = p.id)
        ORDER BY c.exclusao_a_partir_de, p.nome`,
    )
    .map((l) => ({
      pacienteId: l.id,
      nome: l.nome,
      pedidoEm: l.pedido,
      aPartirDe: l.apartir,
      liberado: l.apartir <= hoje,
    }));
}

// ─── Configurações: e-Psi e destino dos arquivos ─────────────────────────────────────────────

export type CadastroEpsi = { numero: string; validade: string | null };
export type DestinoArquivos = {
  nome: string;
  crp: string;
  telefone: string | null;
  email: string | null;
};
export type ConfigConformidade = {
  epsi: CadastroEpsi | null;
  destino: DestinoArquivos | null;
};

const CHAVE_EPSI = 'conformidade.epsi';
const CHAVE_DESTINO = 'conformidade.destino';

function lerChave<T>(banco: Banco, chave: string): T | null {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chave],
  );
  if (!v) return null;
  try {
    return (JSON.parse(v) as T | null) ?? null;
  } catch {
    return null;
  }
}

function gravarChave(banco: Banco, chave: string, v: unknown, agora: Date): void {
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, chave, JSON.stringify(v)],
  );
}

export function obterConfigConformidade(banco: Banco): ConfigConformidade {
  return {
    epsi: lerChave<CadastroEpsi>(banco, CHAVE_EPSI),
    destino: lerChave<DestinoArquivos>(banco, CHAVE_DESTINO),
  };
}

const t = (s: string | null | undefined) => s?.trim() || null;

export function salvarEpsi(banco: Banco, e: CadastroEpsi | null, agora = new Date()): void {
  const numero = t(e?.numero);
  const validade = t(e?.validade);
  if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) throw new Error('Validade inválida.');
  gravarChave(banco, CHAVE_EPSI, numero ? { numero, validade } : null, agora);
}

export function salvarDestino(banco: Banco, d: DestinoArquivos | null, agora = new Date()): void {
  const nome = t(d?.nome);
  const crp = t(d?.crp);
  if (d && (!nome || !crp)) throw new Error('Preencha o nome e o CRP da colega.');
  gravarChave(
    banco,
    CHAVE_DESTINO,
    nome && crp ? { nome, crp, telefone: t(d?.telefone), email: t(d?.email) } : null,
    agora,
  );
}

// ─── Pasta restrita ──────────────────────────────────────────────────────────────────────────

/** Um PDF de teste escaneado cabe; maior que isso pesa na sincronização de todos os aparelhos. */
export const TAMANHO_MAXIMO_ANEXO = 4 * 1024 * 1024;

export type AnexoRestrito = {
  id: string;
  titulo: string;
  data: string | null;
  observacoes: string | null;
  nomeArquivo: string | null;
  mime: string | null;
  tamanho: number | null;
};

export type DadosAnexo = {
  titulo: string;
  data: string | null;
  observacoes: string | null;
  /** `undefined`: na edição, mantém o arquivo; `null`: tira o arquivo. */
  arquivo?: { nome: string; mime: string; bytes: Uint8Array } | null;
};

export function listarAnexos(banco: Banco, pacienteId: string): AnexoRestrito[] {
  return banco
    .all<{
      id: string;
      titulo: string;
      data: string | null;
      observacoes: string | null;
      nome_arquivo: string | null;
      mime: string | null;
      tamanho: number | null;
    }>(
      `SELECT id, titulo, data, observacoes, nome_arquivo, mime, length(conteudo) AS tamanho
         FROM anexos_restritos WHERE paciente_id = ? AND excluido_em IS NULL
        ORDER BY data DESC, criado_em DESC`,
      [pacienteId],
    )
    .map((a) => ({
      id: a.id,
      titulo: a.titulo,
      data: a.data,
      observacoes: a.observacoes,
      nomeArquivo: a.nome_arquivo,
      mime: a.mime,
      tamanho: a.tamanho === null ? null : Number(a.tamanho),
    }));
}

export function obterArquivoAnexo(
  banco: Banco,
  id: string,
): { nome: string; mime: string; bytes: Uint8Array } | null {
  const a = banco.all<{ nome_arquivo: string | null; mime: string | null; conteudo: Uint8Array }>(
    `SELECT nome_arquivo, mime, conteudo FROM anexos_restritos
      WHERE id = ? AND excluido_em IS NULL AND conteudo IS NOT NULL`,
    [id],
  )[0];
  if (!a) return null;
  return {
    nome: a.nome_arquivo ?? 'anexo',
    mime: a.mime ?? 'application/octet-stream',
    bytes: new Uint8Array(a.conteudo),
  };
}

export function salvarAnexo(
  banco: Banco,
  pacienteId: string,
  d: DadosAnexo,
  id?: string,
  agora = new Date(),
): string {
  const titulo = t(d.titulo);
  if (!titulo) throw new Error('Dê um nome ao item (ex.: o teste e a data).');
  if (d.data && !/^\d{4}-\d{2}-\d{2}$/.test(d.data)) throw new Error('Data inválida.');
  if (d.arquivo && d.arquivo.bytes.byteLength > TAMANHO_MAXIMO_ANEXO)
    throw new Error('Arquivo grande demais (máx. 4 MB). Tente um PDF menor ou uma foto.');
  const iso = agora.toISOString();
  const arquivo =
    d.arquivo === undefined
      ? {}
      : {
          nome_arquivo: d.arquivo?.nome ?? null,
          mime: d.arquivo?.mime || (d.arquivo ? 'application/octet-stream' : null),
          conteudo: (d.arquivo?.bytes ?? null) as never,
        };
  if (id) {
    const sets = ['titulo = ?', 'data = ?', 'observacoes = ?', 'atualizado_em = ?'];
    const params: (string | Uint8Array | null)[] = [titulo, t(d.data), t(d.observacoes), iso];
    if (d.arquivo !== undefined) {
      sets.push('nome_arquivo = ?', 'mime = ?', 'conteudo = ?');
      params.push(d.arquivo?.nome ?? null, d.arquivo?.mime ?? null, d.arquivo?.bytes ?? null);
    }
    banco.run(`UPDATE anexos_restritos SET ${sets.join(', ')} WHERE id = ? AND paciente_id = ?`, [
      ...params,
      id,
      pacienteId,
    ]);
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.anexos_restritos, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    paciente_id: pacienteId,
    titulo,
    data: t(d.data),
    observacoes: t(d.observacoes),
    ...arquivo,
  });
  return novo;
}

/** Vai para a lixeira, como paciente e sessão: continua guardado e pode voltar. */
export function arquivarAnexo(banco: Banco, id: string, agora = new Date()): void {
  const iso = agora.toISOString();
  banco.run('UPDATE anexos_restritos SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}

// ─── Apagar de vez (da lixeira) ──────────────────────────────────────────────────────────────

export type TipoApagavel = 'paciente' | 'sessao' | 'anexo';

/**
 * Limpa o conteúdo das linhas (UPDATE, que a sincronização leva aos outros aparelhos), anota a
 * lápide em `registros_apagados` e tira do histórico local de alterações os valores antigos já
 * enviados. A linha fica (sem nada dentro) só para a sincronização saber que foi apagada.
 */
function limparSessoes(banco: Banco, where: string, params: string[], iso: string): string[] {
  const ids = banco.all<{ id: string }>(`SELECT id FROM sessoes WHERE ${where}`, params);
  banco.run(
    `UPDATE sessoes SET data = NULL, hora_inicio = NULL, duracao_min = NULL, objetivo = NULL,
            evolucao = NULL, observacoes = NULL, transcricao = NULL, presenca = NULL, paga = NULL,
            valor_centavos = NULL, online = NULL, link_reuniao = NULL, convite_email = NULL,
            agenda_evento_id = NULL, excluido_em = coalesce(excluido_em, ?), atualizado_em = ?
      WHERE ${where}`,
    [iso, iso, ...params],
  );
  return ids.map((s) => s.id);
}

function limparPaciente(banco: Banco, id: string, iso: string): string[] {
  const tocados = [id];
  banco.run(
    `UPDATE pacientes SET nome = 'Registro apagado', nascimento = NULL, nascimento_confirmado = 0,
            sexo = NULL, escolaridade = NULL, profissao = NULL, formacao = NULL,
            nacionalidade = NULL, naturalidade = NULL, cpf = NULL, email = NULL, celular = NULL,
            celular_e164 = NULL, valor_sessao_centavos = NULL, cadastrado_em = NULL,
            excluido_em = coalesce(excluido_em, ?), atualizado_em = ?
      WHERE id = ?`,
    [iso, iso, id],
  );
  tocados.push(...limparSessoes(banco, 'paciente_id = ?', [id], iso));
  const filhos = (sql: string) => banco.all<{ id: string }>(sql, [id]).map((l) => l.id);
  const contatos = filhos('SELECT id FROM contatos_emergencia WHERE paciente_id = ?');
  banco.run(
    `UPDATE contatos_emergencia SET nome = NULL, telefone = NULL, parentesco = NULL,
            excluido_em = coalesce(excluido_em, ?), atualizado_em = ? WHERE paciente_id = ?`,
    [iso, iso, id],
  );
  const respostas = filhos('SELECT id FROM respostas_formulario WHERE paciente_id = ?');
  for (const r of respostas) {
    banco.run(
      `UPDATE valores_resposta SET valor_texto = NULL, valor_numero = NULL, valor_bool = NULL,
              valor_data = NULL, valor_json = NULL, excluido_em = coalesce(excluido_em, ?),
              atualizado_em = ? WHERE resposta_id = ?`,
      [iso, iso, r],
    );
  }
  banco.run(
    `UPDATE respostas_formulario SET preenchido_em = NULL, excluido_em = coalesce(excluido_em, ?),
            atualizado_em = ? WHERE paciente_id = ?`,
    [iso, iso, id],
  );
  const aplicacoes = filhos('SELECT id FROM aplicacoes_questionario WHERE paciente_id = ?');
  banco.run(
    `UPDATE aplicacoes_questionario SET respostas = '[]', pontuacao = NULL, faixa = NULL,
            observacoes = NULL, excluido_em = coalesce(excluido_em, ?), atualizado_em = ?
      WHERE paciente_id = ?`,
    [iso, iso, id],
  );
  const documentos = filhos('SELECT id FROM documentos_emitidos WHERE paciente_id = ?');
  banco.run(
    `UPDATE documentos_emitidos SET dados = '{}', excluido_em = coalesce(excluido_em, ?),
            atualizado_em = ? WHERE paciente_id = ?`,
    [iso, iso, id],
  );
  const anexos = filhos('SELECT id FROM anexos_restritos WHERE paciente_id = ?');
  limparAnexos(banco, 'paciente_id = ?', [id], iso);
  const conformidade = filhos('SELECT id FROM conformidade_pacientes WHERE paciente_id = ?');
  banco.run(
    `UPDATE conformidade_pacientes SET online_justificativa = NULL, atualizado_em = ?
      WHERE paciente_id = ?`,
    [iso, id],
  );
  const eventos = filhos('SELECT id FROM agenda_eventos WHERE paciente_id = ?');
  banco.run(
    `UPDATE agenda_eventos SET titulo = NULL, descricao = NULL,
            excluido_em = coalesce(excluido_em, ?), atualizado_em = ? WHERE paciente_id = ?`,
    [iso, iso, id],
  );
  tocados.push(
    ...contatos,
    ...respostas,
    ...aplicacoes,
    ...documentos,
    ...anexos,
    ...conformidade,
    ...eventos,
  );
  return tocados;
}

function limparAnexos(banco: Banco, where: string, params: string[], iso: string): void {
  banco.run(
    `UPDATE anexos_restritos SET titulo = 'Apagado', data = NULL, observacoes = NULL,
            nome_arquivo = NULL, mime = NULL, conteudo = NULL,
            excluido_em = coalesce(excluido_em, ?), atualizado_em = ?
      WHERE ${where}`,
    [iso, iso, ...params],
  );
}

const TABELA_DO_TIPO: Record<TipoApagavel, string> = {
  paciente: 'pacientes',
  sessao: 'sessoes',
  anexo: 'anexos_restritos',
};

export type ResultadoApagar = { apagados: number; mantidosNaGuarda: number };

/**
 * Apaga de vez itens da lixeira. Os que ainda estão nos 5 anos de guarda só saem com
 * `mesmoNaGuarda` (a tela pediu a confirmação explícita); os outros ficam e são contados.
 */
export function apagarDeVez(
  banco: Banco,
  itens: readonly { tipo: TipoApagavel; id: string }[],
  opcoes: { mesmoNaGuarda: boolean },
  hoje: string,
  agora = new Date(),
): ResultadoApagar {
  const iso = agora.toISOString();
  let apagados = 0;
  let mantidosNaGuarda = 0;
  emTransacao(banco, () => {
    for (const item of itens) {
      const tabela = TABELA_DO_TIPO[item.tipo];
      // Só o que está na lixeira (e ainda não foi apagado de vez).
      const naLixeira = valor<number>(
        banco,
        `SELECT count(*) FROM ${tabela} WHERE id = ? AND excluido_em IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM registros_apagados WHERE tabela = ? AND registro_id = ?)`,
        [item.id, tabela, item.id],
      );
      if (!naLixeira) continue;
      const aviso = avisoDeGuarda(
        banco,
        item.tipo === 'paciente'
          ? { pacienteId: item.id }
          : item.tipo === 'sessao'
            ? { sessaoIds: [item.id] }
            : { anexoIds: [item.id] },
        hoje,
      );
      if (aviso.length > 0 && !opcoes.mesmoNaGuarda) {
        mantidosNaGuarda++;
        continue;
      }
      let tocados: string[];
      if (item.tipo === 'paciente') tocados = limparPaciente(banco, item.id, iso);
      else if (item.tipo === 'sessao') tocados = limparSessoes(banco, 'id = ?', [item.id], iso);
      else {
        limparAnexos(banco, 'id = ?', [item.id], iso);
        tocados = [item.id];
      }
      inserir(banco, schema.registros_apagados, {
        id: uuidv7(),
        criado_em: iso,
        atualizado_em: iso,
        tabela,
        registro_id: item.id,
        apagado_em: iso,
      });
      // Valores antigos: no histórico local de alterações já enviadas e na cópia do app antigo.
      for (const id of tocados) {
        banco.run('DELETE FROM alteracoes WHERE registro_id = ? AND enviada_em IS NOT NULL', [id]);
        banco.run(
          `DELETE FROM alteracoes WHERE tabela = 'valores_resposta' AND enviada_em IS NOT NULL
             AND json_valid(registro_id) AND json_extract(registro_id, '$[0]') = ?`,
          [id],
        );
        banco.run(
          "UPDATE legado_linhas SET linha_json = '{}', atualizado_em = ? WHERE registro_id = ?",
          [iso, id],
        );
      }
      apagados++;
    }
  });
  return { apagados, mantidosNaGuarda };
}
