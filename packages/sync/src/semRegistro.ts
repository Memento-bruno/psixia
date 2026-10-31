// Linhas que entraram no banco sem passar pelo registro de alterações: a importação da versão
// antiga e o banco de exemplo gravam sem captura (milhares de linhas de uma vez), e o que existia
// antes de ligar a sincronização também. Antes de 31/10 elas só iam no retrato, que serve a quem
// entra no consultório depois: o celular que já estava nele nunca as recebia (Bruno, 31/10).
//
// Aqui elas ganham registro. O carimbo de cada campo é fixo (hora zero, e no lugar do aparelho um
// resumo de tabela, linha e campo): dois aparelhos que registrem a mesma linha geram o mesmo
// carimbo, e quem recebe ignora o repetido. Hora zero perde para qualquer edição de verdade, e
// esse registro nunca conta como versão em conflito (ver `aplicarRemotas` e `carimbar`).
import { type Banco, emTransacao, identificador as q } from '@psieasy/db';
import { colunasDaTabela, expressaoDaChave, json } from './captura';
import { type Carimbo, formatarCarimbo } from './hlc';
import { TABELAS_SYNC } from './tabelas';

const PREFIXO = formatarCarimbo(0, 0, '');

/** Carimbo de um campo registrado depois (sem dono, igual em todos os aparelhos)? */
export const ehSemRegistro = (hlc: Carimbo) => hlc.startsWith(PREFIXO);

/** Resumo de 64 bits (dois FNV-1a de 32) em hexadecimal. */
function resumo(texto: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 15);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export const carimboSemRegistro = (tabela: string, registro: string, campo: string): Carimbo =>
  `${PREFIXO}r${resumo(`${tabela}\u0000${registro}\u0000${campo}`)}`;

/**
 * Dá registro a todo campo preenchido que ainda não tem nenhum, como alteração deste aparelho ainda
 * não enviada. `depois` roda na mesma transação. Devolve quantos campos registrou.
 */
export function registrarOQueFalta(banco: Banco, aparelho: string, depois?: () => void): number {
  let total = 0;
  emTransacao(banco, () => {
    for (const [tabela, regra] of Object.entries(TABELAS_SYNC)) {
      const colunas = colunasDaTabela(banco, tabela).filter((c) => c !== 'id');
      if (colunas.length === 0) continue;
      const comRegistro = new Set(
        banco
          .all<{ r: string; c: string }>(
            // Também o que está na fila: já vai ganhar carimbo de verdade.
            `SELECT registro_id AS r, campo AS c FROM alteracoes WHERE tabela = ?
             UNION SELECT registro_id, campo FROM alteracoes_fila WHERE tabela = ?`,
            [tabela, tabela],
          )
          .map((x) => `${x.r}\u0000${x.c}`),
      );
      const valores = colunas
        .map((c, i) => `CASE WHEN t.${q(c)} IS NULL THEN NULL ELSE ${json(c, 't')} END AS v${i}`)
        .join(', ');
      const fora = regra.local ? `WHERE NOT (${regra.local.replaceAll('NEW.', 't.')})` : '';
      const linhas = banco.all<Record<string, string | null>>(
        `SELECT ${expressaoDaChave(tabela, 't')} AS r, ${valores} FROM ${q(tabela)} t ${fora}`,
      );
      for (const linha of linhas) {
        const registro = String(linha.r);
        colunas.forEach((campo, i) => {
          const v = linha[`v${i}`];
          if (v === null || v === undefined || comRegistro.has(`${registro}\u0000${campo}`)) return;
          banco.run(
            `INSERT OR IGNORE INTO alteracoes (hlc, tabela, registro_id, campo, valor, bases, dispositivo_id)
             VALUES (?, ?, ?, ?, ?, '[]', ?)`,
            [carimboSemRegistro(tabela, registro, campo), tabela, registro, campo, v, aparelho],
          );
          total++;
        });
      }
    }
    depois?.();
  });
  return total;
}
