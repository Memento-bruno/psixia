// Anamnese, histórico médico/psicológico e os formulários que a psicóloga criar: a estrutura vem do
// banco (modelos, seções e campos são linhas, plano §6.1) e cada resposta é uma linha por campo. Cada
// paciente tem uma resposta por formulário; salvar de novo atualiza a mesma.
import { dataBr, hojeLocal } from '@psieasy/core';
import { type Banco, emTransacao, type schema, uuidv7, valor } from '@psieasy/db';
import { ANAMNESE_PADRAO, garantirModelo, HISTORICO_PADRAO } from '@psieasy/legacy-import';

export type TipoFormulario = 'anamnese' | 'historico';
/** Qual formulário: os dois padrão pelo tipo, ou qualquer modelo pelo `id`. */
export type QualModelo = TipoFormulario | string;
export type TipoCampo = (typeof schema.TIPOS_CAMPO)[number];

const PADRAO = { anamnese: ANAMNESE_PADRAO, historico: HISTORICO_PADRAO } as const;

/** Configuração de cada tipo de campo, guardada em JSON na coluna `opcoes`. */
export type OpcoesCampo = {
  /** Escolha única e múltipla escolha. */
  escolhas?: string[];
  /** Escala: de `min` a `max` (padrão 0 a 10), com rótulos opcionais nas pontas. */
  min?: number;
  max?: number;
  rotuloMin?: string;
  rotuloMax?: string;
};

export type CampoFormulario = {
  id: string;
  rotulo: string;
  ajuda: string | null;
  tipo: TipoCampo;
  opcoes: OpcoesCampo;
  /** Etiqueta curta que aparece na lista de pacientes e na ficha quando o campo está marcado. */
  alerta: string | null;
  /** Escondido na tela até um toque (ex.: comportamentos de risco). */
  sensivel: boolean;
  /** Campo sim/não que, marcado "sim", faz este aparecer. */
  mostrarSe: string | null;
  chave: string | null;
};

export type SecaoFormulario = { id: string; titulo: string; campos: CampoFormulario[] };

export type Medicamento = { nome: string; dose: string; horario: string };

/**
 * Valor de um campo. Cada tipo usa a sua parte: texto (texto curto e longo, escolha única, detalhe
 * do sim/não), sim (sim/não), número (número e escala), data, lista (múltipla escolha) e
 * medicamentos. Um sim/não ilegível do app antigo guarda o texto original em `texto`.
 */
export type ValorCampo = {
  texto: string | null;
  sim: boolean | null;
  numero?: number | null;
  data?: string | null;
  lista?: string[] | null;
  medicamentos?: Medicamento[] | null;
};

export type Formulario = {
  modeloId: string;
  tipo: string;
  nome: string;
  secoes: SecaoFormulario[];
  /** Campos arquivados (ou de seções arquivadas) que têm resposta: continuam no prontuário. */
  arquivados: CampoFormulario[];
  valores: Record<string, ValorCampo>;
  preenchidoEm: string | null;
  atualizadoEm: string | null;
};

/** Estrutura de uma versão: o que a foto em `versoes_formulario` guarda. */
export type Estrutura = { secoes: SecaoFormulario[] };

const lerJson = <T>(texto: string | null, padrao: T): T => {
  if (!texto) return padrao;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return padrao;
  }
};

/** O modelo padrão existe desde a importação; num banco novo, nasce na primeira vez. */
export function idModelo(banco: Banco, qual: QualModelo, agora = new Date().toISOString()): string {
  if (qual !== 'anamnese' && qual !== 'historico') return qual;
  const salvo = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [`formularios.padrao.${qual}`],
  );
  if (salvo) return JSON.parse(salvo) as string;
  return emTransacao(banco, () => garantirModelo(banco, PADRAO[qual], agora).id);
}

type LinhaCampo = {
  id: string;
  secao_id: string | null;
  secao: string | null;
  secao_arquivada: string | null;
  rotulo: string;
  ajuda: string | null;
  tipo: TipoCampo;
  opcoes: string | null;
  alerta: string | null;
  sensivel: number;
  mostrar_se: string | null;
  chave_legado: string | null;
  arquivado_em: string | null;
};

export const campoDaLinha = (l: LinhaCampo): CampoFormulario => ({
  id: l.id,
  rotulo: l.rotulo,
  ajuda: l.ajuda,
  tipo: l.tipo,
  opcoes: lerJson<OpcoesCampo>(l.opcoes, {}),
  alerta: l.alerta,
  sensivel: Number(l.sensivel) === 1,
  mostrarSe: lerJson<{ campo?: string } | null>(l.mostrar_se, null)?.campo ?? null,
  chave: l.chave_legado,
});

/** A estrutura atual: seções e campos ativos, na ordem; e à parte os arquivados. */
export function lerEstrutura(
  banco: Banco,
  modeloId: string,
): Estrutura & { arquivados: CampoFormulario[] } {
  const secoes = banco.all<{ id: string; titulo: string }>(
    `SELECT id, titulo FROM secoes_formulario
      WHERE modelo_id = ? AND excluido_em IS NULL AND arquivado_em IS NULL ORDER BY ordem, id`,
    [modeloId],
  );
  const linhas = banco.all<LinhaCampo>(
    `SELECT c.id, c.secao_id, s.titulo AS secao, s.arquivado_em AS secao_arquivada, c.rotulo, c.ajuda,
            c.tipo, c.opcoes, c.alerta, c.sensivel, c.mostrar_se, c.chave_legado, c.arquivado_em
       FROM campos_formulario c LEFT JOIN secoes_formulario s ON s.id = c.secao_id
      WHERE c.modelo_id = ? AND c.excluido_em IS NULL
      ORDER BY c.ordem, c.id`,
    [modeloId],
  );
  const porSecao = new Map<string, SecaoFormulario>(
    secoes.map((s) => [s.id, { id: s.id, titulo: s.titulo, campos: [] }]),
  );
  const arquivados: CampoFormulario[] = [];
  for (const l of linhas) {
    const secao = l.secao_id ? porSecao.get(l.secao_id) : undefined;
    if (l.arquivado_em || !secao) arquivados.push(campoDaLinha(l));
    else secao.campos.push(campoDaLinha(l));
  }
  return { secoes: [...porSecao.values()], arquivados };
}

/**
 * A estrutura com que uma resposta foi preenchida: a foto da versão, se o formulário mudou depois;
 * senão, a atual.
 */
export function estruturaDaVersao(banco: Banco, modeloId: string, versao: number): Estrutura {
  const foto = valor<string>(
    banco,
    'SELECT estrutura FROM versoes_formulario WHERE modelo_id = ? AND versao = ? AND excluido_em IS NULL',
    [modeloId, versao],
  );
  if (foto) return lerJson<Estrutura>(foto, { secoes: [] });
  return { secoes: lerEstrutura(banco, modeloId).secoes };
}

/** A resposta mais recente do paciente para o modelo (o app antigo podia ter mais de uma). */
export function respostaAtual(banco: Banco, modeloId: string, pacienteId: string) {
  return banco.all<{
    id: string;
    versao_modelo: number;
    preenchido_em: string | null;
    atualizado_em: string;
  }>(
    `SELECT id, versao_modelo, preenchido_em, atualizado_em FROM respostas_formulario
      WHERE modelo_id = ? AND paciente_id = ? AND excluido_em IS NULL
      ORDER BY atualizado_em DESC, preenchido_em DESC LIMIT 1`,
    [modeloId, pacienteId],
  )[0];
}

export function lerValores(banco: Banco, respostaId: string): Record<string, ValorCampo> {
  const valores: Record<string, ValorCampo> = {};
  for (const v of banco.all<{
    campo_id: string;
    tipo: TipoCampo;
    valor_texto: string | null;
    valor_numero: number | null;
    valor_bool: number | null;
    valor_data: string | null;
    valor_json: string | null;
  }>(
    `SELECT v.campo_id, c.tipo, v.valor_texto, v.valor_numero, v.valor_bool, v.valor_data, v.valor_json
       FROM valores_resposta v JOIN campos_formulario c ON c.id = v.campo_id
      WHERE v.resposta_id = ? AND v.excluido_em IS NULL`,
    [respostaId],
  )) {
    const json = lerJson<unknown>(v.valor_json, null);
    valores[v.campo_id] = {
      texto: v.valor_texto,
      sim: v.valor_bool === null ? null : Number(v.valor_bool) === 1,
      numero: v.valor_numero === null ? null : Number(v.valor_numero),
      data: v.valor_data,
      lista: v.tipo === 'multipla_escolha' && Array.isArray(json) ? (json as string[]) : null,
      medicamentos:
        v.tipo === 'lista_medicamentos' && Array.isArray(json) ? (json as Medicamento[]) : null,
    };
  }
  return valores;
}

/** O campo tem alguma resposta (vazio não conta). */
export function temValor(v: ValorCampo | undefined): boolean {
  if (!v) return false;
  return (
    v.sim !== null ||
    (v.texto ?? '').trim() !== '' ||
    (v.numero ?? null) !== null ||
    (v.data ?? null) !== null ||
    (v.lista?.length ?? 0) > 0 ||
    (v.medicamentos?.length ?? 0) > 0
  );
}

export function obterFormulario(
  banco: Banco,
  pacienteId: string,
  qual: QualModelo,
  agora = new Date(),
): Formulario {
  const modeloId = idModelo(banco, qual, agora.toISOString());
  const modelo = banco.all<{ nome: string; tipo: string }>(
    'SELECT nome, tipo FROM modelos_formulario WHERE id = ?',
    [modeloId],
  )[0];
  const { secoes, arquivados } = lerEstrutura(banco, modeloId);
  const resposta = respostaAtual(banco, modeloId, pacienteId);
  const valores = resposta ? lerValores(banco, resposta.id) : {};
  return {
    modeloId,
    tipo: modelo?.tipo ?? 'outro',
    nome: modelo?.nome ?? '',
    secoes,
    arquivados: arquivados.filter((c) => temValor(valores[c.id])),
    valores,
    preenchidoEm: resposta?.preenchido_em ?? null,
    atualizadoEm: resposta?.atualizado_em ?? null,
  };
}

const limparTexto = (t: string | null | undefined) => (t?.trim() ? t.trim() : null);

/** O que vai para cada coluna de `valores_resposta`; tudo vazio vira `null`. */
function colunas(v: ValorCampo) {
  const medicamentos = (v.medicamentos ?? [])
    .map((m) => ({ nome: m.nome.trim(), dose: m.dose.trim(), horario: m.horario.trim() }))
    .filter((m) => m.nome || m.dose || m.horario);
  const lista = (v.lista ?? []).filter((x) => x.trim());
  const json = medicamentos.length > 0 ? medicamentos : lista.length > 0 ? lista : null;
  const numero = v.numero ?? null;
  return {
    texto: limparTexto(v.texto),
    numero: numero !== null && Number.isFinite(numero) ? numero : null,
    sim: v.sim === null ? null : v.sim ? 1 : 0,
    data: v.data || null,
    json: json ? JSON.stringify(json) : null,
  };
}

/** Grava as respostas do paciente. Campo vazio apaga o valor (sem perder o histórico de criação). */
export function salvarFormulario(
  banco: Banco,
  pacienteId: string,
  qual: QualModelo,
  valores: Record<string, ValorCampo>,
  agora = new Date(),
  // O dia do relógio do aparelho: em UTC, depois das 21h no Brasil já seria amanhã.
  hoje = hojeLocal(agora),
): void {
  const iso = agora.toISOString();
  const modeloId = idModelo(banco, qual, iso);
  const campos = new Set(
    banco
      .all<{ id: string }>(
        "SELECT id FROM campos_formulario WHERE modelo_id = ? AND tipo <> 'instrucao'",
        [modeloId],
      )
      .map((c) => c.id),
  );
  const versao = Number(
    valor(banco, 'SELECT versao FROM modelos_formulario WHERE id = ?', [modeloId]) ?? 1,
  );
  emTransacao(banco, () => {
    let resposta = respostaAtual(banco, modeloId, pacienteId)?.id;
    if (resposta) {
      // Salvar de novo é preencher com o formulário de agora: a resposta passa para a versão atual.
      banco.run(
        `UPDATE respostas_formulario SET preenchido_em = ?, atualizado_em = ?, versao_modelo = ?
          WHERE id = ?`,
        [hoje, iso, versao, resposta],
      );
    } else {
      resposta = uuidv7();
      banco.run(
        `INSERT INTO respostas_formulario
           (id, criado_em, atualizado_em, modelo_id, versao_modelo, paciente_id, preenchido_em)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [resposta, iso, iso, modeloId, versao, pacienteId, hoje],
      );
    }
    for (const [campoId, v] of Object.entries(valores)) {
      if (!campos.has(campoId)) continue;
      const c = colunas(v);
      banco.run(
        `INSERT INTO valores_resposta
           (id, criado_em, atualizado_em, resposta_id, campo_id,
            valor_texto, valor_numero, valor_bool, valor_data, valor_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(resposta_id, campo_id) DO UPDATE SET
           valor_texto = excluded.valor_texto, valor_numero = excluded.valor_numero,
           valor_bool = excluded.valor_bool, valor_data = excluded.valor_data,
           valor_json = excluded.valor_json, atualizado_em = excluded.atualizado_em,
           excluido_em = NULL`,
        [uuidv7(), iso, iso, resposta, campoId, c.texto, c.numero, c.sim, c.data, c.json],
      );
    }
  });
}

/** O plano terapêutico da anamnese, que a ficha mostra no topo (como no app antigo). */
export function planoTerapeutico(banco: Banco, pacienteId: string): string | null {
  const v = banco.all<{ valor_texto: string | null }>(
    `SELECT v.valor_texto
       FROM respostas_formulario r
       JOIN valores_resposta v ON v.resposta_id = r.id AND v.excluido_em IS NULL
       JOIN campos_formulario c ON c.id = v.campo_id
      WHERE r.paciente_id = ? AND r.excluido_em IS NULL AND c.chave_legado = 'plano_terapia'
      ORDER BY r.atualizado_em DESC LIMIT 1`,
    [pacienteId],
  )[0];
  return v?.valor_texto ?? null;
}

/** A resposta em texto corrido (campos arquivados, relatório). */
export function textoDoValor(c: CampoFormulario, v: ValorCampo): string {
  const partes: string[] = [];
  if (v.sim !== null) partes.push(v.sim ? 'Sim' : 'Não');
  if (v.numero !== null && v.numero !== undefined)
    partes.push(
      c.tipo === 'escala'
        ? `${v.numero} (de ${c.opcoes.min ?? 0} a ${c.opcoes.max ?? 10})`
        : String(v.numero).replace('.', ','),
    );
  if (v.data) partes.push(dataBr(v.data));
  if (v.lista?.length) partes.push(v.lista.join(', '));
  if (v.medicamentos?.length)
    partes.push(
      v.medicamentos.map((m) => [m.nome, m.dose, m.horario].filter(Boolean).join(' · ')).join('\n'),
    );
  if (v.texto?.trim()) partes.push(v.texto.trim());
  return partes.join(' — ');
}
