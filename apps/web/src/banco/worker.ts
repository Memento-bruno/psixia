// O banco do app mora aqui, num Web Worker: o acesso rápido ao armazenamento do navegador (OPFS)
// só existe em workers, e as contas pesadas (Argon2id, importação) não travam a tela.
//
// Dois arquivos no OPFS, pelo VFS "opfs-sahpool" do SQLite:
// - psieasy.db: o banco, cifrado com ChaCha20-Poly1305 pelo SQLite3MC (ADR 0002);
// - cofre.db: só o cofre de chaves (sal, parâmetros e a chave dos dados embrulhada pela senha).
import {
  abrirCofre,
  type Cofre,
  criarCofre,
  esquecer,
  hex,
  SenhaErrada,
  trocarSenha,
} from '@psieasy/crypto';
import { aplicarMigracoes, type Banco } from '@psieasy/db';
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
import {
  arquivarPaciente,
  criarPaciente,
  ErroValidacao,
  editarPaciente,
  obterPaciente,
} from './pacientes';
import {
  obterImagens,
  obterProfissional,
  registrarDocumento,
  removerImagem,
  salvarImagem,
  salvarProfissional,
} from './profissional';
import type { Mensagem, Pedidos, Retorno, Situacao, TipoPedido } from './protocolo';
import { arquivarSessoes, criarSessao, editarSessao, marcarPagas } from './sessoes';

const POOL = 'psieasy';
const VFS_CIFRADO = `multipleciphers-${POOL}`;
const ARQUIVO_BANCO = '/psieasy.db';
const ARQUIVO_COFRE = '/cofre.db';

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

function abrirBancoCifrado(chave: Uint8Array): Banco {
  const db = new sqlite3.oo1.DB({ filename: ARQUIVO_BANCO, flags: 'c', vfs: VFS_CIFRADO });
  try {
    db.exec("PRAGMA cipher = 'chacha20'");
    db.exec(`PRAGMA hexkey = '${hex(chave)}'`);
    // A chave errada só aparece na primeira leitura: forçamos uma aqui.
    db.selectValue('SELECT count(*) FROM sqlite_schema');
  } catch (erro) {
    db.close();
    throw erro;
  } finally {
    esquecer(chave);
  }
  const b = adaptarBancoWasm(db);
  aplicarMigracoes(b);
  return b;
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
    banco?.close();
    banco = null;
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
  marcarPagas: async ({ ids, paga }) => {
    marcarPagas(aberto(), ids, paga);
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
    if (erro instanceof ErroValidacao) {
      retorno = { id, ok: false, codigo: 'invalido', mensagem, campos: erro.erros };
    } else {
      const codigo =
        erro instanceof ErroApp || erro instanceof ErroImportacao ? erro.codigo : 'erro_inesperado';
      retorno = { id, ok: false, codigo, mensagem };
    }
  }
  self.postMessage(retorno);
};
