// Testes de propriedade: milhares de bancos antigos aleatórios (todas as variações de versão), e
// para cada um a importação tem que guardar todas as linhas, manter o número de sessões e a soma
// dos valores de cada paciente, e não duplicar nada quando roda de novo.
import { valor } from '@psieasy/db';
import { bancoLegadoArb, VARIANTES } from '@psieasy/legacy-fixtures';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { importarLegado } from '../src';
import { hashDe, legado, novo } from './ajuda';

const RODADAS = Number(process.env.PSIEASY_RODADAS ?? 2000);

const bancoQualquer = fc
  .constantFrom(...VARIANTES)
  .chain((variante) => bancoLegadoArb({ variante }).map((dados) => ({ variante, dados })));

describe('propriedades da importação', () => {
  it(`em ${RODADAS} bancos aleatórios, nada some e nenhum valor muda`, () => {
    fc.assert(
      fc.property(bancoQualquer, ({ variante, dados }) => {
        const origem = legado(dados, variante);
        const destino = novo();
        const { relatorio } = importarLegado(origem, destino, { arquivoHash: hashDe('p') });

        // A conferência independente (SQL dos dois lados) bate.
        expect(relatorio.conferencia.verificacoes.filter((v) => !v.ok)).toEqual([]);

        // Toda linha de toda tabela antiga está em legado_linhas.
        const tabelas = origem
          .all<{ name: string }>(
            "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
          )
          .map((t) => t.name);
        for (const t of tabelas) {
          expect(
            valor(destino, 'SELECT count(*) FROM legado_linhas WHERE tabela = ?', [t]),
            t,
          ).toBe(valor(origem, `SELECT count(*) FROM "${t}"`));
        }

        // Por paciente: mesmo número de sessões e mesma soma em centavos, calculada aqui de um
        // terceiro jeito (a partir dos dados gerados, sem SQL).
        const esperado = new Map<string, { n: number; centavos: number }>();
        for (const s of dados.sessoes) {
          const codigo = String(s.paciente_id);
          const e = esperado.get(codigo) ?? { n: 0, centavos: 0 };
          e.n++;
          e.centavos += centavosDoGerador(s.valor);
          esperado.set(codigo, e);
        }
        const obtido = new Map(
          destino
            .all<{ codigo: string; n: number; centavos: number }>(
              `SELECT p.codigo, count(*) AS n, coalesce(sum(s.valor_centavos), 0) AS centavos
               FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id GROUP BY p.codigo`,
            )
            .map((l) => [l.codigo, { n: Number(l.n), centavos: Number(l.centavos) }]),
        );
        expect(obtido).toEqual(esperado);

        // Integridade do banco novo.
        expect(valor(destino, 'PRAGMA foreign_key_check')).toBeUndefined();

        // Rodar de novo não duplica nada.
        const antes = valor(destino, 'SELECT count(*) FROM legado_linhas');
        expect(importarLegado(origem, destino, { arquivoHash: hashDe('p') }).situacao).toBe(
          'ja_importado',
        );
        expect(valor(destino, 'SELECT count(*) FROM legado_linhas')).toBe(antes);
        origem.close();
        destino.close();
      }),
      { numRuns: RODADAS },
    );
  }, 600_000);
});

/** Os valores que o gerador produz, em centavos, escritos à mão (terceira fonte de verdade). */
function centavosDoGerador(v: unknown): number {
  const tabela: Record<string, number> = {
    '150,00': 15000,
    '120,5': 12050,
    '1.500,00': 150000,
    '80': 8000,
    '150.00': 15000,
    '0,99': 99,
    'R$ 150,00': 15000,
    '': 0,
  };
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Math.round(v * 100);
  const c = tabela[String(v)];
  if (c === undefined) throw new Error(`valor do gerador sem tabela: ${String(v)}`);
  return c;
}
