// Anamnese e histórico médico/psicológico do paciente: os formulários padrão do PsiEasy (as mesmas
// perguntas do app antigo), lidos e gravados como respostas. Cada paciente tem uma resposta por
// formulário; salvar de novo atualiza a mesma.
import { type Banco, emTransacao, uuidv7, valor } from '@psieasy/db';
import { ANAMNESE_PADRAO, garantirModelo, HISTORICO_PADRAO } from '@psieasy/legacy-import';

export type TipoFormulario = 'anamnese' | 'historico';

const PADRAO = { anamnese: ANAMNESE_PADRAO, historico: HISTORICO_PADRAO } as const;

export type CampoFormulario = {
  id: string;
  rotulo: string;
  tipo: 'texto_longo' | 'sim_nao' | string;
  alerta: string | null;
  sensivel: boolean;
  /** Campo que, marcado "sim", faz este aparecer. */
  mostrarSe: string | null;
  chave: string | null;
};

/** Valor de um campo: texto, sim/não, ou os dois (um sim/não ilegível do app antigo guarda o texto). */
export type ValorCampo = { texto: string | null; sim: boolean | null };

export type Formulario = {
  tipo: TipoFormulario;
  nome: string;
  secoes: { titulo: string; campos: CampoFormulario[] }[];
  valores: Record<string, ValorCampo>;
  preenchidoEm: string | null;
  atualizadoEm: string | null;
};

/** O modelo padrão existe desde a importação; num banco novo, nasce na primeira vez. */
function idModelo(banco: Banco, tipo: TipoFormulario, agora: string): string {
  const salvo = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [`formularios.padrao.${tipo}`],
  );
  if (salvo) return JSON.parse(salvo) as string;
  return emTransacao(banco, () => garantirModelo(banco, PADRAO[tipo], agora).id);
}

/** A resposta mais recente do paciente para o modelo (o app antigo podia ter mais de uma). */
function respostaAtual(banco: Banco, modeloId: string, pacienteId: string) {
  return banco.all<{ id: string; preenchido_em: string | null; atualizado_em: string }>(
    `SELECT id, preenchido_em, atualizado_em FROM respostas_formulario
      WHERE modelo_id = ? AND paciente_id = ? AND excluido_em IS NULL
      ORDER BY atualizado_em DESC, preenchido_em DESC LIMIT 1`,
    [modeloId, pacienteId],
  )[0];
}

export function obterFormulario(
  banco: Banco,
  pacienteId: string,
  tipo: TipoFormulario,
  agora = new Date(),
): Formulario {
  const modeloId = idModelo(banco, tipo, agora.toISOString());
  const nome =
    valor<string>(banco, 'SELECT nome FROM modelos_formulario WHERE id = ?', [modeloId]) ?? '';
  const linhas = banco.all<{
    id: string;
    secao: string | null;
    rotulo: string;
    tipo: string;
    alerta: string | null;
    sensivel: number;
    mostrar_se: string | null;
    chave_legado: string | null;
  }>(
    `SELECT c.id, s.titulo AS secao, c.rotulo, c.tipo, c.alerta, c.sensivel, c.mostrar_se, c.chave_legado
       FROM campos_formulario c LEFT JOIN secoes_formulario s ON s.id = c.secao_id
      WHERE c.modelo_id = ? AND c.excluido_em IS NULL AND c.arquivado_em IS NULL
      ORDER BY s.ordem, c.ordem`,
    [modeloId],
  );
  const secoes: Formulario['secoes'] = [];
  for (const l of linhas) {
    const titulo = l.secao ?? '';
    let secao = secoes.at(-1);
    if (!secao || secao.titulo !== titulo) {
      secao = { titulo, campos: [] };
      secoes.push(secao);
    }
    secao.campos.push({
      id: l.id,
      rotulo: l.rotulo,
      tipo: l.tipo,
      alerta: l.alerta,
      sensivel: Number(l.sensivel) === 1,
      mostrarSe: l.mostrar_se ? (JSON.parse(l.mostrar_se) as { campo: string }).campo : null,
      chave: l.chave_legado,
    });
  }
  const resposta = respostaAtual(banco, modeloId, pacienteId);
  const valores: Record<string, ValorCampo> = {};
  if (resposta) {
    for (const v of banco.all<{
      campo_id: string;
      valor_texto: string | null;
      valor_bool: number | null;
    }>(
      `SELECT campo_id, valor_texto, valor_bool FROM valores_resposta
        WHERE resposta_id = ? AND excluido_em IS NULL`,
      [resposta.id],
    )) {
      valores[v.campo_id] = {
        texto: v.valor_texto,
        sim: v.valor_bool === null ? null : Number(v.valor_bool) === 1,
      };
    }
  }
  return {
    tipo,
    nome,
    secoes,
    valores,
    preenchidoEm: resposta?.preenchido_em ?? null,
    atualizadoEm: resposta?.atualizado_em ?? null,
  };
}

/** Grava as respostas do paciente. Campo vazio apaga o valor (sem perder o histórico de criação). */
export function salvarFormulario(
  banco: Banco,
  pacienteId: string,
  tipo: TipoFormulario,
  valores: Record<string, ValorCampo>,
  agora = new Date(),
  hoje = agora.toISOString().slice(0, 10),
): void {
  const iso = agora.toISOString();
  const modeloId = idModelo(banco, tipo, iso);
  const campos = new Set(
    banco
      .all<{ id: string }>('SELECT id FROM campos_formulario WHERE modelo_id = ?', [modeloId])
      .map((c) => c.id),
  );
  const versao = Number(
    valor(banco, 'SELECT versao FROM modelos_formulario WHERE id = ?', [modeloId]) ?? 1,
  );
  emTransacao(banco, () => {
    let resposta = respostaAtual(banco, modeloId, pacienteId)?.id;
    if (resposta) {
      banco.run(
        'UPDATE respostas_formulario SET preenchido_em = ?, atualizado_em = ? WHERE id = ?',
        [hoje, iso, resposta],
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
      const texto = v.texto?.trim() ? v.texto.trim() : null;
      const sim = v.sim === null ? null : v.sim ? 1 : 0;
      banco.run(
        `INSERT INTO valores_resposta
           (id, criado_em, atualizado_em, resposta_id, campo_id, valor_texto, valor_bool)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(resposta_id, campo_id) DO UPDATE SET
           valor_texto = excluded.valor_texto, valor_bool = excluded.valor_bool,
           atualizado_em = excluded.atualizado_em, excluido_em = NULL`,
        [uuidv7(), iso, iso, resposta, campoId, texto, sim],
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
