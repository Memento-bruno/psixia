// Editor dos formulários (plano §6.2): a psicóloga cria, renomeia, move, arquiva e restaura seções e
// campos, e cria formulários novos. Nada que já tem resposta é apagado: arquivar tira do formulário,
// mas as respostas antigas continuam no prontuário.
//
// Versões: a primeira mudança depois de alguém responder congela a estrutura daquela versão numa foto
// (`versoes_formulario`) e passa o modelo para a versão seguinte. Assim uma resposta antiga sai no
// relatório exatamente como foi preenchida. Mudanças antes de qualquer resposta não criam versão.
import { type Banco, emTransacao, uuidv7, valor } from '@psieasy/db';
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import {
  type CampoFormulario,
  campoDaLinha,
  idModelo,
  lerEstrutura,
  type OpcoesCampo,
  type TipoCampo,
} from './formularios';

export type ResumoModelo = {
  id: string;
  nome: string;
  tipo: string;
  padrao: boolean;
  arquivado: boolean;
  campos: number;
  /** Pacientes com resposta. */
  respostas: number;
};

export type CampoEditor = CampoFormulario & {
  arquivado: boolean;
  /** Quantas respostas têm valor neste campo (decide se pode excluir de vez ou trocar de tipo). */
  respostas: number;
};

export type SecaoEditor = {
  id: string;
  titulo: string;
  arquivada: boolean;
  campos: CampoEditor[];
};

export type ModeloEditor = {
  id: string;
  nome: string;
  tipo: string;
  padrao: boolean;
  versao: number;
  secoes: SecaoEditor[];
};

export type DadosCampo = {
  rotulo: string;
  ajuda: string | null;
  tipo: TipoCampo;
  opcoes: OpcoesCampo;
  alerta: string | null;
  sensivel: boolean;
  mostrarSe: string | null;
};

/** Onde cada tipo guarda a resposta: trocar de tipo só vale dentro do mesmo grupo se já há respostas. */
const GRUPO: Record<TipoCampo, string> = {
  texto_curto: 'texto',
  texto_longo: 'texto',
  escolha_unica: 'texto',
  sim_nao: 'sim',
  sim_nao_detalhe: 'sim',
  multipla_escolha: 'lista',
  data: 'data',
  numero: 'numero',
  escala: 'numero',
  lista_medicamentos: 'medicamentos',
  instrucao: 'nenhum',
};

export const mesmoGrupo = (a: TipoCampo, b: TipoCampo) => GRUPO[a] === GRUPO[b];

const PADRAO_NOMES = ['formularios.padrao.anamnese', 'formularios.padrao.historico'];

export function listarModelos(banco: Banco): ResumoModelo[] {
  // Os dois padrão existem sempre (num banco novo, nascem aqui).
  idModelo(banco, 'anamnese');
  idModelo(banco, 'historico');
  const padroes = new Set(
    banco
      .all<{ valor: string }>(
        `SELECT valor FROM configuracoes WHERE chave IN (?, ?) AND excluido_em IS NULL`,
        PADRAO_NOMES,
      )
      .map((c) => JSON.parse(c.valor) as string),
  );
  const linhas = banco.all<{
    id: string;
    nome: string;
    tipo: string;
    arquivado_em: string | null;
    campos: number;
    respostas: number;
  }>(
    `SELECT m.id, m.nome, m.tipo, m.arquivado_em,
            (SELECT count(*) FROM campos_formulario c
              WHERE c.modelo_id = m.id AND c.excluido_em IS NULL AND c.arquivado_em IS NULL
                AND c.tipo <> 'instrucao') AS campos,
            (SELECT count(DISTINCT r.paciente_id) FROM respostas_formulario r
              JOIN pacientes p ON p.id = r.paciente_id AND p.excluido_em IS NULL
              WHERE r.modelo_id = m.id AND r.excluido_em IS NULL) AS respostas
       FROM modelos_formulario m WHERE m.excluido_em IS NULL
      ORDER BY m.criado_em, m.id`,
  );
  const ordemPadrao = (id: string) =>
    padroes.has(id) ? (linhas.find((l) => l.id === id)?.tipo === 'anamnese' ? 0 : 1) : 2;
  return linhas
    .map((l) => ({
      id: l.id,
      nome: l.nome,
      tipo: l.tipo,
      padrao: padroes.has(l.id),
      arquivado: l.arquivado_em !== null,
      campos: Number(l.campos),
      respostas: Number(l.respostas),
    }))
    .sort((a, b) => ordemPadrao(a.id) - ordemPadrao(b.id));
}

export function obterModelo(banco: Banco, modeloId: string): ModeloEditor | null {
  const m = banco.all<{ id: string; nome: string; tipo: string; versao: number }>(
    'SELECT id, nome, tipo, versao FROM modelos_formulario WHERE id = ? AND excluido_em IS NULL',
    [modeloId],
  )[0];
  if (!m) return null;
  const padrao = listarModelos(banco).find((x) => x.id === modeloId)?.padrao ?? false;
  const respostas = new Map(
    banco
      .all<{ campo_id: string; n: number }>(
        `SELECT v.campo_id, count(*) AS n FROM valores_resposta v
           JOIN respostas_formulario r ON r.id = v.resposta_id AND r.excluido_em IS NULL
          WHERE r.modelo_id = ? AND v.excluido_em IS NULL
            AND (v.valor_texto IS NOT NULL OR v.valor_numero IS NOT NULL OR v.valor_bool IS NOT NULL
                 OR v.valor_data IS NOT NULL OR v.valor_json IS NOT NULL)
          GROUP BY v.campo_id`,
        [modeloId],
      )
      .map((r) => [r.campo_id, Number(r.n)]),
  );
  const secoes: SecaoEditor[] = banco
    .all<{ id: string; titulo: string; arquivado_em: string | null }>(
      `SELECT id, titulo, arquivado_em FROM secoes_formulario
        WHERE modelo_id = ? AND excluido_em IS NULL ORDER BY ordem, id`,
      [modeloId],
    )
    .map((s) => ({ id: s.id, titulo: s.titulo, arquivada: s.arquivado_em !== null, campos: [] }));
  const porId = new Map(secoes.map((s) => [s.id, s]));
  for (const l of banco.all<Parameters<typeof campoDaLinha>[0]>(
    `SELECT id, secao_id, NULL AS secao, NULL AS secao_arquivada, rotulo, ajuda, tipo, opcoes, alerta,
            sensivel, mostrar_se, chave_legado, arquivado_em
       FROM campos_formulario WHERE modelo_id = ? AND excluido_em IS NULL ORDER BY ordem, id`,
    [modeloId],
  )) {
    const secao = (l.secao_id ? porId.get(l.secao_id) : undefined) ?? secoes[0];
    secao?.campos.push({
      ...campoDaLinha(l),
      arquivado: l.arquivado_em !== null,
      respostas: respostas.get(l.id) ?? 0,
    });
  }
  return {
    id: m.id,
    nome: m.nome,
    tipo: m.tipo,
    padrao,
    versao: Number(m.versao),
    secoes,
  };
}

/** Antes de mudar a estrutura: se a versão atual já tem resposta, congela e abre a próxima. */
export function abrirNovaVersao(banco: Banco, modeloId: string, agora: string): void {
  const versao = Number(
    valor(banco, 'SELECT versao FROM modelos_formulario WHERE id = ?', [modeloId]) ?? 1,
  );
  const respondida =
    banco.all(
      `SELECT 1 FROM respostas_formulario
        WHERE modelo_id = ? AND versao_modelo = ? AND excluido_em IS NULL LIMIT 1`,
      [modeloId, versao],
    ).length > 0;
  if (!respondida) return;
  const estrutura = JSON.stringify({ secoes: lerEstrutura(banco, modeloId).secoes });
  banco.run(
    `INSERT INTO versoes_formulario (id, criado_em, atualizado_em, modelo_id, versao, estrutura)
     VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(modelo_id, versao) DO NOTHING`,
    [uuidv7(), agora, agora, modeloId, versao, estrutura],
  );
  banco.run('UPDATE modelos_formulario SET versao = ?, atualizado_em = ? WHERE id = ?', [
    versao + 1,
    agora,
    modeloId,
  ]);
}

/** Roda uma mudança de estrutura numa transação, abrindo versão nova quando precisa. */
function mudar<T>(banco: Banco, modeloId: string, agora: Date, fn: (iso: string) => T): T {
  const iso = agora.toISOString();
  return emTransacao(banco, () => {
    abrirNovaVersao(banco, modeloId, iso);
    banco.run('UPDATE modelos_formulario SET atualizado_em = ? WHERE id = ?', [iso, modeloId]);
    return fn(iso);
  });
}

const modeloDoCampo = (banco: Banco, campoId: string) => {
  const m = valor<string>(banco, 'SELECT modelo_id FROM campos_formulario WHERE id = ?', [campoId]);
  if (!m) throw new Error('Campo não encontrado.');
  return m;
};

const modeloDaSecao = (banco: Banco, secaoId: string) => {
  const m = valor<string>(banco, 'SELECT modelo_id FROM secoes_formulario WHERE id = ?', [secaoId]);
  if (!m) throw new Error('Seção não encontrada.');
  return m;
};

function exigirTexto(texto: string, mensagem: string): string {
  const t = texto.trim();
  if (!t) throw new Error(mensagem);
  return t;
}

/** Valida as opções do tipo e guarda só o que o tipo usa. */
function opcoesDoTipo(tipo: TipoCampo, o: OpcoesCampo): string | null {
  if (tipo === 'escolha_unica' || tipo === 'multipla_escolha') {
    const escolhas = [...new Set((o.escolhas ?? []).map((e) => e.trim()).filter(Boolean))];
    if (escolhas.length < 2) throw new Error('Escreva pelo menos duas opções.');
    return JSON.stringify({ escolhas });
  }
  if (tipo === 'escala') {
    const min = Math.round(o.min ?? 0);
    const max = Math.round(o.max ?? 10);
    if (!(max > min) || max - min > 20) throw new Error('A escala vai de um número a outro maior.');
    const r: OpcoesCampo = { min, max };
    if (o.rotuloMin?.trim()) r.rotuloMin = o.rotuloMin.trim();
    if (o.rotuloMax?.trim()) r.rotuloMax = o.rotuloMax.trim();
    return JSON.stringify(r);
  }
  return null;
}

export function criarModelo(banco: Banco, nome: string, agora = new Date()): string {
  const iso = agora.toISOString();
  const n = exigirTexto(nome, 'Dê um nome ao formulário.');
  const id = uuidv7();
  emTransacao(banco, () => {
    banco.run(
      `INSERT INTO modelos_formulario (id, criado_em, atualizado_em, nome, tipo, versao, padrao_psieasy)
       VALUES (?, ?, ?, ?, 'outro', 1, 0)`,
      [id, iso, iso, n],
    );
    banco.run(
      `INSERT INTO secoes_formulario (id, criado_em, atualizado_em, modelo_id, titulo, ordem)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [uuidv7(), iso, iso, id, 'Geral', generateKeyBetween(null, null)],
    );
  });
  return id;
}

export function renomearModelo(banco: Banco, id: string, nome: string, agora = new Date()): void {
  const n = exigirTexto(nome, 'Dê um nome ao formulário.');
  banco.run('UPDATE modelos_formulario SET nome = ?, atualizado_em = ? WHERE id = ?', [
    n,
    agora.toISOString(),
    id,
  ]);
}

/** Só os formulários criados pela psicóloga; os dois padrão ficam sempre. */
export function arquivarModelo(banco: Banco, id: string, arquivar: boolean, agora = new Date()) {
  if (listarModelos(banco).find((m) => m.id === id)?.padrao)
    throw new Error('A anamnese e o histórico padrão não podem ser arquivados.');
  const iso = agora.toISOString();
  banco.run('UPDATE modelos_formulario SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
    arquivar ? iso : null,
    iso,
    id,
  ]);
}

const ultimaOrdem = (banco: Banco, sql: string, params: string[]) =>
  valor<string>(banco, sql, params) ?? null;

export function criarSecao(banco: Banco, modeloId: string, titulo: string, agora = new Date()) {
  const t = exigirTexto(titulo, 'Dê um título à seção.');
  return mudar(banco, modeloId, agora, (iso) => {
    const fim = ultimaOrdem(
      banco,
      'SELECT max(ordem) FROM secoes_formulario WHERE modelo_id = ? AND excluido_em IS NULL',
      [modeloId],
    );
    const id = uuidv7();
    banco.run(
      `INSERT INTO secoes_formulario (id, criado_em, atualizado_em, modelo_id, titulo, ordem)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, iso, iso, modeloId, t, generateKeyBetween(fim, null)],
    );
    return id;
  });
}

export function renomearSecao(banco: Banco, id: string, titulo: string, agora = new Date()) {
  const t = exigirTexto(titulo, 'Dê um título à seção.');
  mudar(banco, modeloDaSecao(banco, id), agora, (iso) => {
    banco.run('UPDATE secoes_formulario SET titulo = ?, atualizado_em = ? WHERE id = ?', [
      t,
      iso,
      id,
    ]);
  });
}

export function arquivarSecao(banco: Banco, id: string, arquivar: boolean, agora = new Date()) {
  mudar(banco, modeloDaSecao(banco, id), agora, (iso) => {
    banco.run('UPDATE secoes_formulario SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
      arquivar ? iso : null,
      iso,
      id,
    ]);
  });
}

function validarCampo(banco: Banco, modeloId: string, d: DadosCampo, campoId?: string) {
  const rotulo = exigirTexto(d.rotulo, 'Escreva a pergunta.');
  const opcoes = opcoesDoTipo(d.tipo, d.opcoes);
  let mostrarSe: string | null = null;
  if (d.mostrarSe) {
    const alvo = banco.all<{ tipo: string; modelo_id: string }>(
      'SELECT tipo, modelo_id FROM campos_formulario WHERE id = ? AND excluido_em IS NULL',
      [d.mostrarSe],
    )[0];
    if (
      !alvo ||
      alvo.modelo_id !== modeloId ||
      d.mostrarSe === campoId ||
      (alvo.tipo !== 'sim_nao' && alvo.tipo !== 'sim_nao_detalhe')
    )
      throw new Error('A condição precisa ser uma pergunta de sim ou não deste formulário.');
    mostrarSe = JSON.stringify({ campo: d.mostrarSe, igual: true });
  }
  const alerta = d.tipo === 'instrucao' ? null : d.alerta?.trim().slice(0, 12) || null;
  return {
    rotulo,
    ajuda: d.ajuda?.trim() || null,
    opcoes,
    mostrarSe,
    alerta,
    sensivel: d.tipo !== 'instrucao' && d.sensivel ? 1 : 0,
  };
}

export function criarCampo(banco: Banco, secaoId: string, d: DadosCampo, agora = new Date()) {
  const modeloId = modeloDaSecao(banco, secaoId);
  const v = validarCampo(banco, modeloId, d);
  return mudar(banco, modeloId, agora, (iso) => {
    const fim = ultimaOrdem(
      banco,
      'SELECT max(ordem) FROM campos_formulario WHERE secao_id = ? AND excluido_em IS NULL',
      [secaoId],
    );
    const id = uuidv7();
    banco.run(
      `INSERT INTO campos_formulario
         (id, criado_em, atualizado_em, modelo_id, secao_id, rotulo, ajuda, tipo, opcoes, ordem,
          mostrar_se, alerta, sensivel)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        iso,
        iso,
        modeloId,
        secaoId,
        v.rotulo,
        v.ajuda,
        d.tipo,
        v.opcoes,
        generateKeyBetween(fim, null),
        v.mostrarSe,
        v.alerta,
        v.sensivel,
      ],
    );
    return id;
  });
}

const contarRespostas = (banco: Banco, campoId: string) =>
  Number(
    valor(
      banco,
      `SELECT count(*) FROM valores_resposta WHERE campo_id = ? AND excluido_em IS NULL
         AND (valor_texto IS NOT NULL OR valor_numero IS NOT NULL OR valor_bool IS NOT NULL
              OR valor_data IS NOT NULL OR valor_json IS NOT NULL)`,
      [campoId],
    ) ?? 0,
  );

export function editarCampo(banco: Banco, id: string, d: DadosCampo, agora = new Date()) {
  const modeloId = modeloDoCampo(banco, id);
  const atual = banco.all<{ tipo: TipoCampo }>('SELECT tipo FROM campos_formulario WHERE id = ?', [
    id,
  ])[0];
  if (atual && atual.tipo !== d.tipo && !mesmoGrupo(atual.tipo, d.tipo)) {
    if (contarRespostas(banco, id) > 0)
      throw new Error(
        'Esta pergunta já tem respostas; o tipo só muda para um parecido. Para outro tipo, arquive esta e crie uma nova.',
      );
  }
  if (atual && d.tipo !== 'sim_nao' && d.tipo !== 'sim_nao_detalhe') {
    const dependentes = Number(
      valor(
        banco,
        `SELECT count(*) FROM campos_formulario
          WHERE excluido_em IS NULL AND json_extract(mostrar_se, '$.campo') = ?`,
        [id],
      ) ?? 0,
    );
    if (dependentes > 0)
      throw new Error(
        'Outra pergunta aparece conforme esta; ela precisa continuar sendo sim ou não.',
      );
  }
  const v = validarCampo(banco, modeloId, d, id);
  mudar(banco, modeloId, agora, (iso) => {
    banco.run(
      `UPDATE campos_formulario SET rotulo = ?, ajuda = ?, tipo = ?, opcoes = ?, mostrar_se = ?,
              alerta = ?, sensivel = ?, atualizado_em = ? WHERE id = ?`,
      [v.rotulo, v.ajuda, d.tipo, v.opcoes, v.mostrarSe, v.alerta, v.sensivel, iso, id],
    );
  });
}

export function arquivarCampo(banco: Banco, id: string, arquivar: boolean, agora = new Date()) {
  mudar(banco, modeloDoCampo(banco, id), agora, (iso) => {
    banco.run('UPDATE campos_formulario SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
      arquivar ? iso : null,
      iso,
      id,
    ]);
  });
}

/**
 * Excluir de vez só a pergunta que nunca teve resposta e não veio do app antigo (essas o migrador
 * precisa achar sempre, para uma importação repetida não perder nada).
 */
export function excluirCampo(banco: Banco, id: string, agora = new Date()) {
  const c = banco.all<{ chave_legado: string | null }>(
    'SELECT chave_legado FROM campos_formulario WHERE id = ?',
    [id],
  )[0];
  if (!c) throw new Error('Campo não encontrado.');
  if (c.chave_legado) throw new Error('Perguntas do app antigo só podem ser arquivadas.');
  if (contarRespostas(banco, id) > 0)
    throw new Error('Esta pergunta já tem respostas; ela pode ser arquivada.');
  mudar(banco, modeloDoCampo(banco, id), agora, (iso) => {
    banco.run(
      `UPDATE campos_formulario SET mostrar_se = NULL, atualizado_em = ?
        WHERE excluido_em IS NULL AND json_extract(mostrar_se, '$.campo') = ?`,
      [iso, id],
    );
    banco.run('UPDATE campos_formulario SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
      iso,
      iso,
      id,
    ]);
  });
}

/**
 * Chave de ordem entre dois vizinhos. Se dois aparelhos puseram itens no mesmo lugar sem internet,
 * os vizinhos podem ter a mesma chave: aí a lista é renumerada (raro, e só desta lista).
 */
function ordemEntre(
  banco: Banco,
  tabela: 'campos_formulario' | 'secoes_formulario',
  lista: { id: string; ordem: string }[],
  indice: number,
  iso: string,
): string {
  const antes = lista[indice - 1]?.ordem ?? null;
  const depois = lista[indice]?.ordem ?? null;
  if (antes === null || depois === null || antes < depois) return generateKeyBetween(antes, depois);
  const novas = generateNKeysBetween(null, null, lista.length + 1);
  lista.forEach((item, i) => {
    banco.run(`UPDATE ${tabela} SET ordem = ?, atualizado_em = ? WHERE id = ?`, [
      novas[i < indice ? i : i + 1] as string,
      iso,
      item.id,
    ]);
  });
  return novas[indice] as string;
}

/** Índice de `antesDe` na lista (no fim, se for `null` ou não estiver nela). */
const posicao = (lista: { id: string }[], antesDe: string | null) => {
  const i = antesDe ? lista.findIndex((x) => x.id === antesDe) : -1;
  return i < 0 ? lista.length : i;
};

/** Põe o campo na seção `secaoId`, logo antes do campo `antesDe` (ou no fim). */
export function moverCampo(
  banco: Banco,
  id: string,
  secaoId: string,
  antesDe: string | null,
  agora = new Date(),
) {
  const modeloId = modeloDoCampo(banco, id);
  if (modeloDaSecao(banco, secaoId) !== modeloId) throw new Error('Seção de outro formulário.');
  mudar(banco, modeloId, agora, (iso) => {
    const outros = banco.all<{ id: string; ordem: string }>(
      `SELECT id, ordem FROM campos_formulario
        WHERE secao_id = ? AND id <> ? AND excluido_em IS NULL ORDER BY ordem, id`,
      [secaoId, id],
    );
    const ordem = ordemEntre(banco, 'campos_formulario', outros, posicao(outros, antesDe), iso);
    banco.run(
      'UPDATE campos_formulario SET secao_id = ?, ordem = ?, atualizado_em = ? WHERE id = ?',
      [secaoId, ordem, iso, id],
    );
  });
}

/** Põe a seção logo antes da seção `antesDe` (ou no fim). */
export function moverSecao(banco: Banco, id: string, antesDe: string | null, agora = new Date()) {
  const modeloId = modeloDaSecao(banco, id);
  mudar(banco, modeloId, agora, (iso) => {
    const outras = banco.all<{ id: string; ordem: string }>(
      `SELECT id, ordem FROM secoes_formulario
        WHERE modelo_id = ? AND id <> ? AND excluido_em IS NULL ORDER BY ordem, id`,
      [modeloId, id],
    );
    const ordem = ordemEntre(banco, 'secoes_formulario', outras, posicao(outras, antesDe), iso);
    banco.run('UPDATE secoes_formulario SET ordem = ?, atualizado_em = ? WHERE id = ?', [
      ordem,
      iso,
      id,
    ]);
  });
}
