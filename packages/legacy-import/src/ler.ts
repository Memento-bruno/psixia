// Leitura do banco antigo: confere se é mesmo um SQLite íntegro, descobre quais tabelas e colunas
// existem (bancos de versões antigas podem ser diferentes, mapa do banco §10) e lê as linhas.
import { type Banco, identificador, type Linha, type ValorSql, valor } from '@psixia/db';
import { MAPA_COLUNAS, TABELAS_LEGADAS, type TabelaLegada } from './legado';

export type CodigoErro =
  | 'nao_e_sqlite'
  | 'banco_corrompido'
  | 'nao_e_banco_antigo'
  | 'ja_importado_outro';

export class ErroImportacao extends Error {
  constructor(
    readonly codigo: CodigoErro,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroImportacao';
  }
}

const CABECALHO_SQLITE = 'SQLite format 3\0';

/** Recusa, antes de abrir, um arquivo que não é SQLite (ou que está cifrado). */
export function conferirCabecalho(bytes: Uint8Array): void {
  const cabecalho = new TextDecoder('latin1').decode(bytes.subarray(0, 16));
  if (bytes.byteLength < 512 || cabecalho !== CABECALHO_SQLITE) {
    throw new ErroImportacao(
      'nao_e_sqlite',
      'Este arquivo não é o banco da versão antiga (não é um arquivo SQLite). Nada foi alterado.',
    );
  }
}

export interface Inspecao {
  /** Tabelas do app antigo encontradas, com as colunas na ordem do arquivo. */
  tabelas: Partial<Record<TabelaLegada, string[]>>;
  tabelasFaltando: TabelaLegada[];
  colunasFaltando: Partial<Record<TabelaLegada, string[]>>;
  colunasExtras: Partial<Record<TabelaLegada, string[]>>;
  /** Tabelas que o app antigo não cria (guardadas só em `legado_linhas`). */
  tabelasExtras: string[];
  /** `sqlite_sequence`: maior id já usado em cada tabela com AUTOINCREMENT. */
  sequencias: Record<string, number>;
  versaoDetectada: string;
  userVersion: number;
}

/** Tabelas que o próprio app antigo só cria quando a tela é aberta (podem faltar sem problema). */
const OPCIONAIS = new Set<TabelaLegada>(['anamnese', 'profissional_cadastrado']);

export function inspecionar(banco: Banco): Inspecao {
  let integridade: string | undefined;
  try {
    integridade = String(valor(banco, 'PRAGMA integrity_check') ?? '');
  } catch (erro) {
    throw new ErroImportacao(
      'banco_corrompido',
      `O arquivo não abriu como banco SQLite (${(erro as Error).message}). Nada foi alterado.`,
    );
  }
  if (integridade !== 'ok') {
    throw new ErroImportacao(
      'banco_corrompido',
      'O banco está danificado (falhou na verificação de integridade do SQLite). Nada foi alterado.',
    );
  }
  const nomes = banco
    .all<{ name: string }>(
      "SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .map((t) => t.name);
  const conhecidas = new Set<string>(TABELAS_LEGADAS);
  const inspecao: Inspecao = {
    tabelas: {},
    tabelasFaltando: [],
    colunasFaltando: {},
    colunasExtras: {},
    tabelasExtras: nomes.filter((n) => !conhecidas.has(n)),
    sequencias: {},
    versaoDetectada: '',
    userVersion: Number(valor(banco, 'PRAGMA user_version') ?? 0),
  };
  if (!nomes.includes('pacientes')) {
    throw new ErroImportacao(
      'nao_e_banco_antigo',
      'Este banco não tem a tabela de pacientes da versão antiga. Confira se escolheu o minhaclinica.db.',
    );
  }
  for (const t of TABELAS_LEGADAS) {
    if (!nomes.includes(t)) {
      inspecao.tabelasFaltando.push(t);
      continue;
    }
    const colunas = banco
      .all<{ name: string }>(`PRAGMA table_info(${identificador(t)})`)
      .map((c) => c.name);
    inspecao.tabelas[t] = colunas;
    const esperadas = Object.keys(MAPA_COLUNAS[t]);
    const faltando = esperadas.filter((c) => !colunas.includes(c));
    const extras = colunas.filter((c) => !esperadas.includes(c));
    if (faltando.length) inspecao.colunasFaltando[t] = faltando;
    if (extras.length) inspecao.colunasExtras[t] = extras;
  }
  if (
    banco.all("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'sqlite_sequence'")
      .length
  ) {
    for (const s of banco.all<{ name: string; seq: number }>(
      'SELECT name, seq FROM sqlite_sequence',
    )) {
      inspecao.sequencias[s.name] = Number(s.seq);
    }
  }
  const identico =
    inspecao.tabelasFaltando.every((t) => OPCIONAIS.has(t) || t === 'eventos' || t === 'recibos') &&
    Object.keys(inspecao.colunasFaltando).length === 0 &&
    Object.keys(inspecao.colunasExtras).length === 0;
  inspecao.versaoDetectada = identico ? '1.0.6.0' : 'diferente da 1.0.6.0';
  return inspecao;
}

export interface LinhaLegada {
  /** Chave da linha no banco antigo (o `id`, ou `#rowid` quando o `id` falta ou se repete). */
  chave: string;
  dados: Linha;
}

/** Lê todas as linhas de uma tabela, em ordem estável. Colunas ausentes simplesmente não vêm. */
export function lerTabela(banco: Banco, tabela: string): LinhaLegada[] {
  const t = identificador(tabela);
  let linhas: Linha[];
  try {
    linhas = banco.all(`SELECT rowid AS "__rowid__", * FROM ${t} ORDER BY rowid`);
  } catch {
    linhas = banco.all(`SELECT * FROM ${t}`); // tabela WITHOUT ROWID (só em bancos modificados)
  }
  const vistas = new Set<string>();
  return linhas.map((l, i) => {
    const { __rowid__: rowid, ...dados } = l;
    const id = dados.id;
    let chave = id === null || id === undefined ? '' : String(id);
    if (chave === '' || vistas.has(chave)) chave = `#${String(rowid ?? i + 1)}`;
    vistas.add(chave);
    return { chave, dados };
  });
}

/** JSON da linha como estava (bytes viram base64, números grandes viram texto). */
export function linhaParaJson(dados: Linha): string {
  return JSON.stringify(dados, (_k, v: ValorSql) => {
    if (v instanceof Uint8Array) {
      let s = '';
      for (const b of v) s += String.fromCharCode(b);
      return { $base64: btoa(s) };
    }
    if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : String(v);
    return v;
  });
}
