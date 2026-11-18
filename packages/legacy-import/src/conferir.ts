// Relatório de conferência (plano §9.2, passo 8). Recalcula tudo dos dois lados, direto em SQL,
// sem reaproveitar o código da importação: se a importação errar, a conferência não erra junto.
// Só contagens, totais e códigos de paciente; nunca nomes nem texto clínico.
import { type Banco, identificador, valor } from '@psixia/db';
import { ANAMNESE_PADRAO, HISTORICO_PADRAO } from './formularios';
import { TABELAS_LEGADAS, type TabelaLegada } from './legado';
import type { Inspecao } from './ler';

export interface Verificacao {
  /** Identificador estável (para testes e para a página do verificador). */
  id: string;
  descricao: string;
  antes: number;
  depois: number;
  ok: boolean;
}

export interface DiferencaPaciente {
  codigo: string;
  sessoesAntes: number;
  sessoesDepois: number;
  centavosAntes: number;
  centavosDepois: number;
}

export interface Conferencia {
  /** Verdadeiro só quando todas as verificações batem. */
  ok: boolean;
  verificacoes: Verificacao[];
  /** Pacientes cujo número de sessões ou soma dos valores mudou (deve ficar vazio). */
  pacientesComDiferenca: DiferencaPaciente[];
  pacientesConferidos: number;
  totais: {
    centavosAntes: number;
    centavosDepois: number;
    pagoAntes: number;
    pagoDepois: number;
  };
}

/**
 * Valor em centavos no banco antigo, em SQL: REAL direto; texto com vírgula no formato brasileiro
 * (ponto de milhar e vírgula decimal), ou no americano quando o ponto vem depois da vírgula
 * (`1,500.00`); texto com ponto como está. O `R$` sai em maiúscula ou minúscula.
 */
const CENTAVOS_LEGADO = (coluna: string) => {
  const semReal = `replace(replace(trim(${coluna}), 'R$', ''), 'r$', '')`;
  const real = `CAST(CASE
    WHEN typeof(${coluna}) = 'text' AND instr(${coluna}, ',') > 0
        AND instr(${coluna}, '.') > instr(${coluna}, ',')
      THEN replace(${semReal}, ',', '')
    WHEN typeof(${coluna}) = 'text' AND instr(${coluna}, ',') > 0
      THEN replace(replace(${semReal}, '.', ''), ',', '.')
    WHEN typeof(${coluna}) = 'text' THEN ${semReal}
    ELSE ${coluna} END AS REAL)`;
  return `(CASE WHEN ${real} < 0 THEN -1 ELSE 1 END * CAST(ROUND(abs(${real}) * 100 + 1e-6) AS INTEGER))`;
};

/** Os mesmos espaços que o `trim()` do JavaScript tira (o migrador usa ele). */
const ESPACOS =
  'char(9, 10, 11, 12, 13, 32, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)';

const naoVazio = (coluna: string) =>
  `(${coluna} IS NOT NULL AND trim(CAST(${coluna} AS TEXT), ${ESPACOS}) <> '')`;

/** Código do paciente sem os espaços das pontas, dos dois lados da conferência. */
const codigo = (expr: string) => `trim(CAST(${expr} AS TEXT), ${ESPACOS})`;

export function conferir(
  origem: Banco,
  destino: Banco,
  importacaoId: string,
  inspecao: Inspecao,
): Conferencia {
  const verificacoes: Verificacao[] = [];
  const verificar = (id: string, descricao: string, antes: number, depois: number) =>
    verificacoes.push({ id, descricao, antes, depois, ok: antes === depois });
  const tem = (t: TabelaLegada) => inspecao.tabelas[t] !== undefined;
  const temColuna = (t: TabelaLegada, c: string) => inspecao.tabelas[t]?.includes(c) ?? false;
  const contarLegado = (t: string) =>
    Number(valor(origem, `SELECT count(*) FROM ${identificador(t)}`) ?? 0);
  const n = (sql: string, params: (string | number)[] = []) =>
    Number(valor(destino, sql, params) ?? 0);
  const daImportacao = (tabela: string) =>
    `SELECT registro_id FROM legado_linhas WHERE importacao_id = '${importacaoId}' AND registro_tabela = '${tabela}'`;

  // 1. Nenhuma linha some: cada linha de cada tabela está guardada em legado_linhas.
  for (const t of [...TABELAS_LEGADAS.filter(tem), ...inspecao.tabelasExtras]) {
    verificar(
      `linhas_guardadas.${t}`,
      `Linhas de "${t}" guardadas como estavam`,
      contarLegado(t),
      n('SELECT count(*) FROM legado_linhas WHERE importacao_id = ? AND tabela = ?', [
        importacaoId,
        t,
      ]),
    );
  }

  // 2. Quantidades por tabela, antes e depois.
  const pares: [TabelaLegada, string, string][] = [
    ['pacientes', 'pacientes', 'Pacientes'],
    ['sessoes', 'sessoes', 'Sessões'],
    ['anamnese', 'respostas_formulario', 'Anamneses'],
    ['historico_medico', 'respostas_formulario', 'Históricos médicos'],
    ['eventos', 'agenda_eventos', 'Eventos da agenda'],
    ['recibos', 'documentos_emitidos', 'Recibos'],
    ['profissional_cadastrado', 'profissionais', 'Dados do profissional'],
  ];
  for (const [legada, nova, descricao] of pares) {
    if (!tem(legada)) continue;
    verificar(
      `quantidade.${legada}`,
      descricao,
      contarLegado(legada),
      n(
        `SELECT count(*) FROM ${nova} WHERE id IN (SELECT registro_id FROM legado_linhas WHERE importacao_id = ? AND tabela = ?)`,
        [importacaoId, legada],
      ),
    );
  }

  // 3. Sessões e dinheiro por paciente (pelo código do paciente no banco antigo: o paciente cujo
  // código já era de alguém no app novo ganha outro, e a linha original diz qual era).
  const pacientesComDiferenca: DiferencaPaciente[] = [];
  const totais = { centavosAntes: 0, centavosDepois: 0, pagoAntes: 0, pagoDepois: 0 };
  let pacientesConferidos = 0;
  if (tem('sessoes')) {
    const temValor = temColuna('sessoes', 'valor');
    const temPaga = temColuna('sessoes', 'paga');
    const antes = new Map<string, { sessoes: number; centavos: number; pago: number }>();
    for (const l of origem.all<{ codigo: string; sessoes: number; centavos: number; pago: number }>(
      `SELECT coalesce(${codigo('paciente_id')}, '') AS codigo, count(*) AS sessoes,
        ${temValor ? `coalesce(sum(${CENTAVOS_LEGADO('valor')}), 0)` : '0'} AS centavos,
        ${temValor && temPaga ? `coalesce(sum(CASE WHEN CAST(paga AS TEXT) IN ('1', '1.0') THEN ${CENTAVOS_LEGADO('valor')} END), 0)` : '0'} AS pago
       FROM sessoes GROUP BY 1`,
    )) {
      antes.set(l.codigo === '' ? '(sem código)' : l.codigo, {
        sessoes: Number(l.sessoes),
        centavos: Number(l.centavos),
        pago: Number(l.pago),
      });
    }
    const depois = new Map<string, { sessoes: number; centavos: number; pago: number }>();
    for (const l of destino.all<{
      codigo: string;
      sessoes: number;
      centavos: number;
      pago: number;
    }>(
      `SELECT coalesce(
          (SELECT CASE lp.tabela WHEN 'pacientes' THEN ${codigo("json_extract(lp.linha_json, '$.id')")}
                  ELSE coalesce(json_extract(lp.linha_json, '$.codigo'), '(sem código)') END
             FROM legado_linhas lp
            WHERE lp.registro_id = p.id AND lp.importacao_id = ? AND lp.registro_tabela = 'pacientes'
            LIMIT 1),
          p.codigo) AS codigo,
        count(*) AS sessoes, coalesce(sum(s.valor_centavos), 0) AS centavos,
        coalesce(sum(CASE WHEN s.paga = 1 THEN s.valor_centavos END), 0) AS pago
       FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
       WHERE s.id IN (${daImportacao('sessoes')}) GROUP BY 1`,
      [importacaoId],
    )) {
      depois.set(l.codigo, {
        sessoes: Number(l.sessoes),
        centavos: Number(l.centavos),
        pago: Number(l.pago),
      });
    }
    for (const codigo of new Set([...antes.keys(), ...depois.keys()])) {
      const a = antes.get(codigo) ?? { sessoes: 0, centavos: 0, pago: 0 };
      const d = depois.get(codigo) ?? { sessoes: 0, centavos: 0, pago: 0 };
      pacientesConferidos++;
      totais.centavosAntes += a.centavos;
      totais.centavosDepois += d.centavos;
      totais.pagoAntes += a.pago;
      totais.pagoDepois += d.pago;
      if (a.sessoes !== d.sessoes || a.centavos !== d.centavos || a.pago !== d.pago) {
        pacientesComDiferenca.push({
          codigo,
          sessoesAntes: a.sessoes,
          sessoesDepois: d.sessoes,
          centavosAntes: a.centavos,
          centavosDepois: d.centavos,
        });
      }
    }
    verificar(
      'financeiro.pacientes_batendo',
      'Pacientes com sessões e valores iguais antes e depois',
      pacientesConferidos,
      pacientesConferidos - pacientesComDiferenca.length,
    );
    verificar('financeiro.total', 'Total das sessões', totais.centavosAntes, totais.centavosDepois);
    verificar('financeiro.pago', 'Total pago', totais.pagoAntes, totais.pagoDepois);

    // Cada sessão no paciente certo: o código que a sessão cita no banco antigo é o do cadastro de
    // onde veio o paciente dela (pela linha original guardada, não pelo código gravado agora).
    if (tem('pacientes') && temColuna('sessoes', 'paciente_id')) {
      verificar(
        'sessoes.no_paciente_certo',
        'Sessões no paciente do cadastro',
        Number(
          valor(
            origem,
            `SELECT count(*) FROM sessoes WHERE ${codigo('paciente_id')} <> ''
               AND ${codigo('paciente_id')} IN (SELECT ${codigo('id')} FROM pacientes)`,
          ) ?? 0,
        ),
        n(
          `SELECT count(*) FROM sessoes s
             JOIN legado_linhas ls ON ls.registro_id = s.id AND ls.importacao_id = ?
                                  AND ls.tabela = 'sessoes'
             JOIN legado_linhas lp ON lp.registro_id = s.paciente_id AND lp.importacao_id = ?
                                  AND lp.tabela = 'pacientes'
            WHERE ${codigo("json_extract(ls.linha_json, '$.paciente_id')")} <> ''
              AND ${codigo("json_extract(ls.linha_json, '$.paciente_id')")}
                = ${codigo("json_extract(lp.linha_json, '$.id')")}`,
          [importacaoId, importacaoId],
        ),
      );
    }

    // Os textos das sessões: cada célula preenchida virou texto na sessão (como nos formulários).
    for (const [legada, nova, descricao] of [
      ['objetivo', 'objetivo', 'Objetivos das sessões'],
      ['descricao', 'evolucao', 'Evoluções das sessões'],
      ['observacoes', 'observacoes', 'Observações das sessões'],
    ] as const) {
      if (!temColuna('sessoes', legada)) continue;
      verificar(
        `textos.sessoes.${legada}`,
        descricao,
        Number(
          valor(origem, `SELECT count(*) FROM sessoes WHERE ${naoVazio(identificador(legada))}`) ??
            0,
        ),
        n(
          `SELECT count(*) FROM sessoes WHERE id IN (${daImportacao('sessoes')}) AND ${naoVazio(nova)}`,
        ),
      );
    }

    if (temColuna('sessoes', 'presenca')) {
      for (const [id, legado, novo, descricao] of [
        ['presenca.presente', "('1', '1.0')", 'presente', 'Sessões com presença'],
        ['presenca.falta', "('0', '0.0')", 'falta', 'Faltas'],
      ] as const) {
        verificar(
          id,
          descricao,
          Number(
            valor(
              origem,
              `SELECT count(*) FROM sessoes WHERE trim(CAST(presenca AS TEXT)) IN ${legado}`,
            ) ?? 0,
          ),
          n(
            `SELECT count(*) FROM sessoes WHERE presenca = ? AND id IN (${daImportacao('sessoes')})`,
            [novo],
          ),
        );
      }
    }
  }

  // 4. Respostas da anamnese e do histórico: cada célula preenchida virou uma resposta.
  for (const [tabela, modelo] of [
    ['anamnese', ANAMNESE_PADRAO],
    ['historico_medico', HISTORICO_PADRAO],
  ] as const) {
    if (!tem(tabela)) continue;
    for (const secao of modelo.secoes) {
      for (const c of secao.campos) {
        if (!temColuna(tabela, c.chave)) continue;
        verificar(
          `respostas.${tabela}.${c.chave}`,
          `Respostas de "${c.rotulo}"`,
          Number(
            valor(
              origem,
              `SELECT count(*) FROM ${tabela} WHERE ${naoVazio(identificador(c.chave))}`,
            ) ?? 0,
          ),
          n(
            `SELECT count(*) FROM valores_resposta v JOIN campos_formulario c ON c.id = v.campo_id
             WHERE c.chave_legado = ? AND v.resposta_id IN (SELECT registro_id FROM legado_linhas WHERE importacao_id = ? AND tabela = ?)`,
            [c.chave, importacaoId, tabela],
          ),
        );
      }
    }
  }

  return {
    ok: verificacoes.every((v) => v.ok),
    verificacoes,
    pacientesComDiferenca,
    pacientesConferidos,
    totais,
  };
}
