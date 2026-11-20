// Registro de alterações campo a campo (ADR 0004 e 0009). O valor de cada campo sincronizado é o
// da alteração de maior carimbo; o registro guarda também quais versões o autor estava vendo
// ("bases"). Uma versão só deixa de ser "cabeça" quando alguém que a viu escreveu por cima.
// - Campos comuns (telefone, valor, situação): vence o maior carimbo.
// - Texto clínico: se dois aparelhos escreveram sem ver um ao outro, o campo fica com duas cabeças.
//   A linha mostra a mais recente, as duas continuam guardadas e a tela de conflitos avisa.
import {
  type Banco,
  emTransacao,
  identificador as q,
  uuidv7,
  type ValorSql,
  valor,
} from '@psixia/db';
import { colunasDaTabela, semCaptura } from './captura';
import { type Carimbo, horaDoCarimbo, lerCarimbo, proximoCarimbo } from './hlc';
import { ehSemRegistro } from './semRegistro';
import { CAMPOS_CLINICOS, TABELAS_SYNC } from './tabelas';

export type Alteracao = {
  hlc: Carimbo;
  tabela: string;
  registro: string;
  campo: string;
  /** JSON do valor. */
  valor: string | null;
  bases: Carimbo[];
  aparelho: string;
};

type LinhaFila = {
  seq: number;
  tabela: string;
  registro_id: string;
  campo: string;
  valor: string | null;
};

const cabecasDoCampo = (banco: Banco, tabela: string, registro: string, campo: string) =>
  banco
    .all<{ hlc: string }>(
      'SELECT hlc FROM alteracoes WHERE tabela = ? AND registro_id = ? AND campo = ? AND substituida = 0',
      [tabela, registro, campo],
    )
    .map((r) => r.hlc);

const marcarSubstituidas = (banco: Banco, hlcs: readonly string[]) => {
  if (hlcs.length === 0) return;
  banco.run(
    `UPDATE alteracoes SET substituida = 1 WHERE hlc IN (${hlcs.map(() => '?').join(', ')})`,
    hlcs,
  );
};

export const ultimoCarimbo = (banco: Banco) =>
  valor<string>(banco, 'SELECT max(hlc) FROM alteracoes') ?? null;

/**
 * Dá carimbo ao que está na fila (o que este aparelho acabou de gravar) e passa para o registro.
 * Várias gravações do mesmo campo antes do carimbo viram uma só, com o último valor.
 */
export function carimbar(banco: Banco, aparelho: string, agora: () => number = Date.now): number {
  const fila = banco.all<LinhaFila>(
    'SELECT seq, tabela, registro_id, campo, valor FROM alteracoes_fila ORDER BY seq',
  );
  if (fila.length === 0) return 0;
  const ultimas = new Map<string, LinhaFila>();
  for (const f of fila) {
    const k = JSON.stringify([f.tabela, f.registro_id, f.campo]);
    ultimas.delete(k);
    ultimas.set(k, f);
  }
  const maxSeq = (fila[fila.length - 1] as LinhaFila).seq;
  emTransacao(banco, () => {
    let hlc = ultimoCarimbo(banco);
    for (const f of ultimas.values()) {
      hlc = proximoCarimbo(hlc, agora(), aparelho);
      const bases = cabecasDoCampo(banco, f.tabela, f.registro_id, f.campo);
      banco.run(
        `INSERT INTO alteracoes (hlc, tabela, registro_id, campo, valor, bases, dispositivo_id)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [hlc, f.tabela, f.registro_id, f.campo, f.valor, JSON.stringify(bases), aparelho],
      );
      marcarSubstituidas(banco, bases);
    }
    banco.run('DELETE FROM alteracoes_fila WHERE seq <= ?', [maxSeq]);
  });
  return ultimas.size;
}

/** Uma alteração pendente, com a posição dela no registro (para marcar o pacote como enviado). */
export type Pendente = Alteracao & { linha: number };

/**
 * Alterações deste aparelho que ainda não foram para a nuvem, na ordem em que entraram no registro
 * (a de carimbo, para o que este aparelho gravou). A ordem sai do índice das pendentes e as linhas
 * vêm juntas no arquivo: depois de importar o banco antigo, o envio em pacotes não relê, reordena e
 * regrava as ~100 mil pendentes espalhadas a cada pacote (no navegador, dezenas de segundos cada).
 * Quem recebe aplica em qualquer ordem: vence o maior carimbo.
 */
export function pendentes(banco: Banco, aparelho: string, limite = 5000): Pendente[] {
  return banco
    .all<{
      linha: number;
      hlc: string;
      tabela: string;
      registro_id: string;
      campo: string;
      valor: string | null;
      bases: string;
    }>(
      `SELECT rowid AS linha, hlc, tabela, registro_id, campo, valor, bases FROM alteracoes
        WHERE dispositivo_id = ? AND enviada_em IS NULL ORDER BY rowid LIMIT ?`,
      [aparelho, limite],
    )
    .map((r) => ({
      linha: Number(r.linha),
      hlc: r.hlc,
      tabela: r.tabela,
      registro: r.registro_id,
      campo: r.campo,
      valor: r.valor,
      bases: JSON.parse(r.bases) as string[],
      aparelho,
    }));
}

/** Marca como enviadas as pendentes até a última do pacote (as de antes dela já estão nele). */
export function marcarPacoteEnviado(
  banco: Banco,
  aparelho: string,
  pacote: readonly Pendente[],
  quando: string,
) {
  const ultima = pacote.at(-1);
  if (!ultima) return;
  banco.run(
    'UPDATE alteracoes SET enviada_em = ? WHERE dispositivo_id = ? AND enviada_em IS NULL AND rowid <= ?',
    [quando, aparelho, ultima.linha],
  );
}

export function marcarEnviadas(banco: Banco, aparelho: string, ate: Carimbo, quando: string) {
  banco.run(
    'UPDATE alteracoes SET enviada_em = ? WHERE dispositivo_id = ? AND enviada_em IS NULL AND hlc <= ?',
    [quando, aparelho, ate],
  );
}

const ehErroDeRestricao = (erro: unknown) =>
  /constraint|NOT NULL|UNIQUE|CHECK/i.test(String((erro as Error)?.message ?? erro));

function hexParaBytes(hex: string): Uint8Array {
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return b;
}

export function decodificar(json: string | null): ValorSql {
  if (json === null) return null;
  const v = JSON.parse(json) as unknown;
  if (v === null) return null;
  if (typeof v === 'object' && '$b' in (v as object)) return hexParaBytes((v as { $b: string }).$b);
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' || typeof v === 'number') return v;
  return JSON.stringify(v);
}

const cacheColunas = new WeakMap<Banco, Map<string, Set<string>>>();
function colunas(banco: Banco, tabela: string): Set<string> {
  let porTabela = cacheColunas.get(banco);
  if (!porTabela) {
    porTabela = new Map();
    cacheColunas.set(banco, porTabela);
  }
  let c = porTabela.get(tabela);
  if (!c) {
    c = new Set(colunasDaTabela(banco, tabela));
    porTabela.set(tabela, c);
  }
  return c;
}

/**
 * Escreve na linha o valor vencedor de cada campo que tem registro. Se a linha ainda não existe
 * aqui, cria; se faltar algo obrigatório (a criação ainda não chegou), espera a próxima vez.
 */
export function materializar(banco: Banco, tabela: string, registro: string): void {
  const regra = TABELAS_SYNC[tabela];
  if (!regra) return;
  const existentes = colunas(banco, tabela);
  if (existentes.size === 0) return;
  const chave = regra.chave ?? ['id'];
  const valoresChave: ValorSql[] =
    chave.length === 1 ? [registro] : (JSON.parse(registro) as ValorSql[]);
  const vencedoras = banco
    .all<{ campo: string; valor: string | null }>(
      `SELECT a.campo, a.valor FROM alteracoes a
        WHERE a.tabela = ? AND a.registro_id = ?
          AND a.hlc = (SELECT max(b.hlc) FROM alteracoes b
                        WHERE b.tabela = a.tabela AND b.registro_id = a.registro_id AND b.campo = a.campo)`,
      [tabela, registro],
    )
    .filter((v) => existentes.has(v.campo) && v.campo !== 'id' && !chave.includes(v.campo));
  const onde = chave.map((c) => `${q(c)} = ?`).join(' AND ');
  const existe = banco.all(`SELECT 1 FROM ${q(tabela)} WHERE ${onde}`, valoresChave).length > 0;
  if (existe) {
    if (vencedoras.length === 0) return;
    banco.run(
      `UPDATE ${q(tabela)} SET ${vencedoras.map((v) => `${q(v.campo)} = ?`).join(', ')} WHERE ${onde}`,
      [...vencedoras.map((v) => decodificar(v.valor)), ...valoresChave],
    );
    return;
  }
  const nomes = [...chave, ...vencedoras.map((v) => v.campo)];
  const params = [...valoresChave, ...vencedoras.map((v) => decodificar(v.valor))];
  if (regra.chave) {
    nomes.unshift('id');
    params.unshift(uuidv7());
  }
  try {
    banco.run(
      `INSERT INTO ${q(tabela)} (${nomes.map(q).join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`,
      params,
    );
  } catch (erro) {
    if (!ehErroDeRestricao(erro)) throw erro;
  }
}

export type ResultadoAplicar = {
  novas: number;
  /** Carimbo recebido mais adiantado em relação à hora deste aparelho, em ms (0 se nenhum). */
  adiantamentoMs: number;
};

/**
 * Aplica alterações vindas de outros aparelhos, numa transação só. Repetir a mesma alteração não
 * muda nada. `depois` roda dentro da mesma transação (para gravar até onde já se leu da nuvem
 * junto com os dados, sem chance de um sem o outro).
 */
export function aplicarRemotas(
  banco: Banco,
  lista: readonly Alteracao[],
  depois?: () => void,
  agora: () => number = Date.now,
): ResultadoAplicar {
  const ordenadas = [...lista].sort((a, b) => (a.hlc < b.hlc ? -1 : a.hlc > b.hlc ? 1 : 0));
  let novas = 0;
  let adiantamentoMs = 0;
  // Uma linha pode chegar antes da linha que ela referencia (pacotes de aparelhos diferentes):
  // as chaves estrangeiras ficam desligadas só enquanto aplica.
  banco.exec('PRAGMA foreign_keys = OFF');
  try {
    emTransacao(banco, () =>
      semCaptura(banco, () => {
        const tocados = new Map<string, { tabela: string; registro: string }>();
        const recebidaEm = new Date(agora()).toISOString();
        for (const a of ordenadas) {
          if (valor(banco, 'SELECT 1 FROM alteracoes WHERE hlc = ?', [a.hlc])) continue;
          const doCampo = banco.all<{ hlc: string; bases: string }>(
            'SELECT hlc, bases FROM alteracoes WHERE tabela = ? AND registro_id = ? AND campo = ?',
            [a.tabela, a.registro, a.campo],
          );
          // O registro feito depois (importação, ver semRegistro.ts) nunca disputa com uma edição:
          // chegando por último, já vem substituído; chegando uma edição, ela o substitui.
          const substituida =
            doCampo.some((r) => (JSON.parse(r.bases) as string[]).includes(a.hlc)) ||
            (ehSemRegistro(a.hlc) && doCampo.some((r) => !ehSemRegistro(r.hlc)));
          banco.run(
            `INSERT INTO alteracoes (hlc, tabela, registro_id, campo, valor, bases, dispositivo_id, enviada_em, substituida)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              a.hlc,
              a.tabela,
              a.registro,
              a.campo,
              a.valor,
              JSON.stringify(a.bases),
              a.aparelho,
              recebidaEm,
              substituida ? 1 : 0,
            ],
          );
          const doCampoHlc = new Set(doCampo.map((r) => r.hlc));
          marcarSubstituidas(banco, [
            ...a.bases.filter((b) => doCampoHlc.has(b)),
            ...(ehSemRegistro(a.hlc)
              ? []
              : doCampo
                  .filter((r) => ehSemRegistro(r.hlc) && !a.bases.includes(r.hlc))
                  .map((r) => r.hlc)),
          ]);
          tocados.set(JSON.stringify([a.tabela, a.registro]), {
            tabela: a.tabela,
            registro: a.registro,
          });
          novas++;
          adiantamentoMs = Math.max(adiantamentoMs, lerCarimbo(a.hlc).ms - agora());
        }
        for (const t of tocados.values()) materializar(banco, t.tabela, t.registro);
        depois?.();
      }),
    );
  } finally {
    banco.exec('PRAGMA foreign_keys = ON');
  }
  return { novas, adiantamentoMs };
}

export type VersaoConflito = {
  hlc: Carimbo;
  valor: string | null;
  aparelho: string;
  /** Hora em que a versão foi escrita (relógio de quem escreveu). */
  em: string;
};

export type Conflito = {
  tabela: string;
  registro: string;
  campo: string;
  /** A mais recente primeiro (é a que está na tela). */
  versoes: VersaoConflito[];
};

/** Campos de texto clínico com mais de uma versão viva. */
/**
 * Os campos com mais de uma versão viva. Um campo de texto clínico por vez, pelo índice só das
 * versões vivas (`alteracoes_vivas`): antes, uma consulta só com todos os campos varria o registro
 * inteiro, e com o banco de um consultório de verdade isso travava o app meio segundo a cada
 * sincronização (cliente com agenda lenta, 20/11).
 */
function camposEmConflito(banco: Banco) {
  const chave = (g: { tabela: string; registro_id: string; campo: string }) =>
    `${g.tabela}\u0000${g.registro_id}\u0000${g.campo}`;
  return CAMPOS_CLINICOS.flatMap((c) =>
    banco.all<{ tabela: string; registro_id: string; campo: string }>(
      `SELECT tabela, registro_id, campo FROM alteracoes
        WHERE tabela = ? AND campo = ? AND substituida = 0
        GROUP BY registro_id HAVING count(*) > 1`,
      [c.tabela, c.campo],
    ),
  ).sort((a, b) => (chave(a) < chave(b) ? -1 : chave(a) > chave(b) ? 1 : 0));
}

/** Quantos conflitos há (sem ler as versões). */
export const contarConflitos = (banco: Banco): number => camposEmConflito(banco).length;

export function listarConflitos(banco: Banco): Conflito[] {
  const grupos = camposEmConflito(banco);
  return grupos.map((g) => ({
    tabela: g.tabela,
    registro: g.registro_id,
    campo: g.campo,
    versoes: banco
      .all<{ hlc: string; valor: string | null; dispositivo_id: string }>(
        `SELECT hlc, valor, dispositivo_id FROM alteracoes
          WHERE tabela = ? AND registro_id = ? AND campo = ? AND substituida = 0 ORDER BY hlc DESC`,
        [g.tabela, g.registro_id, g.campo],
      )
      .map((v) => ({
        hlc: v.hlc,
        valor: v.valor === null ? null : (decodificar(v.valor) as string | null),
        aparelho: v.dispositivo_id,
        em: horaDoCarimbo(v.hlc),
      })),
  }));
}

/**
 * A psicóloga escreveu a versão final de um texto em conflito: ela substitui TODAS as versões vivas
 * (mesmo que o texto final seja igual a uma delas) e o conflito some em todos os aparelhos.
 */
export function resolverConflito(
  banco: Banco,
  aparelho: string,
  c: { tabela: string; registro: string; campo: string },
  texto: string | null,
  agora: () => number = Date.now,
): void {
  carimbar(banco, aparelho, agora);
  emTransacao(banco, () => {
    banco.run(
      'INSERT INTO alteracoes_fila (tabela, registro_id, campo, valor) VALUES (?, ?, ?, ?)',
      [c.tabela, c.registro, c.campo, JSON.stringify(texto)],
    );
  });
  carimbar(banco, aparelho, agora);
  emTransacao(banco, () => semCaptura(banco, () => materializar(banco, c.tabela, c.registro)));
}
