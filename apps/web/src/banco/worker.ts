// O banco do app mora aqui, num Web Worker: o acesso rápido ao armazenamento do navegador (OPFS)
// só existe em workers, e as contas pesadas (Argon2id, importação) não travam a tela.
//
// Dois arquivos no OPFS, pelo VFS "opfs-sahpool" do SQLite:
// - psieasy.db: o banco, cifrado com ChaCha20-Poly1305 pelo SQLite3MC (ADR 0002);
// - cofre.db: só o cofre de chaves (sal, parâmetros e a chave dos dados embrulhada pela senha).
import { hojeLocal } from '@psieasy/core';
import {
  abrirCofre,
  type Cofre,
  criarCofre,
  esquecer,
  hex,
  SenhaErrada,
  trocarSenha,
} from '@psieasy/crypto';
import {
  abrirBackup,
  BackupInvalido,
  lerCabecalhoBackup,
  montarBackup,
} from '@psieasy/crypto/backup';
import { aplicarMigracoes, type Banco, uuidv7, valor } from '@psieasy/db';
import { abrirCopiaSomenteLeitura, adaptarBancoWasm } from '@psieasy/db/wasm';
import {
  conferirCabecalho,
  ErroImportacao,
  formatarRelatorio,
  hashArquivo,
  importarLegado,
} from '@psieasy/legacy-import';
import { iniciarSqlite3mc, type Sqlite3Static } from '@psieasy/sqlite3mc';
import { bancoVazio, gravarExemplo, listarPacientes } from './consultas';
import { exportarPlanilha } from './exportar';
import { obterFormulario, salvarFormulario } from './formularios';
import { listarLixeira, restaurarDaLixeira } from './lixeira';
import {
  arquivarPaciente,
  criarPaciente,
  ErroValidacao,
  editarPaciente,
  obterPaciente,
} from './pacientes';
import { palavrasFrequentes, palavrasIgnoradas, salvarPalavrasIgnoradas } from './palavras';
import { importarPlanilhaPacientes } from './planilhaPacientes';
import {
  obterImagens,
  obterProfissional,
  registrarDocumento,
  removerImagem,
  salvarImagem,
  salvarProfissional,
} from './profissional';
import type { Mensagem, Pedidos, Retorno, Situacao, TipoPedido } from './protocolo';
import { lerRascunho, salvarRascunho } from './rascunhos';
import {
  arquivarSessoes,
  criarSessao,
  definirValor,
  editarSessao,
  marcarPagas,
  marcarPresenca,
} from './sessoes';

const POOL = 'psieasy';
const VFS_CIFRADO = `multipleciphers-${POOL}`;
const ARQUIVO_BANCO = '/psieasy.db';
const ARQUIVO_COFRE = '/cofre.db';
/** Banco temporário onde a restauração de um backup é ensaiada antes de trocar o de verdade. */
const ARQUIVO_ENSAIO = '/restaurando.db';

type Pool = Awaited<ReturnType<Sqlite3Static['installOpfsSAHPoolVfs']>>;

class ErroApp extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

let sqlite3: Sqlite3Static;
let pool: Pool;
let banco: Banco | null = null;
type BancoBruto = InstanceType<Sqlite3Static['oo1']['DB']>;
let bruto: BancoBruto | null = null;
/**
 * Cópia da chave dos dados enquanto o app está aberto, só para o backup (o SQLite3MC já a tem na
 * memória do mesmo jeito). Some ao bloquear.
 */
let chaveAberta: Uint8Array | null = null;

const pronto = (async () => {
  sqlite3 = await iniciarSqlite3mc();
  pool = await sqlite3.installOpfsSAHPoolVfs({ name: POOL, initialCapacity: 6 });
  const capi = sqlite3.capi as unknown as { sqlite3mc_vfs_create(vfs: string, p: number): number };
  const rc = capi.sqlite3mc_vfs_create(POOL, 0);
  if (rc !== 0) throw new Error(`sqlite3mc_vfs_create falhou com código ${rc}`);
})();

function lerCofre(): Cofre | null {
  if (!pool.getFileNames().includes(ARQUIVO_COFRE)) return null;
  const db = new sqlite3.oo1.DB({ filename: ARQUIVO_COFRE, flags: 'r', vfs: POOL });
  try {
    const json = db.selectValue('SELECT json FROM cofre WHERE id = 1');
    return typeof json === 'string' ? (JSON.parse(json) as Cofre) : null;
  } finally {
    db.close();
  }
}

function gravarCofre(cofre: Cofre): void {
  const db = new sqlite3.oo1.DB({ filename: ARQUIVO_COFRE, flags: 'c', vfs: POOL });
  try {
    db.exec('CREATE TABLE IF NOT EXISTS cofre (id INTEGER PRIMARY KEY, json TEXT NOT NULL)');
    db.exec({
      sql: 'INSERT INTO cofre (id, json) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json',
      bind: [JSON.stringify(cofre)],
    });
  } finally {
    db.close();
  }
}

/** Conexão com um arquivo cifrado do pool. Não apaga a chave: quem chama decide. */
function abrirConexaoCifrada(arquivo: string, chave: Uint8Array): BancoBruto {
  const db = new sqlite3.oo1.DB({ filename: arquivo, flags: 'c', vfs: VFS_CIFRADO });
  try {
    db.exec("PRAGMA cipher = 'chacha20'");
    db.exec(`PRAGMA hexkey = '${hex(chave)}'`);
    // A chave errada só aparece na primeira leitura: forçamos uma aqui.
    db.selectValue('SELECT count(*) FROM sqlite_schema');
    return db;
  } catch (erro) {
    db.close();
    throw erro;
  }
}

/** Abre (ou cria) o banco do app e aplica as migrações. A chave recebida é apagada. */
function abrirBancoCifrado(chave: Uint8Array, preparar?: (db: BancoBruto) => void): Banco {
  let db: BancoBruto;
  try {
    db = abrirConexaoCifrada(ARQUIVO_BANCO, chave);
    try {
      preparar?.(db);
    } catch (erro) {
      db.close();
      throw erro;
    }
    chaveAberta = chave.slice();
  } finally {
    esquecer(chave);
  }
  bruto = db;
  const b = adaptarBancoWasm(db);
  aplicarMigracoes(b);
  return b;
}

function fecharBanco(): void {
  banco?.close();
  banco = null;
  bruto = null;
  if (chaveAberta) esquecer(chaveAberta);
  chaveAberta = null;
}

/** Abre bytes de um banco SQLite numa cópia só em memória (nada vai para o disco). */
function abrirNaMemoria(bytes: Uint8Array): BancoBruto {
  const { capi, wasm } = sqlite3;
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  const ponteiro = wasm.allocFromTypedArray(bytes);
  const rc = capi.sqlite3_deserialize(
    db,
    'main',
    ponteiro,
    bytes.byteLength,
    bytes.byteLength,
    capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY,
  );
  if (rc !== 0) {
    db.close();
    throw new BackupInvalido('O banco dentro do backup não abre.');
  }
  return db;
}

/** Confere o banco de um backup antes de apagar qualquer coisa do aparelho. */
function conferirBancoDoBackup(bytes: Uint8Array): void {
  const db = abrirNaMemoria(bytes);
  try {
    if (db.selectValue('PRAGMA quick_check') !== 'ok') {
      throw new BackupInvalido('O banco dentro do backup está danificado.');
    }
    if (
      !db.selectValue("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'pacientes'")
    ) {
      throw new BackupInvalido('O backup não tem os dados do PsiEasy 2.');
    }
  } finally {
    db.close();
  }
}

/**
 * Copia o banco do backup (bytes decifrados, só na memória) para dentro de um banco cifrado vazio:
 * anexa a cópia sem cifra (`KEY ''`) na mesma conexão e recria tabelas, linhas, índices e a versão
 * do esquema numa transação só. (A API de backup do SQLite recusa copiar entre um banco cifrado e
 * outro sem cifra.)
 */
function preencherComBackup(destino: BancoBruto, bytes: Uint8Array): void {
  const { capi, wasm } = sqlite3;
  const nome = (n: string) => `"${n.replaceAll('"', '""')}"`;
  destino.exec("ATTACH ':memory:' AS orig KEY ''");
  try {
    const ponteiro = wasm.allocFromTypedArray(bytes);
    const rc = capi.sqlite3_deserialize(
      destino,
      'orig',
      ponteiro,
      bytes.byteLength,
      bytes.byteLength,
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_READONLY,
    );
    if (rc !== 0) throw new BackupInvalido('O banco dentro do backup não abre.');
    const objetos = destino.selectObjects(
      `SELECT type, name, sql FROM orig.sqlite_schema
        WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'
        ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END, rowid`,
    ) as { type: string; name: string; sql: string }[];
    const versao = Number(destino.selectValue('PRAGMA orig.user_version') ?? 0);
    destino.exec('BEGIN');
    try {
      for (const o of objetos) {
        destino.exec(o.sql);
        if (o.type === 'table') {
          destino.exec(`INSERT INTO main.${nome(o.name)} SELECT * FROM orig.${nome(o.name)}`);
        }
      }
      destino.exec(`PRAGMA main.user_version = ${versao}`);
      destino.exec('COMMIT');
    } catch (erro) {
      destino.exec('ROLLBACK');
      throw erro;
    }
  } finally {
    destino.exec('DETACH orig');
  }
}

const situacao = (): Situacao => (banco ? 'aberto' : lerCofre() ? 'bloqueado' : 'novo');

function aberto(): Banco {
  if (!banco) throw new ErroApp('bloqueado', 'O app está bloqueado. Digite a senha.');
  return banco;
}

const tratadores: {
  [T in TipoPedido]: (d: Pedidos[T]['pedido']) => Promise<Pedidos[T]['resposta']>;
} = {
  situacao: async () => situacao(),
  criar: async ({ senha }) => {
    if (lerCofre()) throw new ErroApp('ja_existe', 'Já existe um banco neste aparelho.');
    await pool.wipeFiles();
    const { cofre, chaveDados } = await criarCofre(senha);
    banco = abrirBancoCifrado(chaveDados);
    gravarCofre(cofre);
    return 'aberto';
  },
  desbloquear: async ({ senha }) => {
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    try {
      banco ??= abrirBancoCifrado(await abrirCofre(cofre, senha));
    } catch (erro) {
      if (erro instanceof SenhaErrada) throw new ErroApp('senha_errada', 'Senha errada.');
      throw erro;
    }
    return 'aberto';
  },
  bloquear: async () => {
    fecharBanco();
    return situacao();
  },
  trocarSenha: async ({ atual, nova }) => {
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    try {
      gravarCofre(await trocarSenha(cofre, atual, nova));
    } catch (erro) {
      if (erro instanceof SenhaErrada) throw new ErroApp('senha_errada', 'Senha atual errada.');
      throw erro;
    }
    return true;
  },
  vazio: async () => bancoVazio(aberto()),
  importarLegado: async ({ bytes, nome }) => {
    const destino = aberto();
    const dados = new Uint8Array(bytes);
    conferirCabecalho(dados);
    const origem = abrirCopiaSomenteLeitura(sqlite3, dados);
    try {
      const r = importarLegado(origem, destino, {
        arquivoHash: hashArquivo(dados),
        nomeArquivo: nome,
      });
      const criados = r.relatorio.registrosCriados;
      return {
        ok: r.relatorio.conferencia.ok,
        pacientes: criados.pacientes ?? 0,
        sessoes: criados.sessoes ?? 0,
        jaImportado: r.situacao === 'ja_importado',
        texto: formatarRelatorio(r.relatorio),
      };
    } finally {
      origem.close();
    }
  },
  gravarExemplo: async ({ pacientes }) => {
    gravarExemplo(aberto(), pacientes);
    return true;
  },
  listarPacientes: async () => listarPacientes(aberto()),
  exportarBackup: async () => {
    const b = aberto();
    const cofre = lerCofre();
    if (!cofre || !bruto || !chaveAberta) throw new ErroApp('bloqueado', 'O app está bloqueado.');
    const agora = new Date();
    // Bytes do banco já decifrados pelo SQLite3MC; o backup cifra tudo de novo com a mesma chave.
    const plano = sqlite3.capi.sqlite3_js_db_export(bruto);
    try {
      const arquivo = await montarBackup(cofre, chaveAberta, plano, agora);
      b.run(
        `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor)
           VALUES (?, ?, ?, 'backup.ultimo', ?)
           ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em`,
        [uuidv7(), agora.toISOString(), agora.toISOString(), JSON.stringify(agora.toISOString())],
      );
      return { bytes: arquivo.buffer as ArrayBuffer, criadoEm: agora.toISOString() };
    } finally {
      plano.fill(0);
    }
  },
  ultimoBackup: async () => {
    const v = valor<string>(
      aberto(),
      "SELECT valor FROM configuracoes WHERE chave = 'backup.ultimo' AND excluido_em IS NULL",
    );
    return v ? (JSON.parse(v) as string) : null;
  },
  lerBackup: async ({ bytes }) => ({
    criadoEm: lerCabecalhoBackup(new Uint8Array(bytes)).cabecalho.criadoEm,
  }),
  restaurarBackup: async ({ bytes, senha }) => {
    let aberto: Awaited<ReturnType<typeof abrirBackup>>;
    try {
      aberto = await abrirBackup(new Uint8Array(bytes), senha);
    } catch (erro) {
      if (erro instanceof SenhaErrada) {
        throw new ErroApp(
          'senha_errada',
          'Senha errada: use a senha de quando o backup foi feito.',
        );
      }
      throw erro;
    }
    const { banco: bytesBanco, chaveDados, cofre } = aberto;
    try {
      conferirBancoDoBackup(bytesBanco);
      // Ensaio num arquivo à parte: se algo der errado aqui, o aparelho continua como estava.
      if (pool.getFileNames().includes(ARQUIVO_ENSAIO)) pool.unlink(ARQUIVO_ENSAIO);
      const ensaio = abrirConexaoCifrada(ARQUIVO_ENSAIO, chaveDados);
      try {
        preencherComBackup(ensaio, bytesBanco);
      } finally {
        ensaio.close();
        pool.unlink(ARQUIVO_ENSAIO);
      }
      // Deu certo: agora troca o banco do aparelho pelo do backup.
      fecharBanco();
      if (pool.getFileNames().includes(ARQUIVO_BANCO)) pool.unlink(ARQUIVO_BANCO);
      banco = abrirBancoCifrado(chaveDados.slice(), (db) => preencherComBackup(db, bytesBanco));
      gravarCofre(cofre);
      return 'aberto';
    } finally {
      bytesBanco.fill(0);
      esquecer(chaveDados);
    }
  },
  obterPaciente: async ({ id }) => obterPaciente(aberto(), id),
  criarPaciente: async ({ dados }) => criarPaciente(aberto(), dados),
  editarPaciente: async ({ id, dados }) => {
    editarPaciente(aberto(), id, dados);
    return true;
  },
  arquivarPaciente: async ({ id }) => {
    arquivarPaciente(aberto(), id);
    return true;
  },
  criarSessao: async ({ pacienteId, dados }) => criarSessao(aberto(), pacienteId, dados),
  editarSessao: async ({ id, dados }) => {
    editarSessao(aberto(), id, dados);
    return true;
  },
  arquivarSessoes: async ({ ids }) => {
    arquivarSessoes(aberto(), ids);
    return true;
  },
  definirValor: async ({ ids, centavos }) => {
    definirValor(aberto(), ids, centavos);
    return true;
  },
  marcarPagas: async ({ ids, paga }) => {
    marcarPagas(aberto(), ids, paga);
    return true;
  },
  obterFormulario: async ({ pacienteId, tipo }) => obterFormulario(aberto(), pacienteId, tipo),
  salvarFormulario: async ({ pacienteId, tipo, valores }) => {
    salvarFormulario(aberto(), pacienteId, tipo, valores, new Date(), hojeLocal());
    return true;
  },
  palavrasFrequentes: async (filtro) => palavrasFrequentes(aberto(), filtro),
  palavrasIgnoradas: async () => palavrasIgnoradas(aberto()),
  salvarPalavrasIgnoradas: async ({ palavras }) => {
    salvarPalavrasIgnoradas(aberto(), palavras);
    return true;
  },
  exportarPlanilha: async ({ tipo, filtro }) => exportarPlanilha(aberto(), tipo, filtro),
  importarPlanilhaPacientes: async ({ texto }) => importarPlanilhaPacientes(aberto(), texto),
  marcarPresenca: async ({ ids, presenca }) => {
    marcarPresenca(aberto(), ids, presenca);
    return true;
  },
  listarLixeira: async () => listarLixeira(aberto()),
  restaurarDaLixeira: async (item) => {
    restaurarDaLixeira(aberto(), item);
    return true;
  },
  lerRascunho: async ({ nome }) => lerRascunho(aberto(), nome),
  salvarRascunho: async ({ nome, dados }) => {
    salvarRascunho(aberto(), nome, dados);
    return true;
  },
  obterProfissional: async () => obterProfissional(aberto()),
  salvarProfissional: async ({ dados }) => {
    salvarProfissional(aberto(), dados);
    return true;
  },
  obterImagens: async () => obterImagens(aberto()),
  salvarImagem: async ({ tipo, imagem }) => {
    await salvarImagem(aberto(), tipo, imagem);
    return true;
  },
  removerImagem: async ({ tipo }) => {
    removerImagem(aberto(), tipo);
    return true;
  },
  registrarDocumento: async ({ pacienteId, dados }) =>
    registrarDocumento(aberto(), pacienteId, dados),
};

self.onmessage = async (ev: MessageEvent<Mensagem>) => {
  const { id, tipo, dados } = ev.data;
  let retorno: Retorno;
  try {
    await pronto;
    const fn = tratadores[tipo] as (d: unknown) => Promise<unknown>;
    retorno = { id, ok: true, resultado: await fn(dados) };
  } catch (erro) {
    const mensagem = String((erro as Error)?.message ?? erro);
    if (erro instanceof BackupInvalido) {
      retorno = { id, ok: false, codigo: 'backup_invalido', mensagem };
    } else if (erro instanceof ErroValidacao) {
      retorno = { id, ok: false, codigo: 'invalido', mensagem, campos: erro.erros };
    } else {
      const codigo =
        erro instanceof ErroApp || erro instanceof ErroImportacao ? erro.codigo : 'erro_inesperado';
      retorno = { id, ok: false, codigo, mensagem };
    }
  }
  self.postMessage(retorno);
};
