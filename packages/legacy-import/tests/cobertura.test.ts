// As 99 colunas do banco antigo têm destino, e cada destino existe no banco novo
// (mapa-banco-de-dados.md §11). Se alguém mudar o schema e uma coluna perder o destino, falha aqui.
import { schema } from '@psieasy/db';
import { COLUNAS_1_0_6_0, nomeColuna } from '@psieasy/legacy-fixtures';
import { getTableColumns, getTableName } from 'drizzle-orm';
import { SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { ANAMNESE_PADRAO, HISTORICO_PADRAO, MAPA_COLUNAS, SCHEMA_LEGADO_1_0_6_0 } from '../src';

const tabelasNovas = new Map(
  Object.values(schema as Record<string, unknown>)
    .filter((t): t is SQLiteTable => t instanceof SQLiteTable)
    .map((t) => [getTableName(t), Object.values(getTableColumns(t)).map((c) => c.name)]),
);

describe('cobertura das 99 colunas', () => {
  it('o mapa tem exatamente as colunas do banco 1.0.6.0, nem mais nem menos', () => {
    let total = 0;
    for (const [tabela, defs] of Object.entries(COLUNAS_1_0_6_0)) {
      const colunas = defs.map(nomeColuna);
      total += colunas.length;
      expect(Object.keys(MAPA_COLUNAS[tabela as keyof typeof MAPA_COLUNAS]), tabela).toEqual(
        colunas,
      );
      // O schema que o migrador conhece e o dos bancos de teste (cópias independentes) batem.
      for (const c of colunas)
        expect(SCHEMA_LEGADO_1_0_6_0[tabela as keyof typeof SCHEMA_LEGADO_1_0_6_0]).toMatch(
          new RegExp(`\\b${c}\\b`),
        );
    }
    expect(total).toBe(99);
  });

  it('todo destino "coluna" existe no banco novo', () => {
    for (const [tabela, colunas] of Object.entries(MAPA_COLUNAS)) {
      for (const [coluna, destino] of Object.entries(colunas)) {
        if (destino.para !== 'coluna') continue;
        expect(
          tabelasNovas.get(destino.tabela),
          `${tabela}.${coluna} → ${destino.tabela}`,
        ).toContain(destino.coluna);
      }
    }
  });

  it('todo destino "campo" existe no modelo padrão correspondente, e vice-versa', () => {
    const chaves = (m: typeof ANAMNESE_PADRAO) =>
      m.secoes.flatMap((s) => s.campos.map((c) => c.chave));
    const campos = (t: 'anamnese' | 'historico_medico') =>
      Object.entries(MAPA_COLUNAS[t])
        .filter(([, d]) => d.para === 'campo')
        .map(([c]) => c);
    expect(chaves(ANAMNESE_PADRAO).sort()).toEqual(campos('anamnese').sort());
    expect(chaves(HISTORICO_PADRAO).sort()).toEqual(campos('historico_medico').sort());
    expect(chaves(ANAMNESE_PADRAO)).toHaveLength(23);
    expect(chaves(HISTORICO_PADRAO)).toHaveLength(14);
  });

  it('só idade, primeira/última sessão (calculadas) e o id do profissional ficam sem coluna própria', () => {
    const semColuna = Object.entries(MAPA_COLUNAS).flatMap(([t, cols]) =>
      Object.entries(cols)
        .filter(([, d]) => d.para === 'derivado' || d.para === 'descartado')
        .map(([c]) => `${t}.${c}`),
    );
    expect(semColuna).toEqual([
      'pacientes.idade',
      'pacientes.data_primeira_sessao',
      'pacientes.data_ultima_sessao',
      'profissional_cadastrado.id',
    ]);
  });
});
