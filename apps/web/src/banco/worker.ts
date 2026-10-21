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
  cofreDaChave,
  criarCofre,
  esquecer,
  hex,
  novaSenhaParaChave,
  SenhaErrada,
  trocarSenha,
} from '@psieasy/crypto';
import {
  abrirBackup,
  abrirBackupComChave,
  BackupInvalido,
  lerCabecalhoBackup,
  montarBackup,
} from '@psieasy/crypto/backup';
import { chaveDaPasskey, desembrulhar, EmbrulhoErrado, embrulhar } from '@psieasy/crypto/embrulho';
import { chaveDoKit, KitInvalido, novoKit } from '@psieasy/crypto/kit';
import {
  ArquivoErrado,
  abrirResposta,
  copiaParaMestra,
  idDaMestra,
  montarPedido,
} from '@psieasy/crypto/mestra';
import { SENHA_MINIMA } from '@psieasy/crypto/regras';
import { aplicarMigracoes, type Banco, emTransacao, uuidv7, valor } from '@psieasy/db';
import { abrirCopiaSomenteLeitura, adaptarBancoWasm } from '@psieasy/db/wasm';
import {
  ANAMNESE_PADRAO,
  conferirCabecalho,
  ErroImportacao,
  formatarRelatorio,
  garantirModelo,
  HISTORICO_PADRAO,
  hashArquivo,
  importarLegado,
} from '@psieasy/legacy-import';
import { iniciarSqlite3mc, type Sqlite3Static } from '@psieasy/sqlite3mc';
import {
  baixarConsultorio,
  carimbar,
  chaveDaSincronizacao,
  chaveDoKitGuardada,
  cofreAutentico,
  cofreConhecido,
  configurarAparelhoNovo,
  ErroSync,
  esquecerSincronizacao,
  GoogleDrive,
  guardarChaveDoKit,
  identidadeDoAparelho,
  instalarCaptura,
  NuvemSemAcesso,
  OneDrive,
  type PastaRemota,
  pedirCofreNovo,
  resolverConflito,
  Sincronizador,
  semCaptura,
  senhaAlinhada,
  senhaTrocadaEmOutroAparelho,
} from '@psieasy/sync';
import { CHAVE_MESTRA_PUBLICA } from '../chave-mestra';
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
import { conflitosComContexto, situacaoSync } from './sincronia';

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
/** A cópia para a chave mestra do suporte já foi conferida desde que o banco abriu. */
let mestraConferida = false;
/** Chave do kit que está na tela e ainda não foi conferida pelo usuário. */
let kitNaTela: Uint8Array | null = null;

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
  instalarCaptura(b);
  return b;
}

function fecharBanco(): void {
  banco?.close();
  banco = null;
  bruto = null;
  if (chaveAberta) esquecer(chaveAberta);
  chaveAberta = null;
  mestraConferida = false;
}

const MESTRA_DESLIGADA = 'recuperacao.suporte';

/** A psicóloga desligou a recuperação pelo suporte (vale para todos os aparelhos: sincroniza). */
function mestraDesligada(b: Banco): boolean {
  return (
    valor<string>(b, 'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL', [
      MESTRA_DESLIGADA,
    ]) === 'false'
  );
}

/**
 * Com o banco aberto, deixa o cofre deste aparelho de acordo: com a cópia da chave dos dados para a
 * chave mestra do suporte (refeita se a chave mestra mudar), ou sem ela se a psicóloga desligou.
 */
async function garantirCopiaMestra(): Promise<void> {
  if (mestraConferida || !CHAVE_MESTRA_PUBLICA || !chaveAberta || !banco) return;
  const cofre = lerCofre();
  if (!cofre) return;
  if (mestraDesligada(banco)) {
    if (cofre.mestra) {
      const { mestra: _, ...sem } = cofre;
      gravarCofre(sem);
    }
  } else if (cofre.mestra?.id !== idDaMestra(CHAVE_MESTRA_PUBLICA)) {
    gravarCofre({ ...cofre, mestra: await copiaParaMestra(CHAVE_MESTRA_PUBLICA, chaveAberta) });
  }
  mestraConferida = true;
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

/**
 * O banco inteiro, sem cifra e sem o estado deste aparelho (identidade, chaves, até onde leu da
 * nuvem), para o retrato que vai cifrado à nuvem.
 */
function exportarRetrato(): Uint8Array {
  if (!bruto) throw new ErroApp('bloqueado', 'O app está bloqueado.');
  const { capi, wasm } = sqlite3;
  const plano = capi.sqlite3_js_db_export(bruto);
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  try {
    const ponteiro = wasm.allocFromTypedArray(plano);
    const rc = capi.sqlite3_deserialize(
      db,
      'main',
      ponteiro,
      plano.byteLength,
      plano.byteLength,
      capi.SQLITE_DESERIALIZE_FREEONCLOSE | capi.SQLITE_DESERIALIZE_RESIZEABLE,
    );
    if (rc !== 0) throw new Error(`sqlite3_deserialize falhou com código ${rc}`);
    db.exec('DELETE FROM sync_local; DELETE FROM alteracoes_fila');
    return capi.sqlite3_js_db_export(db);
  } finally {
    db.close();
    plano.fill(0);
  }
}

function pastaDaNuvem(provedor: 'google' | 'microsoft', token: string): PastaRemota {
  return provedor === 'google' ? new GoogleDrive(token) : new OneDrive(token);
}

function sincronizador(pasta: PastaRemota): Sincronizador {
  return new Sincronizador({ banco: aberto(), pasta, exportarRetrato });
}

/** Uma rodada por vez, mesmo que a tela peça de novo enquanto a anterior não terminou. */
let rodadaEmAndamento: ReturnType<Sincronizador['sincronizar']> | null = null;

/** Depois de cada pedido: o que mudou ganha carimbo (ou some, se este aparelho não sincroniza). */
function carimbarDepois(): void {
  if (!banco) return;
  const eu = identidadeDoAparelho(banco);
  if (eu) carimbar(banco, eu.id);
  else banco.run('DELETE FROM alteracoes_fila');
}

/**
 * O kit passa a abrir este aparelho: pela chave do consultório se ele sincroniza (o mesmo kit vale
 * em todos os aparelhos e na nuvem), senão direto pela chave dos dados.
 */
async function prenderKitAoCofre(kit: { chave?: Uint8Array; embrulhoDaNuvem?: string }) {
  const b = aberto();
  const cofre = lerCofre();
  if (!cofre || !chaveAberta) throw new ErroApp('bloqueado', 'O app está bloqueado.');
  const consultorio = chaveDaSincronizacao(b);
  const criadoEm = new Date().toISOString();
  let novo: Cofre;
  if (consultorio) {
    const embrulho = kit.embrulhoDaNuvem ?? (await embrulhar(consultorio, kit.chave as Uint8Array));
    novo = {
      ...cofre,
      kit: { via: 'consultorio', chaveEmbrulhada: embrulho, criadoEm },
      consultorio: await embrulhar(chaveAberta, consultorio),
    };
    if (!kit.embrulhoDaNuvem) pedirCofreNovo(b, { kit: embrulho });
    esquecer(consultorio);
  } else {
    const { consultorio: _, ...resto } = cofre;
    novo = {
      ...resto,
      kit: {
        via: 'dados',
        chaveEmbrulhada: await embrulhar(chaveAberta, kit.chave as Uint8Array),
        criadoEm,
      },
    };
  }
  gravarCofre(novo);
}

/** Um kit feito em outro aparelho chegou pela nuvem: passa a valer aqui também. */
async function adotarKitDaNuvem(): Promise<void> {
  const b = aberto();
  const daNuvem = cofreConhecido(b)?.kit;
  if (!daNuvem || lerCofre()?.kit?.chaveEmbrulhada === daNuvem) return;
  // A chave do kit antigo deste aparelho não vale mais.
  b.run("DELETE FROM sync_local WHERE chave = 'kit.chave'");
  await prenderKitAoCofre({ embrulhoDaNuvem: daNuvem });
}

/** Com a sincronização ligada, a senha nova vai também para o cofre da nuvem. */
async function levarSenhaParaNuvem(senha: string): Promise<void> {
  if (!banco) return;
  const consultorio = chaveDaSincronizacao(banco);
  if (!consultorio) return;
  try {
    pedirCofreNovo(banco, { senha: await cofreDaChave(consultorio, senha) });
  } finally {
    esquecer(consultorio);
  }
}

function erroDoKit(erro: unknown): never {
  if (erro instanceof KitInvalido) throw new ErroApp('kit_invalido', erro.message);
  if (erro instanceof EmbrulhoErrado) {
    throw new ErroApp(
      'kit_errado',
      'Estas palavras são de outro kit. Use o kit mais recente deste consultório.',
    );
  }
  throw erro;
}

function conferirSenhaNova(senha: string): void {
  if ([...senha].length < SENHA_MINIMA) {
    throw new ErroApp(
      'senha_curta',
      `A senha nova precisa ter pelo menos ${SENHA_MINIMA} caracteres.`,
    );
  }
}

/** Abre a resposta do suporte com a senha provisória. */
async function chaveDoSuporte(texto: string, senha: string): Promise<Uint8Array> {
  try {
    return await abrirResposta(texto, senha);
  } catch (erro) {
    if (erro instanceof ArquivoErrado) throw new ErroApp('arquivo_errado', erro.message);
    if (erro instanceof SenhaErrada) {
      throw new ErroApp('senha_errada', 'Senha provisória errada. Confira com o suporte.');
    }
    throw erro;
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
    await levarSenhaParaNuvem(nova);
    return true;
  },
  mestraSituacao: async () => ({
    disponivel: !!CHAVE_MESTRA_PUBLICA,
    ligada: banco ? !mestraDesligada(banco) : !!lerCofre()?.mestra,
    copia: !!lerCofre()?.mestra,
  }),
  definirMestra: async ({ ligada }) => {
    const b = aberto();
    const agora = new Date().toISOString();
    b.run(
      `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
           excluido_em = NULL`,
      [uuidv7(), agora, agora, MESTRA_DESLIGADA, JSON.stringify(ligada)],
    );
    mestraConferida = false;
    return true;
  },
  pedidoDeRecuperacao: async ({ bytes }) => {
    const cofre = bytes ? lerCabecalhoBackup(new Uint8Array(bytes)).cabecalho.cofre : lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    if (!cofre.mestra) {
      throw new ErroApp(
        'sem_mestra',
        'A recuperação pelo suporte não estava ligada. Só o kit de recuperação abre estes dados.',
      );
    }
    return montarPedido(cofre.mestra);
  },
  destravarComArquivo: async ({ texto, senha, nova }) => {
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    conferirSenhaNova(nova);
    const chave = await chaveDoSuporte(texto, senha);
    const novo = await novaSenhaParaChave(cofre, chave, nova);
    fecharBanco();
    try {
      banco = abrirBancoCifrado(chave);
    } catch {
      throw new ErroApp(
        'arquivo_errado',
        'Este arquivo de recuperação é de outro aparelho ou de um backup. Peça ao suporte o deste aparelho.',
      );
    }
    gravarCofre(novo);
    await levarSenhaParaNuvem(nova);
    return 'aberto';
  },
  passkeys: async () =>
    (lerCofre()?.passkeys ?? []).map(({ id, sal, criadoEm }) => ({ id, sal, criadoEm })),
  ligarPasskey: async ({ id, sal, prf }) => {
    aberto();
    const cofre = lerCofre();
    if (!cofre || !chaveAberta) throw new ErroApp('bloqueado', 'O app está bloqueado.');
    const chave = await chaveDaPasskey(new Uint8Array(prf));
    const chaveEmbrulhada = await embrulhar(chaveAberta, chave);
    esquecer(chave);
    // Uma passkey por aparelho: a nova substitui a anterior.
    gravarCofre({
      ...cofre,
      passkeys: [{ id, sal, chaveEmbrulhada, criadoEm: new Date().toISOString() }],
    });
    return true;
  },
  desligarPasskey: async () => {
    aberto();
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    const { passkeys: _, ...resto } = cofre;
    gravarCofre(resto);
    return true;
  },
  desbloquearComPasskey: async ({ id, prf }) => {
    const cofre = lerCofre();
    const passkey = cofre?.passkeys?.find((p) => p.id === id);
    if (!passkey) {
      throw new ErroApp('passkey_desconhecida', 'Esta digital não está ligada neste aparelho.');
    }
    const chave = await chaveDaPasskey(new Uint8Array(prf));
    try {
      banco ??= abrirBancoCifrado(await desembrulhar(passkey.chaveEmbrulhada, chave));
    } catch (erro) {
      if (erro instanceof EmbrulhoErrado) {
        throw new ErroApp('passkey_errada', 'Não deu para abrir com a digital. Use a senha.');
      }
      throw erro;
    } finally {
      esquecer(chave);
    }
    return 'aberto';
  },
  seguranca: async () => {
    const b = aberto();
    const kit = lerCofre()?.kit;
    const daNuvem = cofreConhecido(b);
    const sincroniza = !!identidadeDoAparelho(b);
    return {
      kitCriadoEm: kit?.criadoEm ?? null,
      // Com a sincronização ligada, o kit precisa abrir também a chave do consultório.
      kitValeNaNuvem:
        !sincroniza ||
        (kit?.via === 'consultorio' &&
          (daNuvem?.kit === kit.chaveEmbrulhada ||
            valor(b, "SELECT 1 FROM sync_local WHERE chave = 'cofre_pendente'") !== undefined)),
      senhaTrocada: senhaTrocadaEmOutroAparelho(b),
    };
  },
  novoKit: async () => {
    aberto();
    if (kitNaTela) esquecer(kitNaTela);
    const { palavras, chave } = await novoKit();
    kitNaTela = chave;
    return palavras;
  },
  confirmarKit: async () => {
    const b = aberto();
    if (!kitNaTela) throw new ErroApp('sem_kit', 'Faça o kit de novo.');
    const chave = kitNaTela;
    guardarChaveDoKit(b, chave);
    await prenderKitAoCofre({ chave });
    esquecer(chave);
    kitNaTela = null;
    return true;
  },
  recuperarComKit: async ({ palavras, nova }) => {
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    if (!cofre.kit) {
      throw new ErroApp('sem_kit', 'Este aparelho ainda não tem um kit de recuperação.');
    }
    let chaveDados: Uint8Array;
    try {
      const chave = await chaveDoKit(palavras);
      if (cofre.kit.via === 'dados') {
        chaveDados = await desembrulhar(cofre.kit.chaveEmbrulhada, chave);
      } else {
        const consultorio = await desembrulhar(cofre.kit.chaveEmbrulhada, chave);
        chaveDados = await desembrulhar(cofre.consultorio ?? '', consultorio);
        esquecer(consultorio);
      }
      esquecer(chave);
    } catch (erro) {
      erroDoKit(erro);
    }
    const novo = await novaSenhaParaChave(cofre, chaveDados, nova);
    fecharBanco();
    banco = abrirBancoCifrado(chaveDados);
    gravarCofre(novo);
    await levarSenhaParaNuvem(nova);
    return 'aberto';
  },
  adotarSenha: async ({ senha }) => {
    const b = aberto();
    const cofre = lerCofre();
    const daNuvem = cofreConhecido(b);
    const consultorio = chaveDaSincronizacao(b);
    if (!cofre || !daNuvem || !consultorio || !chaveAberta) {
      throw new ErroApp('nao_configurado', 'A sincronização não está ligada.');
    }
    try {
      const aberta = await abrirCofre(daNuvem.senha, senha);
      const igual =
        aberta.length === consultorio.length && aberta.every((x, i) => x === consultorio[i]);
      esquecer(aberta);
      if (!igual) throw new SenhaErrada();
    } catch (erro) {
      if (erro instanceof SenhaErrada) {
        throw new ErroApp('senha_errada', 'Esta não é a senha nova. Confira e tente de novo.');
      }
      throw erro;
    } finally {
      esquecer(consultorio);
    }
    gravarCofre(await novaSenhaParaChave(cofre, chaveAberta, senha));
    senhaAlinhada(b);
    return true;
  },
  vazio: async () => bancoVazio(aberto()),
  importarLegado: async ({ bytes, nome }) => {
    const destino = aberto();
    const dados = new Uint8Array(bytes);
    conferirCabecalho(dados);
    const origem = abrirCopiaSomenteLeitura(sqlite3, dados);
    try {
      // O que vem do app antigo chega aos outros aparelhos pelo retrato, não campo a campo.
      const r = semCaptura(destino, () =>
        importarLegado(origem, destino, {
          arquivoHash: hashArquivo(dados),
          nomeArquivo: nome,
        }),
      );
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
    semCaptura(aberto(), () => gravarExemplo(aberto(), pacientes));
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
  lerBackup: async ({ bytes }) => {
    const { cabecalho } = lerCabecalhoBackup(new Uint8Array(bytes));
    return { criadoEm: cabecalho.criadoEm, suporte: !!cabecalho.cofre.mestra };
  },
  restaurarBackup: async ({ bytes, senha, suporte }) => {
    let aberto: Awaited<ReturnType<typeof abrirBackup>>;
    try {
      if (suporte) {
        conferirSenhaNova(suporte.nova);
        const chaveDados = await chaveDoSuporte(suporte.texto, senha);
        const doBackup = abrirBackupComChave(new Uint8Array(bytes), chaveDados);
        const cofre = await novaSenhaParaChave(doBackup.cofre, chaveDados, suporte.nova);
        aberto = { ...doBackup, cofre, chaveDados };
      } else {
        aberto = await abrirBackup(new Uint8Array(bytes), senha);
      }
    } catch (erro) {
      if (erro instanceof BackupInvalido && suporte) {
        throw new ErroApp(
          'arquivo_errado',
          'Este arquivo de recuperação é de outro backup. Peça ao suporte o deste backup.',
        );
      }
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
      // O backup é uma foto antiga: este aparelho sai da sincronização e entra de novo se quiser.
      esquecerSincronizacao(banco);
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
  syncSituacao: async () => situacaoSync(aberto()),
  syncNuvemTemConsultorio: async ({ provedor, token }) =>
    (await pastaDaNuvem(provedor, token).listar('v1/cofres/')).length > 0,
  syncCriar: async ({ provedor, token, senha, nome }) => {
    const b = aberto();
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    // A senha do consultório na nuvem é a mesma deste aparelho: confere antes.
    try {
      esquecer(await abrirCofre(cofre, senha));
    } catch (erro) {
      if (erro instanceof SenhaErrada) throw new ErroApp('senha_errada', 'Senha errada.');
      throw erro;
    }
    // Os formulários padrão vão no retrato, para todos os aparelhos usarem os mesmos.
    const agora = new Date().toISOString();
    emTransacao(b, () => {
      garantirModelo(b, ANAMNESE_PADRAO, agora);
      garantirModelo(b, HISTORICO_PADRAO, agora);
    });
    await sincronizador(pastaDaNuvem(provedor, token)).criarConsultorio(senha, nome);
    // O kit feito antes passa a abrir também a chave do consultório (já foi junto para a nuvem).
    const kit = chaveDoKitGuardada(b);
    if (kit) {
      const daNuvem = cofreConhecido(b)?.kit;
      await prenderKitAoCofre(daNuvem ? { embrulhoDaNuvem: daNuvem } : { chave: kit });
      esquecer(kit);
    }
    return situacaoSync(b);
  },
  syncRodar: async ({ provedor, token }) => {
    rodadaEmAndamento ??= sincronizador(pastaDaNuvem(provedor, token))
      .sincronizar()
      .then(async (r) => {
        await adotarKitDaNuvem();
        return r;
      })
      .finally(() => {
        rodadaEmAndamento = null;
      });
    return rodadaEmAndamento;
  },
  syncEntrar: async ({ provedor, token, senha, palavras, nome }) => {
    const pasta = pastaDaNuvem(provedor, token);
    let entrada: Awaited<ReturnType<typeof baixarConsultorio>>;
    try {
      entrada = await baixarConsultorio(
        pasta,
        palavras ? { kit: await chaveDoKit(palavras) } : { senha },
      );
    } catch (erro) {
      if (erro instanceof SenhaErrada) {
        throw new ErroApp(
          'senha_errada',
          'Senha errada: use a senha do PsiEasy do outro aparelho.',
        );
      }
      erroDoKit(erro);
    }
    try {
      // Os dados deste aparelho (se havia) são trocados pelos do consultório.
      fecharBanco();
      await pool.wipeFiles();
      const { cofre, chaveDados } = await criarCofre(senha);
      banco = abrirBancoCifrado(chaveDados, (db) => preencherComBackup(db, entrada.banco));
      gravarCofre(cofre);
      configurarAparelhoNovo(banco, entrada, nome);
      if (entrada.cofre.kit && cofreAutentico(entrada.cofre, entrada.chave)) {
        await prenderKitAoCofre({ embrulhoDaNuvem: entrada.cofre.kit });
      }
      // Entrou pelo kit: a senha nova vale para o consultório inteiro.
      if (palavras) await levarSenhaParaNuvem(senha);
    } finally {
      entrada.banco.fill(0);
      esquecer(entrada.chave);
    }
    try {
      await sincronizador(pasta).sincronizar();
    } catch {
      // Já entrou; a próxima rodada tenta de novo.
    }
    return 'aberto';
  },
  syncDesligarAparelho: async ({ provedor, token, aparelho, senha }) => {
    const b = aberto();
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    try {
      esquecer(await abrirCofre(cofre, senha));
    } catch (erro) {
      if (erro instanceof SenhaErrada) throw new ErroApp('senha_errada', 'Senha errada.');
      throw erro;
    }
    await sincronizador(pastaDaNuvem(provedor, token)).desligarAparelho(aparelho, senha);
    return situacaoSync(b);
  },
  syncDesligar: async () => {
    esquecerSincronizacao(aberto());
    return true;
  },
  conflitos: async () => conflitosComContexto(aberto()),
  resolverConflito: async ({ tabela, registro, campo, texto }) => {
    const b = aberto();
    const eu = identidadeDoAparelho(b);
    if (!eu) throw new ErroApp('nao_configurado', 'A sincronização não está ligada.');
    resolverConflito(b, eu.id, { tabela, registro, campo }, texto);
    return true;
  },
};

self.onmessage = async (ev: MessageEvent<Mensagem>) => {
  const { id, tipo, dados } = ev.data;
  let retorno: Retorno;
  try {
    await pronto;
    const fn = tratadores[tipo] as (d: unknown) => Promise<unknown>;
    const resultado = await fn(dados);
    carimbarDepois();
    // A sincronização pode ter trazido a escolha de outro aparelho sobre a recuperação pelo suporte.
    if (tipo.startsWith('sync')) mestraConferida = false;
    await garantirCopiaMestra();
    retorno = { id, ok: true, resultado };
  } catch (erro) {
    const mensagem = String((erro as Error)?.message ?? erro);
    if (erro instanceof BackupInvalido) {
      retorno = { id, ok: false, codigo: 'backup_invalido', mensagem };
    } else if (erro instanceof ErroValidacao) {
      retorno = { id, ok: false, codigo: 'invalido', mensagem, campos: erro.erros };
    } else {
      const codigo =
        erro instanceof ErroApp || erro instanceof ErroImportacao || erro instanceof ErroSync
          ? erro.codigo
          : erro instanceof NuvemSemAcesso
            ? 'nuvem_sem_acesso'
            : 'erro_inesperado';
      retorno = { id, ok: false, codigo, mensagem };
    }
  }
  self.postMessage(retorno);
};
