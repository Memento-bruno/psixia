// O banco do app mora aqui, num Web Worker: o acesso rápido ao armazenamento do navegador (OPFS)
// só existe em workers, e as contas pesadas (Argon2id, importação) não travam a tela.
//
// Dois arquivos no OPFS, pelo VFS "opfs-sahpool" do SQLite:
// - psixia.db (ou psieasy.db, nos aparelhos que ainda não trocaram a chave; veja trocaDeChave.ts):
//   o banco, cifrado com ChaCha20-Poly1305 pelo SQLite3MC (ADR 0002);
// - cofre.db: só o cofre de chaves. Desde 28/10 (ADR 0018), sem senha: a chave dos dados vai
//   embrulhada pela chave do consultório, que fica na pasta do app na conta Google ou Microsoft;
//   para abrir, entra na conta (ou usa a digital). Aparelhos de antes abrem com a senha uma vez e
//   passam para a conta.
import { formatarCpf, hojeLocal } from '@psixia/core';
import { abrirCofre, type Cofre, criarCofre, esquecer, hex, SenhaErrada } from '@psixia/crypto';
import {
  abrirBackup,
  abrirBackupComChave,
  BackupInvalido,
  lerCabecalhoBackup,
  montarBackup,
} from '@psixia/crypto/backup';
import { aleatorio, deBase64, prontoCaixa } from '@psixia/crypto/caixa';
import { chaveDaPasskey, desembrulhar, EmbrulhoErrado, embrulhar } from '@psixia/crypto/embrulho';
import { aplicarMigracoes, type Banco, emTransacao, uuidv7, valor } from '@psixia/db';
import { abrirCopiaSomenteLeitura, adaptarBancoWasm } from '@psixia/db/wasm';
import { bancoDeExemplo, escreverBancoLegado } from '@psixia/legacy-fixtures/exemplo';
import {
  ANAMNESE_PADRAO,
  conferirCabecalho,
  ErroImportacao,
  formatarRelatorio,
  garantirModelo,
  HISTORICO_PADRAO,
  hashArquivo,
  importarLegado,
  previaImportacao,
  type Relatorio,
} from '@psixia/legacy-import';
import { iniciarSqlite3mc, type Sqlite3Static } from '@psixia/sqlite3mc';
import {
  aparelhoDesligado,
  baixarConsultorio,
  carimbar,
  chaveAtual,
  chaveDaConta,
  cofreConhecido,
  configurarAparelhoNovo,
  contaTemConsultorio,
  ErroSync,
  esquecerSincronizacao,
  GoogleDrive,
  identidadeDoAparelho,
  instalarCaptura,
  NuvemSemAcesso,
  OneDrive,
  PASTA,
  type PastaRemota,
  pedirCofreNovo,
  pedirRetrato,
  type Resumo,
  resolverConflito,
  Sincronizador,
  semCaptura,
} from '@psixia/sync';
import { contarBusca } from '../nuvem/usoApi';
import { desligarAgendaExterna, obterAgendasExternas, salvarAgendaExterna } from './agendaExterna';
import {
  assinarPedidoAgenda,
  criarLinkAgenda,
  esquecerAgendaPublica,
  mudarLinkAgenda,
  obterAgendaPublica,
  prepararAgendaPublica,
  receberPedidosAgenda,
  salvarAgendaPublica,
} from './agendaPublica';
import { apagarDadosDePacientes, contarDadosDePacientes } from './apagarDados';
import * as areaPaciente from './areaPaciente';
// Grupo F (06/11).
import { excluirAutorizacao, listarAutorizacoes, salvarAutorizacao } from './autorizacoes';
import {
  apagarCampanha,
  definirNaoContatar,
  obterCampanhas,
  registrarContatos,
  restaurarSugeridas,
  salvarCampanha,
  salvarCategorias,
  salvarWhatsAppApi,
} from './campanhas';
import * as clinico from './clinico';
import { bancoVazio, gravarExemplo, listarPacientes } from './consultas';
import { excluirConvenio, obterAtendimento, salvarConvenio, salvarTipos } from './convenios';
import * as despesas from './despesas';
import * as envelope from './envelope';
import { exportarPlanilha } from './exportar';
import { definirDataPagamento, marcarLancadoReceitaSaude, marcarNfseEmitida } from './fiscal';
import { obterFormulario, salvarFormulario } from './formularios';
import { obterIdentidade, salvarIdentidade } from './identidade';
import { inativarAusentes } from './inativacao';
import {
  excluirEspera,
  listarEspera,
  marcarAvisado,
  resolverEspera,
  salvarEspera,
} from './listaEspera';
import { migrarListasPorItem } from './listasPorItem';
import { listarLixeira, restaurarDaLixeira } from './lixeira';
import * as modelos from './modelos';
import {
  arquivarModeloDocumento,
  listarModelosDocumento,
  modeloAtivo,
  obterModeloDocumento,
  salvarModeloDocumento,
} from './modelosDocumento';
import type { DadosPaciente } from './pacientes';
import {
  arquivarPaciente,
  cadastroGravado,
  criarPaciente,
  ErroValidacao,
  editarPaciente,
  exigirContato,
  exigirCpf,
  obterPaciente,
  validarPaciente,
} from './pacientes';
import {
  apagarPacote,
  criarPacote,
  encerrarPacote,
  listarPacotes,
  marcarParcelas,
  obterParcela,
} from './pacotes';
import { obterArrumacao, salvarArrumacao } from './paineis';
import { palavrasFrequentes, palavrasIgnoradas, salvarPalavrasIgnoradas } from './palavras';
import { tratadoresConformidade } from './pedidosConformidade';
import {
  cadastrarDoPedido,
  contarPedidosNovos,
  listarPedidosHorario,
  marcarPedidoHorario,
} from './pedidosHorario';
import { obterPerfilGoogle, salvarPerfilGoogle } from './perfilGoogle';
import { importarPlanilhaPacientes } from './planilhaPacientes';
import { obterPreferencias, salvarPreferencias } from './preferenciasAtendimento';
import {
  anexarAssinado,
  listarDocumentosEmitidos,
  obterAssinado,
  obterDocumentoEmitido,
  obterImagens,
  obterPix,
  obterProfissional,
  registrarDevolutiva,
  registrarDocumento,
  registrarEntrega,
  removerAssinado,
  removerImagem,
  salvarImagem,
  salvarPix,
  salvarProfissional,
} from './profissional';
import type {
  Mensagem,
  Pedidos,
  ProntoParaSair,
  Provedor,
  ResumoImportacao,
  Retorno,
  Situacao,
  TipoPedido,
} from './protocolo';
import * as questionarios from './questionarios';
import { lerRascunho, salvarRascunho } from './rascunhos';
import * as rede from './rede';
import { conteudoRelatorio } from './relatorio';
import {
  contasAvisadas,
  contasDoPaciente,
  contasParaAvisar,
  listarReservasAgenda,
  marcarConflitoReserva,
  mudarLiberacao,
  receberReservasAgenda,
  resolverConflitoReserva,
} from './reservaAgenda';
import {
  arquivarSessoes,
  criarSessao,
  definirValor,
  editarSessao,
  guardarLinksReuniao,
  marcarConfirmada,
  marcarPagas,
  marcarPresenca,
  moverSessao,
} from './sessoes';
import { conflitosComContexto, situacaoSync } from './sincronia';
import { salvarVozesTranscricao, vozesTranscricao } from './transcricao';
import { obterTratamento, salvarTratamento } from './tratamento';
import {
  ARQUIVO_BANCO_ANTIGO,
  ARQUIVO_BANCO_NOVO,
  gravarCopiaConferida,
  temDadosDoApp,
} from './trocaDeChave';

const POOL = 'psieasy';
const VFS_CIFRADO = `multipleciphers-${POOL}`;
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

/**
 * Abre a pasta do banco no OPFS. `preserveOnInitFailure`: sem ele, a biblioteca tenta APAGAR a
 * pasta inteira quando não consegue abrir (o que só não acontecia porque a outra aba segurava os
 * arquivos). No F5 com o worker da página anterior ainda ocupado (importando, sincronizando), os
 * arquivos ficam presos por um instante: tenta de novo por ~2 s antes de dizer "outra aba".
 */
async function abrirPool(): Promise<Pool> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await sqlite3.installOpfsSAHPoolVfs({
        name: POOL,
        initialCapacity: 6,
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: true,
      } as Parameters<Sqlite3Static['installOpfsSAHPoolVfs']>[0]);
    } catch (erro) {
      if ((erro as Error)?.name !== 'NoModificationAllowedError' || tentativa >= 8) throw erro;
      await new Promise((ok) => setTimeout(ok, 250));
    }
  }
}

const pronto = (async () => {
  sqlite3 = await iniciarSqlite3mc();
  try {
    pool = await abrirPool();
  } catch (erro) {
    // Os arquivos do banco só abrem numa aba por vez: outra aba (ou janela) já está com eles.
    if ((erro as Error)?.name === 'NoModificationAllowedError') {
      throw new ErroApp(
        'outra_aba',
        'O Psixia já está aberto em outra aba ou janela deste navegador. Feche a outra e toque em Tentar de novo.',
      );
    }
    throw erro;
  }
  const capi = sqlite3.capi as unknown as { sqlite3mc_vfs_create(vfs: string, p: number): number };
  const rc = capi.sqlite3mc_vfs_create(POOL, 0);
  if (rc !== 0) throw new Error(`sqlite3mc_vfs_create falhou com código ${rc}`);
})();

/** Cofre deste aparelho quando o consultório entra pela conta (ADR 0018): sem senha nem kit. */
type CofreConta = {
  versao: 2;
  conta: { provedor: Provedor /** Id da chave do consultório. */; chave: string; aparelho: string };
  /** A chave dos dados embrulhada pela chave do consultório. */
  dados: string;
  criadoEm: string;
  passkeys?: Cofre['passkeys'];
};
type CofreLocal = Cofre | CofreConta;
const pelaConta = (c: CofreLocal | null): c is CofreConta => c?.versao === 2;

const NOME_CONTA: Record<Provedor, string> = { google: 'Google', microsoft: 'Microsoft' };

function lerCofre(): CofreLocal | null {
  if (!pool.getFileNames().includes(ARQUIVO_COFRE)) return null;
  const db = new sqlite3.oo1.DB({ filename: ARQUIVO_COFRE, flags: 'r', vfs: POOL });
  try {
    const json = db.selectValue('SELECT json FROM cofre WHERE id = 1');
    return typeof json === 'string' ? (JSON.parse(json) as CofreLocal) : null;
  } finally {
    db.close();
  }
}

function gravarCofre(cofre: CofreLocal): void {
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

/** O arquivo do banco aberto agora (trocaDeChave.ts explica os dois nomes). */
let arquivoAberto = ARQUIVO_BANCO_NOVO;
const existe = (arquivo: string) => pool.getFileNames().includes(arquivo);
const iguais = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

/** Apaga o banco deste aparelho (os dois arquivos, se a troca de chave tinha parado no meio). */
function apagarArquivosDoBanco(): void {
  for (const a of [ARQUIVO_BANCO_ANTIGO, ARQUIVO_BANCO_NOVO]) if (existe(a)) pool.unlink(a);
}

/**
 * Qual arquivo do banco abrir com `chave`. Os dois existem só se a troca de chave parou no meio:
 * vale o que abre com a chave e tem os dados do app, e o outro é apagado. Isso só com a chave que
 * veio do cofre agora (`doCofre`: senha, conta ou digital), porque é o cofre que diz qual chave
 * vale; com a chave guardada para o F5, o app pede para abrir de novo. Sem nenhum dos dois: o
 * novo, que vai ser criado.
 */
function escolherArquivo(chave: Uint8Array, doCofre: boolean): string {
  const novo = existe(ARQUIVO_BANCO_NOVO);
  const antigo = existe(ARQUIVO_BANCO_ANTIGO);
  if (!novo || !antigo) return antigo ? ARQUIVO_BANCO_ANTIGO : ARQUIVO_BANCO_NOVO;
  if (!doCofre) throw new ErroApp('bloqueado', 'O app está bloqueado.');
  const abre = (arquivo: string) => {
    try {
      const db = abrirConexaoCifrada(arquivo, chave);
      try {
        return temDadosDoApp(db);
      } finally {
        db.close();
      }
    } catch {
      return false;
    }
  };
  if (abre(ARQUIVO_BANCO_NOVO)) {
    // O cofre já está na chave nova: a cópia foi conferida antes de ele ser gravado.
    pool.unlink(ARQUIVO_BANCO_ANTIGO);
    return ARQUIVO_BANCO_NOVO;
  }
  if (abre(ARQUIVO_BANCO_ANTIGO)) {
    // O cofre ainda está na chave de antes: a cópia não chegou a valer.
    pool.unlink(ARQUIVO_BANCO_NOVO);
    return ARQUIVO_BANCO_ANTIGO;
  }
  // Nenhum abre com esta chave: nada é apagado, e a abertura falha como sempre falhou.
  return ARQUIVO_BANCO_NOVO;
}

/**
 * Abre (ou cria) o banco do app e aplica as migrações. A chave recebida é apagada. `arquivo`: só
 * para criar o banco num arquivo escolhido; sem ele, `escolherArquivo`.
 */
function abrirBancoCifrado(
  chave: Uint8Array,
  preparar?: (db: BancoBruto) => void,
  arquivo?: string,
  doCofre = false,
): Banco {
  let db: BancoBruto;
  const qual = arquivo ?? escolherArquivo(chave, doCofre);
  try {
    db = abrirConexaoCifrada(qual, chave);
    try {
      preparar?.(db);
    } catch (erro) {
      db.close();
      throw erro;
    }
  } catch (erro) {
    esquecer(chave);
    throw erro;
  }
  return usarConexao(db, chave, qual);
}

/** Passa a usar `db` (já aberta com `chave`, no `arquivo`) como o banco do app. A chave é apagada. */
function usarConexao(db: BancoBruto, chave: Uint8Array, arquivo: string): Banco {
  chaveAberta = chave.slice();
  esquecer(chave);
  arquivoAberto = arquivo;
  bruto = db;
  const b = adaptarBancoWasm(db);
  aplicarMigracoes(b);
  instalarCaptura(b);
  migrarListasPorItem(b);
  return b;
}

/** Abre o banco com a chave que o cofre acabou de dar (senha, conta ou digital). */
const abrirPeloCofre = (chave: Uint8Array) => abrirBancoCifrado(chave, undefined, undefined, true);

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
      throw new BackupInvalido('O backup não tem os dados do Psixia.');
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
  return provedor === 'google'
    ? new GoogleDrive(token, contarBusca())
    : new OneDrive(token, contarBusca());
}

function sincronizador(pasta: PastaRemota): Sincronizador {
  return new Sincronizador({ banco: aberto(), pasta, exportarRetrato });
}

/** Uma rodada por vez, mesmo que a tela peça de novo enquanto a anterior não terminou. */
let rodadaEmAndamento: Promise<Resumo> | null = null;

/** O que este aparelho ainda não mandou para a nuvem (carimba a fila antes de contar). */
function prontoParaSair(b: Banco): ProntoParaSair {
  const eu = identidadeDoAparelho(b);
  if (eu) carimbar(b, eu.id);
  const local = (chave: string) =>
    Number(valor(b, 'SELECT count(*) FROM sync_local WHERE chave = ?', [chave]) ?? 0) > 0;
  return {
    ligada: eu !== null,
    pendentes:
      Number(valor(b, 'SELECT count(*) FROM alteracoes_fila') ?? 0) +
      (eu
        ? Number(
            valor(
              b,
              'SELECT count(*) FROM alteracoes WHERE dispositivo_id = ? AND enviada_em IS NULL',
              [eu.id],
            ) ?? 0,
          )
        : 0),
    retratoPendente: local('retrato_pendente'),
    cofrePendente: local('cofre_pendente'),
  };
}

/** Carimba o que o pedido gravou. Devolve quantas alterações novas vão para a nuvem. */
function carimbarDepois(): number {
  if (!banco) return 0;
  const eu = identidadeDoAparelho(banco);
  if (eu) return carimbar(banco, eu.id);
  banco.run('DELETE FROM alteracoes_fila');
  return 0;
}

/**
 * O cofre deste aparelho pela conta: a chave dos dados (aberta agora) embrulhada pela chave do
 * consultório. As digitais ligadas continuam (embrulham a mesma chave dos dados).
 */
async function cofrePelaConta(
  provedor: Provedor,
  consultorio: { id: string; chave: Uint8Array },
  passkeys?: Cofre['passkeys'],
): Promise<CofreConta> {
  const b = aberto();
  const eu = identidadeDoAparelho(b);
  if (!chaveAberta || !eu) throw new ErroApp('bloqueado', 'O app está bloqueado.');
  return {
    versao: 2,
    conta: { provedor, chave: consultorio.id, aparelho: eu.id },
    dados: await embrulhar(chaveAberta, consultorio.chave),
    criadoEm: new Date().toISOString(),
    ...(passkeys?.length ? { passkeys } : {}),
  };
}

/**
 * Depois de uma rodada: o consultório passou a entrar pela conta (em outro aparelho, ou aqui) e
 * este aparelho ainda abre com a senha, ou a chave do consultório mudou. O cofre daqui acompanha.
 */
async function alinharCofreComConta(provedor: Provedor): Promise<void> {
  const b = aberto();
  const cofre = lerCofre();
  const atual = chaveAtual(b);
  if (!cofre || !atual) return;
  const daNuvem = cofreConhecido(b);
  const precisa = pelaConta(cofre)
    ? cofre.conta.chave !== atual.id
    : daNuvem?.chave === atual.id && !!daNuvem.conta;
  if (precisa) gravarCofre(await cofrePelaConta(provedor, atual, cofre.passkeys));
  esquecer(atual.chave);
}

/** A chave do consultório `id`, guardada no banco deste aparelho (a sincronização a guarda). */
function chaveGuardada(b: Banco, id: string): Uint8Array | null {
  const json = valor<string>(b, "SELECT valor FROM sync_local WHERE chave = 'chaves'");
  const b64 = json ? (JSON.parse(json) as { porId?: Record<string, string> }).porId?.[id] : null;
  return b64 ? deBase64(b64) : null;
}

/** Só nos testes de tela: a troca de chave para aqui, como se a aba fechasse nesse ponto. */
let quedaNaTroca: 'copia' | 'cofre' | null = null;
const MENSAGEM_TROCA = 'Não deu para abrir agora. Tente de novo.';

/**
 * A troca da chave dos dados, uma vez por aparelho (trocaDeChave.ts), logo depois de abrir pelo
 * cofre. Só troca quando dá para refazer, com a chave nova, TODOS os jeitos de abrir este
 * aparelho, sem a pessoa notar nada: o cofre pela conta (`consultorio`, a chave do consultório) e,
 * se a digital estiver ligada, o segredo dela (`digital`, que só existe ao abrir pela digital).
 * Faltou algum (entrou pela conta com a digital ligada, cofre com senha de antes de 28/10, mais de
 * uma digital): fica para a próxima abertura. Kit de recuperação não entra: desde 28/10 ele não
 * existe, e antes embrulhava a chave do consultório, não esta.
 *
 * Ordem, para nenhuma queda perder dados: (1) cópia com a chave nova em /psixia.db, conferida
 * byte por byte; (2) cofre novo, numa gravação só; (3) o app passa a usar a cópia; (4) o banco
 * antigo sai. Queda antes de (2): a cópia não abre com a chave do cofre e é apagada na próxima
 * abertura. Queda depois de (2): a cópia abre, e o antigo é que sai (`escolherArquivo`).
 */
async function trocarChaveSeAntiga(
  consultorio: Uint8Array,
  digital?: { id: string; chave: Uint8Array },
): Promise<void> {
  const cofre = lerCofre();
  if (arquivoAberto !== ARQUIVO_BANCO_ANTIGO || existe(ARQUIVO_BANCO_NOVO)) return;
  if (!bruto || !chaveAberta || !pelaConta(cofre)) return;
  const conhecidos = ['versao', 'conta', 'dados', 'criadoEm', 'passkeys'];
  if (Object.keys(cofre).some((k) => !conhecidos.includes(k))) return;
  const passkeys = cofre.passkeys ?? [];
  const [pk] = passkeys;
  if (passkeys.length > 1 || (pk && pk.id !== digital?.id)) return;
  const antiga = chaveAberta.slice();
  const nova = aleatorio(32);
  try {
    // As chaves à mão abrem o cofre de hoje? E o cofre novo, montado e conferido antes de tudo.
    if (!iguais(await desembrulhar(cofre.dados, consultorio), antiga)) return;
    let novasPasskeys: Cofre['passkeys'];
    if (pk && digital) {
      if (!iguais(await desembrulhar(pk.chaveEmbrulhada, digital.chave), antiga)) return;
      const chaveEmbrulhada = await embrulhar(nova, digital.chave);
      if (!iguais(await desembrulhar(chaveEmbrulhada, digital.chave), nova)) return;
      novasPasskeys = [{ ...pk, chaveEmbrulhada }];
    }
    const dados = await embrulhar(nova, consultorio);
    if (!iguais(await desembrulhar(dados, consultorio), nova)) return;
    const novoCofre: CofreConta = {
      ...cofre,
      dados,
      ...(novasPasskeys ? { passkeys: novasPasskeys } : {}),
    };
    // Daqui até o fim, sem `await`: nenhum outro pedido mexe no banco no meio da troca.
    if (!bruto || !chaveAberta || !iguais(chaveAberta, antiga)) return;
    if (arquivoAberto !== ARQUIVO_BANCO_ANTIGO || existe(ARQUIVO_BANCO_NOVO)) return;
    trocarArquivoDoBanco(bruto, cofre, novoCofre, antiga, nova);
  } catch (erro) {
    // Antes do cofre novo, qualquer falha só adia a troca. Depois dele, o erro sobe.
    if (erro instanceof ErroApp) throw erro;
  } finally {
    esquecer(antiga);
    esquecer(nova);
  }
}

/** Os passos (1) a (4) de `trocarChaveSeAntiga`, sem nenhum `await` no meio. */
function trocarArquivoDoBanco(
  db: BancoBruto,
  cofre: CofreConta,
  novoCofre: CofreConta,
  antiga: Uint8Array,
  nova: Uint8Array,
): void {
  const apagar = (a: string) => {
    if (existe(a)) pool.unlink(a);
  };
  // (1) A cópia conferida. Se falhar, ela é apagada e o app segue no banco de antes.
  let copia: BancoBruto | null = gravarCopiaConferida(
    sqlite3,
    abrirConexaoCifrada,
    apagar,
    db,
    ARQUIVO_BANCO_NOVO,
    nova,
  );
  const largar = () => {
    try {
      copia?.close();
    } catch {}
    copia = null;
  };
  if (__TESTE__ && quedaNaTroca === 'copia') {
    largar();
    throw new ErroApp('queda_de_teste', 'Queda (teste).');
  }
  // (2) O cofre novo. Gravou ou não? Quem diz é o que se lê de volta.
  try {
    gravarCofre(novoCofre);
  } catch {}
  let gravado: CofreLocal | null;
  try {
    gravado = lerCofre();
  } catch {
    // Não dá para saber qual chave vale: fecha, e a próxima abertura decide pelo cofre.
    largar();
    fecharBanco();
    throw new ErroApp('bloqueado', MENSAGEM_TROCA);
  }
  if (!pelaConta(gravado) || gravado.dados !== novoCofre.dados) {
    largar();
    apagar(ARQUIVO_BANCO_NOVO);
    return;
  }
  if (__TESTE__ && quedaNaTroca === 'cofre') {
    largar();
    throw new ErroApp('queda_de_teste', 'Queda (teste).');
  }
  // (3) O app passa para a cópia (a conexão que acabou de ser conferida).
  fecharBanco();
  const conexao = copia as BancoBruto;
  copia = null;
  try {
    banco = usarConexao(conexao, nova.slice(), ARQUIVO_BANCO_NOVO);
  } catch {
    fecharBanco();
    try {
      conexao.close();
    } catch {}
    // Não devia acontecer (a cópia acabou de abrir e ser conferida): volta tudo como estava.
    try {
      gravarCofre(cofre);
      banco = abrirBancoCifrado(antiga.slice(), undefined, ARQUIVO_BANCO_ANTIGO);
      apagar(ARQUIVO_BANCO_NOVO);
      return;
    } catch {
      fecharBanco();
      throw new ErroApp('bloqueado', MENSAGEM_TROCA);
    }
  }
  // (4) O banco antigo sai. Se falhar, a próxima abertura o apaga.
  try {
    apagar(ARQUIVO_BANCO_ANTIGO);
  } catch {}
}

/** Os formulários padrão vão no retrato, para todos os aparelhos usarem os mesmos. */
function garantirFormulariosPadrao(b: Banco): void {
  const agora = new Date().toISOString();
  emTransacao(b, () => {
    garantirModelo(b, ANAMNESE_PADRAO, agora);
    garantirModelo(b, HISTORICO_PADRAO, agora);
  });
}

/**
 * Troca o banco deste aparelho pelo do consultório na nuvem (aparelho novo, ou um backup
 * restaurado em outro aparelho). Usa a chave dos dados `chave` (que é apagada).
 */
async function trocarPeloConsultorio(
  pasta: PastaRemota,
  provedor: Provedor,
  acesso: { conta: true } | { senha: string },
  nome: string,
  chave: Uint8Array,
  passkeys?: Cofre['passkeys'],
): Promise<void> {
  let entrada: Awaited<ReturnType<typeof baixarConsultorio>>;
  try {
    entrada = await baixarConsultorio(pasta, acesso);
  } catch (erro) {
    esquecer(chave);
    if (erro instanceof SenhaErrada) {
      throw new ErroApp('senha_errada', 'Senha errada: use a senha antiga do Psixia.');
    }
    throw erro;
  }
  try {
    // Com a mesma chave dos dados (a digital continua valendo), o banco fica no mesmo arquivo: uma
    // chave que ainda não foi trocada continua marcada para a troca (trocaDeChave.ts).
    const destino = chaveAberta && iguais(chave, chaveAberta) ? arquivoAberto : ARQUIVO_BANCO_NOVO;
    fecharBanco();
    apagarArquivosDoBanco();
    banco = abrirBancoCifrado(chave, (db) => preencherComBackup(db, entrada.banco), destino);
    configurarAparelhoNovo(banco, entrada, nome);
    // Consultório que ainda abria com a senha: daqui em diante, pela conta, em todos os aparelhos.
    if (!entrada.cofre.conta) pedirCofreNovo(banco, { conta: true });
    gravarCofre(
      await cofrePelaConta(provedor, { id: entrada.idChave, chave: entrada.chave }, passkeys),
    );
  } finally {
    entrada.banco.fill(0);
    esquecer(entrada.chave);
  }
}

function erroDaConta(erro: unknown): never {
  if (erro instanceof ErroSync && erro.codigo === 'sem_conta') {
    throw new ErroApp(
      'outra_conta',
      'Esta conta não tem os dados deste aparelho. Entre com a conta onde o Psixia guarda os dados.',
    );
  }
  if (erro instanceof EmbrulhoErrado) {
    throw new ErroApp('outra_conta', 'A chave desta conta não abre os dados deste aparelho.');
  }
  throw erro;
}

const MENSAGEM_DESLIGADO =
  'Este aparelho foi desligado pelo consultório. Os dados foram apagados deste aparelho.';

/**
 * Desligado em outro aparelho (perdido ou roubado, ADR 0018): os dados daqui se apagam (banco,
 * cofre e digital) e a tela volta à primeira página com o erro `apagado`. Só se chega aqui depois
 * de `aparelhoDesligado` dizer "sim" na conta.
 */
async function apagarDesligado(): Promise<never> {
  fecharBanco();
  await pool.wipeFiles();
  throw new ErroApp('apagado', MENSAGEM_DESLIGADO);
}

/**
 * Depois de uma rodada (ou do aviso `desligado` dela): este aparelho foi desligado em outro? Só
 * apaga com as duas provas: a marca `revogado_em` dele, que chegou num pacote cifrado com a chave
 * do consultório, e o aviso de outro aparelho na mesma conta (`aparelhoDesligado`). Falta uma
 * delas, a conta é outra, a internet caiu ou a nuvem deu erro: nada se apaga (a próxima rodada
 * confere de novo).
 */
async function apagarSeDesligado(pasta: PastaRemota, provedor: Provedor): Promise<void> {
  const b = aberto();
  const cofre = lerCofre();
  const eu = identidadeDoAparelho(b);
  if (!eu || !pelaConta(cofre) || cofre.conta.provedor !== provedor) return;
  if (cofre.conta.aparelho !== eu.id) return;
  const marcado = valor(b, 'SELECT 1 FROM dispositivos WHERE id = ? AND revogado_em IS NOT NULL', [
    eu.id,
  ]);
  if (!marcado) return;
  let desligado: boolean;
  try {
    desligado = await aparelhoDesligado(pasta, eu.id);
  } catch {
    return;
  }
  if (desligado) await apagarDesligado();
}

const OUTRA_CONTA =
  'Esta conta não é a do seu consultório: ela não tem os dados deste aparelho, e nada foi enviado para ela. Entre com a conta onde o Psixia guarda os seus dados.';

/** Acessos já conferidos (`token:chave`): a conta deles tem o consultório deste aparelho. */
const contasConferidas = new Set<string>();

/** A chave do consultório deste aparelho: a da sincronização ou, sem ela, a do cofre pela conta. */
function consultorioDesteAparelho(): string | null {
  const atual = banco ? chaveAtual(banco) : null;
  if (atual) {
    esquecer(atual.chave);
    return atual.id;
  }
  const cofre = lerCofre();
  return pelaConta(cofre) ? cofre.conta.chave : null;
}

/**
 * Antes de mandar, apagar ou trocar qualquer coisa na nuvem: a conta do acesso tem de ser a do
 * consultório deste aparelho (a pasta tem o cofre da chave daqui). Na tela do Google dá para
 * escolher outra conta por engano; sem esta conferência, os dados iam para ela, e "Sair e limpar"
 * achava que já estavam na nuvem. Aparelho ainda sem consultório (primeiro login): qualquer conta.
 */
async function conferirConta(pasta: PastaRemota, token: string): Promise<void> {
  const id = consultorioDesteAparelho();
  if (!id || contasConferidas.has(`${token}:${id}`)) return;
  if (!(await contaTemConsultorio(pasta, id))) throw new ErroApp('outra_conta', OUTRA_CONTA);
  contasConferidas.add(`${token}:${id}`);
}

/** Um consultório sendo criado agora (a rodada não tenta religar ao mesmo tempo). */
let criandoConsultorio = false;

/**
 * Cria (ou, com `substituir`, recomeça) o consultório na conta a partir do banco aberto. O cofre
 * deste aparelho é guardado assim que o da nuvem existe, antes do retrato: se a internet cair no
 * envio do retrato (megabytes, depois de um backup), o aparelho já abre pela conta e a próxima
 * rodada manda o retrato que falta, em vez de a conta ficar travada sem ele.
 */
async function criarConsultorioPelaConta(
  pasta: PastaRemota,
  provedor: Provedor,
  nome: string,
  { substituir = false, passkeys }: { substituir?: boolean; passkeys?: Cofre['passkeys'] } = {},
): Promise<void> {
  const b = aberto();
  let guardado = false;
  criandoConsultorio = true;
  try {
    await sincronizador(pasta).criarConsultorio({ conta: true }, nome, {
      substituir,
      depoisDoCofre: async () => {
        const atual = chaveAtual(b);
        if (!atual) throw new Error('A chave do consultório não ficou guardada.');
        try {
          gravarCofre(await cofrePelaConta(provedor, atual, passkeys));
        } finally {
          esquecer(atual.chave);
        }
        guardado = true;
      },
    });
  } catch (erro) {
    // Só o retrato não foi: vai na próxima rodada.
    if (!guardado) throw erro;
  } finally {
    criandoConsultorio = false;
  }
  b.run("DELETE FROM sync_local WHERE chave = 'religar.nome'");
}

/**
 * Restaurar um backup (ou apagar os dados) parou no meio, sem internet, depois de trocar o banco
 * daqui e antes de o consultório novo chegar à nuvem: o aparelho entra pela conta, mas não tem mais
 * a identidade da sincronização, e nada a religava.
 */
const precisaReligar = () =>
  !criandoConsultorio && !!banco && !identidadeDoAparelho(banco) && pelaConta(lerCofre());

/** Termina o que parou no meio: o consultório recomeça na conta a partir do banco daqui. */
async function religar(pasta: PastaRemota, provedor: Provedor): Promise<void> {
  if (!precisaReligar()) return;
  const nome = valor<string>(aberto(), "SELECT valor FROM sync_local WHERE chave = 'religar.nome'");
  await criarConsultorioPelaConta(pasta, provedor, nome ?? 'Este aparelho', {
    substituir: true,
    passkeys: lerCofre()?.passkeys,
  });
}

/** Guarda o nome deste aparelho para `religar`, se a nuvem falhar logo depois. */
function lembrarNome(b: Banco, nome: string): void {
  b.run("INSERT OR REPLACE INTO sync_local (chave, valor) VALUES ('religar.nome', ?)", [nome]);
}

/** O `fetch` não chegou à nuvem (sem internet, ou a conexão caiu no meio). */
const semInternet = (erro: unknown) =>
  erro instanceof TypeError && /Failed to fetch|NetworkError|Load failed/i.test(erro.message);

/** Importa um banco do app antigo (arquivo escolhido ou o banco de exemplo). */
function importarBytes(dados: Uint8Array, nome: string): ResumoImportacao {
  const destino = aberto();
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
    // Com o consultório já na nuvem, o retrato vai de novo com o que foi importado.
    pedirRetrato(destino);
    const criados = r.relatorio.registrosCriados;
    const conferir = paraConferir(destino, r.relatorio);
    return {
      ok: r.relatorio.conferencia.ok,
      pacientes: criados.pacientes ?? 0,
      sessoes: criados.sessoes ?? 0,
      jaImportado: r.situacao === 'ja_importado',
      texto: formatarRelatorio(r.relatorio),
      ...(conferir.length ? { conferir } : {}),
    };
  } finally {
    origem.close();
  }
}

/**
 * Importou num consultório que já tinha pacientes: o que a psicóloga precisa ver na tela, e não só
 * no relatório (o CPF fica fora do relatório, que é guardado; aqui vem do banco).
 */
function paraConferir(banco: Banco, r: Relatorio): string[] {
  const cpfDe = (codigo: string) =>
    valor<string>(banco, 'SELECT cpf FROM pacientes WHERE codigo = ? LIMIT 1', [codigo]);
  return [
    ...(r.cpfsJaCadastrados ?? []).map((c) => {
      const cpf = cpfDe(c.codigo);
      return `CPF ${cpf ? formatarCpf(cpf) : ''} repetido: ${c.codigo} (importado) e ${c.existente} (já estava aqui).`;
    }),
    ...(r.codigosNovos ?? []).map(
      (c) =>
        `${c.antigo} do arquivo virou ${c.novo}: o código ${c.antigo} já era de outro paciente.`,
    ),
  ];
}

// ─── Tutorial (09/12/2026) ───────────────────────────────────────────────────────────────────
// Durante o tutorial o app mostra um consultório inventado, SÓ EM MEMÓRIA. O banco de verdade fica
// guardado aqui, aberto e intocado, e volta ao fim (ou ao bloquear). Nada do inventado vai para o
// disco, para a conta ou para a nuvem: os pedidos que falam com fora ficam recusados até o fim.
let bancoReal: Banco | null = null;

/** Pedidos que não fazem sentido (ou seriam perigosos) com o consultório inventado na tela. */
const FORA_DO_TUTORIAL = new Set<string>([
  'entrarComConta',
  'passarParaConta',
  'guardarRenovacaoDaConta',
  'guardarRenovacaoDoEmail',
  'desbloquear',
  'abrirPelaAba',
  'ligarPasskey',
  'desligarPasskey',
  'desbloquearComPasskey',
  'sairLimpando',
  'importarLegado',
  'carregarExemplo',
  'gravarExemplo',
  'apagarDados',
  'exportarBackup',
  'restaurarBackup',
  'importarPlanilhaPacientes',
  'salvarAgendaExterna',
  'desligarAgendaExterna',
  'salvarWhatsAppApi',
  'prepararAgendaPublica',
  'salvarAgendaPublica',
  'criarLinkAgenda',
  'mudarLinkAgenda',
  'esquecerAgendaPublica',
  'assinarPedidoAgenda',
  'receberPedidosAgenda',
  'receberReservasAgenda',
  'receberCaixaDaAgenda',
  'criarPedidoPaciente',
  'receberRespostas',
  'convidarArea',
  'liberarNaArea',
  'recolherDaArea',
  'desligarArea',
  'envelopesParaEnviar',
  'marcarEntregues',
  'salvarImagem',
  'removerImagem',
]);

/**
 * Tutorial: quem está em atendimento já tem as próximas semanas marcadas (mesmo dia da semana,
 * hora e valor da última sessão), para a agenda, a previsão e o "a marcar" aparecerem cheios.
 */
function marcarSessoesFuturas(b: Banco, hoje: string): void {
  const dia = 86_400_000;
  const base = Date.parse(`${hoje}T00:00:00Z`);
  const ativos = b.all<{
    paciente_id: string;
    data: string;
    hora_inicio: string | null;
    duracao_min: number | null;
    valor_centavos: number | null;
  }>(
    `SELECT s.paciente_id, s.data, s.hora_inicio, s.duracao_min, s.valor_centavos
       FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
      WHERE s.excluido_em IS NULL AND p.status = 'ativo'
        AND s.data = (SELECT max(data) FROM sessoes WHERE paciente_id = s.paciente_id AND excluido_em IS NULL)
        AND s.data >= ?`,
    [new Date(base - 21 * dia).toISOString().slice(0, 10)],
  );
  for (const a of ativos) {
    const semana = new Date(Date.parse(`${a.data}T00:00:00Z`)).getUTCDay();
    for (let k = 0; k < 28; k++) {
      const d = new Date(base + (k + 1) * dia);
      if (d.getUTCDay() !== semana) continue;
      criarSessao(b, a.paciente_id, {
        data: d.toISOString().slice(0, 10),
        hora_inicio: a.hora_inicio,
        duracao_min: a.duracao_min ?? 50,
        presenca: null,
        paga: null,
        valor_centavos: a.valor_centavos,
        objetivo: null,
        evolucao: null,
        observacoes: null,
      });
    }
  }
}

/** Monta o consultório inventado do tutorial (só em memória). */
function montarBancoDoTutorial(hoje: string): Banco {
  const exemplo = new sqlite3.oo1.DB(':memory:', 'c');
  let dados: Uint8Array;
  try {
    escreverBancoLegado(
      adaptarBancoWasm(exemplo),
      bancoDeExemplo({ hoje, pacientes: 24, cheio: true, semente: 9122026 }),
      'v1.0.6.0',
    );
    dados = sqlite3.capi.sqlite3_js_db_export(exemplo);
  } finally {
    exemplo.close();
  }
  const b = adaptarBancoWasm(new sqlite3.oo1.DB(':memory:', 'c'));
  aplicarMigracoes(b);
  instalarCaptura(b);
  migrarListasPorItem(b);
  garantirFormulariosPadrao(b);
  const origem = abrirCopiaSomenteLeitura(sqlite3, dados);
  try {
    semCaptura(b, () =>
      importarLegado(origem, b, {
        arquivoHash: hashArquivo(dados),
        nomeArquivo: `tutorial-${hoje}.db`,
      }),
    );
  } finally {
    origem.close();
  }
  marcarSessoesFuturas(b, hoje);
  return b;
}

/** O paciente do tutorial com mais sessões (para mostrar a ficha completa). */
function pacienteMaisCompleto(b: Banco): string | null {
  return (
    valor<string>(
      b,
      `SELECT p.id FROM pacientes p JOIN sessoes s ON s.paciente_id = p.id
        WHERE p.excluido_em IS NULL AND p.status = 'ativo' AND s.excluido_em IS NULL
        GROUP BY p.id ORDER BY count(*) DESC LIMIT 1`,
      [],
    ) ?? null
  );
}

/** Volta ao banco de verdade, fechando o inventado. */
function voltarDoTutorial(): void {
  if (!bancoReal) return;
  const inventado = banco;
  banco = bancoReal;
  bancoReal = null;
  inventado?.close();
}

const situacao = (): Situacao => (banco ? 'aberto' : lerCofre() ? 'bloqueado' : 'novo');

function aberto(): Banco {
  if (!banco) throw new ErroApp('bloqueado', 'O app está bloqueado.');
  return banco;
}

/**
 * Roda as conferências do formulário do paciente e, se mais de uma falhar, devolve todos os erros
 * de uma vez (cada um no seu campo), em vez de um por tentativa. Só grava se nenhuma falhar.
 */
function comTodosOsErros<T>(
  extras: Record<string, string> | undefined,
  conferencias: Array<() => void>,
  gravar: () => T,
): T {
  const erros: Record<string, string> = { ...extras };
  const juntar = (erro: unknown) => {
    if (!(erro instanceof ErroValidacao)) throw erro;
    for (const [k, v] of Object.entries(erro.erros)) erros[k] ??= v;
  };
  for (const conferir of conferencias) {
    try {
      conferir();
    } catch (erro) {
      juntar(erro);
    }
  }
  if (Object.keys(erros).length === 0) {
    try {
      return gravar();
    } catch (erro) {
      juntar(erro);
    }
  }
  throw new ErroValidacao(erros);
}

const tratadores: {
  [T in TipoPedido]: (d: Pedidos[T]['pedido']) => Promise<Pedidos[T]['resposta']>;
} = {
  // Prontuário e LGPD (grupo G).
  ...tratadoresConformidade(aberto),
  situacao: async () => situacao(),
  modoDeEntrada: async () => {
    const c = lerCofre();
    return !c
      ? null
      : pelaConta(c)
        ? { modo: 'conta', provedor: c.conta.provedor }
        : { modo: 'senha' };
  },
  entrarComConta: async ({ provedor, token, nome, senha, substituir, recomecar }) => {
    await prontoCaixa();
    const pasta = pastaDaNuvem(provedor, token);
    const cofre = lerCofre();
    if (cofre && !substituir) {
      if (!pelaConta(cofre)) {
        throw new ErroApp('com_senha', 'Este aparelho ainda abre com a senha. Digite-a uma vez.');
      }
      if (cofre.conta.provedor !== provedor) {
        throw new ErroApp(
          'outra_conta',
          `Este aparelho entra pela conta ${NOME_CONTA[cofre.conta.provedor]}.`,
        );
      }
      if (await aparelhoDesligado(pasta, cofre.conta.aparelho)) await apagarDesligado();
      try {
        const { chave } = await chaveDaConta(pasta, cofre.conta.chave);
        try {
          const chaveDados = await desembrulhar(cofre.dados, chave);
          if (banco) esquecer(chaveDados);
          else {
            banco = abrirPeloCofre(chaveDados);
            await trocarChaveSeAntiga(chave);
          }
        } finally {
          esquecer(chave);
        }
      } catch (erro) {
        erroDaConta(erro);
      }
      return 'aberto';
    }
    // Aparelho novo, ou trocando os dados daqui pelos que estão na conta.
    const nomeAparelho = nome.trim() || 'Este aparelho';
    const temConsultorio = (await pasta.listar(PASTA.cofres)).length > 0;
    if (temConsultorio) {
      try {
        await trocarPeloConsultorio(
          pasta,
          provedor,
          senha ? { senha } : { conta: true },
          nomeAparelho,
          aleatorio(32),
        );
      } catch (erro) {
        if (!(erro instanceof ErroSync && erro.codigo === 'sem_retrato')) throw erro;
        // O consultório da conta não terminou de ser criado (a internet caiu antes do retrato, num
        // aparelho que pode ainda ter os dados). Começar de novo só se ela escolher, e só num
        // aparelho sem dados (os daqui não se apagam).
        if (!recomecar || cofre) {
          throw new ErroApp(
            'consultorio_incompleto',
            'Esta conta tem um consultório do Psixia que não terminou de ser criado: falta a cópia do banco. Se ele foi começado em outro aparelho que ainda tem os dados, abra o Psixia nele com internet e depois entre aqui de novo. Se não, comece de novo nesta conta.',
          );
        }
      }
      if (!recomecar) {
        try {
          await sincronizador(pasta).sincronizar();
        } catch {
          // Já entrou; a próxima rodada tenta de novo.
        }
        return 'aberto';
      }
    }
    // A conta ainda não tem consultório (ou recomeça): começa um aqui, vazio.
    fecharBanco();
    await pool.wipeFiles();
    banco = abrirBancoCifrado(aleatorio(32));
    garantirFormulariosPadrao(banco);
    await criarConsultorioPelaConta(pasta, provedor, nomeAparelho, { substituir: temConsultorio });
    return 'aberto';
  },
  passarParaConta: async ({ provedor, token, nome }) => {
    await prontoCaixa();
    const b = aberto();
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    if (pelaConta(cofre)) return true;
    const pasta = pastaDaNuvem(provedor, token);
    // Abriu com a senha, sem a conta: se foi desligado em outro aparelho, apaga aqui.
    const eu = identidadeDoAparelho(b);
    if (eu && (await aparelhoDesligado(pasta, eu.id))) await apagarDesligado();
    if (chaveAtual(b)) {
      // Já sincroniza: precisa ser a mesma conta, e o consultório inteiro passa a entrar por ela.
      await conferirConta(pasta, token);
      try {
        await sincronizador(pasta).sincronizar();
      } catch (erro) {
        if (!(erro instanceof ErroSync)) throw erro;
      }
      const atual = chaveAtual(b);
      if (!atual || cofreConhecido(b)?.chave !== atual.id) {
        throw new ErroApp(
          'outra_conta',
          'Os dados deste aparelho sincronizam por outra conta. Entre com a conta da sincronização (Configurações › Sincronização mostra qual é).',
        );
      }
      esquecer(atual.chave);
      pedirCofreNovo(b, { conta: true });
      await sincronizador(pasta).sincronizar();
    } else {
      if ((await pasta.listar(PASTA.cofres)).length > 0) {
        throw new ErroSync(
          'nuvem_ja_tem_consultorio',
          'Esta conta já tem dados do Psixia, de outro aparelho.',
        );
      }
      garantirFormulariosPadrao(b);
      await sincronizador(pasta).criarConsultorio({ conta: true }, nome.trim() || 'Este aparelho');
    }
    const atual = chaveAtual(b);
    if (!atual) throw new Error('A chave do consultório não ficou guardada.');
    gravarCofre(await cofrePelaConta(provedor, atual, cofre.passkeys));
    esquecer(atual.chave);
    b.run("DELETE FROM sync_local WHERE chave = 'kit.chave'");
    return true;
  },
  renovacaoDaConta: async () =>
    valor<string>(aberto(), "SELECT valor FROM sync_local WHERE chave = 'conta.renovacao'") ?? null,
  guardarRenovacaoDaConta: async ({ renovacao }) => {
    const b = aberto();
    if (renovacao) {
      b.run("INSERT OR REPLACE INTO sync_local (chave, valor) VALUES ('conta.renovacao', ?)", [
        renovacao,
      ]);
    } else b.run("DELETE FROM sync_local WHERE chave = 'conta.renovacao'");
    return true;
  },
  renovacaoDoEmail: async ({ provedor }) =>
    valor<string>(aberto(), 'SELECT valor FROM sync_local WHERE chave = ?', [
      `email.renovacao.${provedor}`,
    ]) ?? null,
  guardarRenovacaoDoEmail: async ({ provedor, renovacao }) => {
    const chave = `email.renovacao.${provedor}`;
    const b = aberto();
    if (renovacao) {
      b.run('INSERT OR REPLACE INTO sync_local (chave, valor) VALUES (?, ?)', [chave, renovacao]);
    } else b.run('DELETE FROM sync_local WHERE chave = ?', [chave]);
    return true;
  },
  legadoParaTeste: async ({ senha, provedor, token, nome }) => {
    if (!__TESTE__ || lerCofre()) throw new ErroApp('teste', 'Só nos testes, num aparelho vazio.');
    await pool.wipeFiles();
    const { cofre, chaveDados } = await criarCofre(senha);
    // Como os aparelhos de antes: a chave ainda não foi trocada (trocaDeChave.ts).
    banco = abrirBancoCifrado(chaveDados, undefined, ARQUIVO_BANCO_ANTIGO);
    gravarCofre(cofre);
    if (provedor && token) {
      garantirFormulariosPadrao(banco);
      await sincronizador(pastaDaNuvem(provedor, token)).criarConsultorio(senha, nome);
    }
    fecharBanco();
    return 'bloqueado';
  },
  arquivosParaTeste: async ({ antigo, queda }) => {
    if (!__TESTE__) throw new ErroApp('teste', 'Só nos testes.');
    quedaNaTroca = queda ?? null;
    if (antigo) {
      // Volta o banco aberto ao arquivo de antes, com a mesma chave: um aparelho de antes da troca.
      if (!bruto || !chaveAberta || arquivoAberto !== ARQUIVO_BANCO_NOVO) {
        throw new ErroApp('teste', 'Só com o banco novo aberto.');
      }
      const chave = chaveAberta.slice();
      const copia = gravarCopiaConferida(
        sqlite3,
        abrirConexaoCifrada,
        (a) => existe(a) && pool.unlink(a),
        bruto,
        ARQUIVO_BANCO_ANTIGO,
        chave,
      );
      fecharBanco();
      pool.unlink(ARQUIVO_BANCO_NOVO);
      banco = usarConexao(copia, chave, ARQUIVO_BANCO_ANTIGO);
    }
    return pool.getFileNames().filter((a) => a.endsWith('.db') && a !== ARQUIVO_COFRE);
  },
  desbloquear: async ({ senha }) => {
    const cofre = lerCofre();
    if (!cofre) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    if (pelaConta(cofre)) throw new ErroApp('pela_conta', 'Este aparelho entra pela conta.');
    try {
      // A senha é conferida sempre, mesmo com o banco já aberto: "aberto" só sai com a senha certa.
      const chave = await abrirCofre(cofre, senha);
      if (banco) esquecer(chave);
      else banco = abrirPeloCofre(chave);
    } catch (erro) {
      if (erro instanceof SenhaErrada) throw new ErroApp('senha_errada', 'Senha errada.');
      throw erro;
    }
    return 'aberto';
  },
  bloquear: async () => {
    voltarDoTutorial();
    fecharBanco();
    return situacao();
  },
  prontoParaSair: async () => prontoParaSair(aberto()),
  sairLimpando: async ({ mesmoComPendencias }) => {
    const b = aberto();
    // Uma rodada no meio terminaria escrevendo no banco que está sendo apagado.
    await rodadaEmAndamento?.catch(() => undefined);
    if (!mesmoComPendencias) {
      const p = prontoParaSair(b);
      if (!p.ligada || p.pendentes > 0 || p.retratoPendente || p.cofrePendente) {
        throw new ErroApp(
          'pendente',
          'Ainda há dados deste aparelho que não foram para a nuvem. Nada foi apagado.',
        );
      }
    }
    // Só os arquivos deste navegador (banco, cofre, ensaio de restauração). A pasta do Psixia no
    // Google Drive ou no OneDrive não é lida nem escrita aqui: nenhuma chamada à nuvem.
    fecharBanco();
    await pool.wipeFiles();
    // Solta os arquivos e apaga a pasta do SQLite no OPFS; a tela recarrega logo depois.
    await pool.removeVfs();
    return true;
  },
  chaveDaAba: async () => {
    if (!banco || !chaveAberta) throw new ErroApp('bloqueado', 'O app está bloqueado.');
    return chaveAberta.slice().buffer;
  },
  abrirPelaAba: async ({ chave }) => {
    if (banco) return 'aberto';
    if (!lerCofre()) throw new ErroApp('sem_banco', 'Ainda não há banco neste aparelho.');
    // Chave errada (de outro banco, de antes de restaurar um backup): o SQLite recusa ao abrir.
    banco = abrirBancoCifrado(new Uint8Array(chave));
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
      const chaveDados = await desembrulhar(passkey.chaveEmbrulhada, chave);
      if (banco) esquecer(chaveDados);
      else {
        banco = abrirPeloCofre(chaveDados);
        const consultorio = pelaConta(cofre) ? chaveGuardada(banco, cofre.conta.chave) : null;
        if (consultorio) {
          try {
            await trocarChaveSeAntiga(consultorio, { id, chave });
          } finally {
            esquecer(consultorio);
          }
        }
      }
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
  vazio: async () => bancoVazio(aberto()),
  importarLegado: async ({ bytes, nome }) => importarBytes(new Uint8Array(bytes), nome),
  previaImportacao: async ({ bytes }) => {
    const dados = new Uint8Array(bytes);
    conferirCabecalho(dados);
    const origem = abrirCopiaSomenteLeitura(sqlite3, dados);
    try {
      return previaImportacao(origem, aberto());
    } finally {
      origem.close();
    }
  },
  entrarTutorial: async ({ hoje }) => {
    const real = aberto();
    if (!bancoReal) {
      // Uma rodada da nuvem no meio terminaria escrevendo no banco inventado.
      await rodadaEmAndamento?.catch(() => undefined);
      const inventado = montarBancoDoTutorial(hoje);
      // Os dados profissionais de verdade (preenchidos no começo do tutorial) aparecem nos
      // documentos e no alto da tela também com os pacientes inventados.
      const prof = obterProfissional(real);
      if (prof) salvarProfissional(inventado, prof);
      bancoReal = real;
      banco = inventado;
    }
    return { paciente: pacienteMaisCompleto(aberto()) };
  },
  sairTutorial: async ({ levarPaciente }) => {
    if (!bancoReal) return { levado: null };
    let levado: string | null = null;
    let erro: string | undefined;
    const p = levarPaciente ? obterPaciente(aberto(), levarPaciente) : null;
    if (p) {
      // O paciente cadastrado no tutorial vai para os dados de verdade (sem convênio: os do
      // tutorial são inventados).
      const dados: DadosPaciente = {
        nome: p.nome,
        nascimento: p.nascimento,
        sexo: p.sexo,
        escolaridade: p.escolaridade,
        formacao: p.formacao,
        profissao: p.profissao,
        nacionalidade: p.nacionalidade,
        naturalidade: p.naturalidade,
        cpf: p.cpf,
        email: p.email,
        celular: p.celular,
        valor_sessao_centavos: p.valor_sessao_centavos,
        status: p.status,
        contato_nome: p.contato_nome,
        contato_telefone: p.contato_telefone,
        pagador_nome: p.pagador_nome ?? null,
        pagador_cpf: p.pagador_cpf ?? null,
      };
      try {
        levado = criarPaciente(bancoReal, dados);
      } catch (e) {
        erro = (e as Error).message;
      }
    }
    voltarDoTutorial();
    return erro ? { levado, erro } : { levado };
  },
  carregarExemplo: async ({ hoje }) => {
    // O banco de exemplo é montado aqui, no formato do app antigo, e entra pelo mesmo caminho de
    // quem importa o minhaclinica.db: o migrador e a conferência valem para ele também.
    const db = new sqlite3.oo1.DB(':memory:', 'c');
    let dados: Uint8Array;
    try {
      escreverBancoLegado(adaptarBancoWasm(db), bancoDeExemplo({ hoje }), 'v1.0.6.0');
      dados = sqlite3.capi.sqlite3_js_db_export(db);
    } finally {
      db.close();
    }
    return importarBytes(dados, `minhaclinica-exemplo-${hoje}.db`);
  },
  contarDados: async () => contarDadosDePacientes(aberto()),
  apagarDados: async ({ provedor, token, nome }) => {
    const b = aberto();
    const antes = lerCofre();
    if (antes && pelaConta(antes) && antes.conta.provedor !== provedor) {
      throw new ErroApp(
        'outra_conta',
        `Entre com a conta ${NOME_CONTA[antes.conta.provedor]}, a deste consultório.`,
      );
    }
    // Uma sincronização no meio poderia trazer de volta o que está sendo apagado.
    await rodadaEmAndamento?.catch(() => undefined);
    await prontoCaixa();
    const pasta = pastaDaNuvem(provedor, token);
    // Antes de apagar, confere que a nuvem responde e é a conta deste consultório: sem ela, nada é
    // apagado.
    await conferirConta(pasta, token);
    const substituir = (await pasta.listar(PASTA.cofres)).length > 0;
    const apagado = semCaptura(b, () => apagarDadosDePacientes(b));
    // Como ao restaurar um backup: o consultório recomeça (vazio) numa chave nova, a cópia da nuvem
    // é trocada por ele e os outros aparelhos baixam o consultório vazio na próxima sincronização.
    const nomeAparelho = nome.trim() || 'Este aparelho';
    esquecerSincronizacao(b);
    lembrarNome(b, nomeAparelho);
    try {
      await criarConsultorioPelaConta(pasta, provedor, nomeAparelho, {
        substituir,
        passkeys: antes?.passkeys,
      });
    } catch (erro) {
      // Já apagou aqui: a próxima rodada termina na nuvem (`religar`).
      if (!precisaReligar()) throw erro;
    }
    return apagado;
  },
  gravarExemplo: async ({ pacientes }) => {
    semCaptura(aberto(), () => gravarExemplo(aberto(), pacientes));
    pedirRetrato(aberto());
    return true;
  },
  listarPacientes: async () => listarPacientes(aberto()),
  inativarAusentes: async ({ hoje }) => inativarAusentes(aberto(), hoje),
  exportarBackup: async () => {
    const b = aberto();
    const cofre = lerCofre();
    if (!cofre || !bruto || !chaveAberta) throw new ErroApp('bloqueado', 'O app está bloqueado.');
    const agora = new Date();
    // Bytes do banco já decifrados pelo SQLite3MC; o backup cifra tudo de novo com a mesma chave.
    const plano = sqlite3.capi.sqlite3_js_db_export(bruto);
    try {
      const arquivo = await montarBackup(
        pelaConta(cofre)
          ? {
              conta: {
                provedor: cofre.conta.provedor,
                chave: cofre.conta.chave,
                dados: cofre.dados,
              },
            }
          : { cofre },
        chaveAberta,
        plano,
        agora,
      );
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
    return { criadoEm: cabecalho.criadoEm, pelaConta: cabecalho.conta?.provedor ?? null };
  },
  restaurarBackup: async ({ bytes, senha, provedor, token, nome }) => {
    await prontoCaixa();
    const arquivo = new Uint8Array(bytes);
    const { cabecalho } = lerCabecalhoBackup(arquivo);
    const pasta = pastaDaNuvem(provedor, token);
    let bytesBanco: Uint8Array;
    if (cabecalho.conta) {
      if (cabecalho.conta.provedor !== provedor) {
        throw new ErroApp(
          'outra_conta',
          `Este backup abre pela conta ${NOME_CONTA[cabecalho.conta.provedor]}.`,
        );
      }
      try {
        const { chave } = await chaveDaConta(pasta, cabecalho.conta.chave);
        const chaveDados = await desembrulhar(cabecalho.conta.dados, chave);
        esquecer(chave);
        try {
          bytesBanco = (await abrirBackupComChave(arquivo, chaveDados)).banco;
        } finally {
          esquecer(chaveDados);
        }
      } catch (erro) {
        if (erro instanceof ErroSync && erro.codigo === 'sem_conta') {
          throw new ErroApp('outra_conta', 'Este backup é de outra conta. Entre com a conta dele.');
        }
        throw erro;
      }
    } else {
      try {
        const aberto = await abrirBackup(arquivo, senha ?? '');
        esquecer(aberto.chaveDados);
        bytesBanco = aberto.banco;
      } catch (erro) {
        if (erro instanceof SenhaErrada) {
          throw new ErroApp(
            'senha_errada',
            'Senha errada: use a senha de quando o backup foi feito.',
          );
        }
        throw erro;
      }
    }
    try {
      conferirBancoDoBackup(bytesBanco);
      // A parte que depende da nuvem vem antes de trocar o banco daqui: com a internet caindo aqui,
      // o aparelho continua como estava.
      await conferirConta(pasta, token);
      const substituir = (await pasta.listar(PASTA.cofres)).length > 0;
      const antes = lerCofre();
      // Mesmo aparelho: a mesma chave dos dados (a digital continua valendo). Aparelho novo: outra.
      const chave = chaveAberta ? chaveAberta.slice() : aleatorio(32);
      // Ensaio num arquivo à parte: se algo der errado aqui, o aparelho continua como estava.
      if (pool.getFileNames().includes(ARQUIVO_ENSAIO)) pool.unlink(ARQUIVO_ENSAIO);
      const ensaio = abrirConexaoCifrada(ARQUIVO_ENSAIO, chave);
      try {
        preencherComBackup(ensaio, bytesBanco);
      } finally {
        ensaio.close();
        pool.unlink(ARQUIVO_ENSAIO);
      }
      const passkeys = chaveAberta ? antes?.passkeys : undefined;
      // Uma rodada no meio terminaria escrevendo no banco que está sendo trocado.
      await rodadaEmAndamento?.catch(() => undefined);
      // Mesma chave, mesmo arquivo (veja `trocarPeloConsultorio`).
      const destino = chaveAberta ? arquivoAberto : ARQUIVO_BANCO_NOVO;
      fecharBanco();
      if (!antes) await pool.wipeFiles();
      apagarArquivosDoBanco();
      banco = abrirBancoCifrado(chave, (db) => preencherComBackup(db, bytesBanco), destino);
      // O backup é uma foto antiga: o consultório recomeça a partir dela, numa chave nova, e os
      // outros aparelhos trocam os dados deles por estes na próxima sincronização.
      const nomeAparelho = nome.trim() || 'Este aparelho';
      esquecerSincronizacao(banco);
      lembrarNome(banco, nomeAparelho);
      try {
        await criarConsultorioPelaConta(pasta, provedor, nomeAparelho, { substituir, passkeys });
      } catch (erro) {
        // Já restaurou aqui e abre pela conta: a próxima rodada termina na nuvem (`religar`).
        if (!precisaReligar()) throw erro;
      }
      return 'aberto';
    } finally {
      bytesBanco.fill(0);
    }
  },
  obterPaciente: async ({ id }) => obterPaciente(aberto(), id),
  criarPaciente: async ({ dados, errosExtras }) =>
    comTodosOsErros(
      errosExtras,
      [() => exigirCpf(dados), () => exigirContato(dados), () => validarPaciente(dados)],
      () => criarPaciente(aberto(), dados),
    ),
  editarPaciente: async ({ id, dados, errosExtras }) => {
    comTodosOsErros(
      errosExtras,
      [
        () => exigirCpf(dados, obterPaciente(aberto(), id)?.cpf ?? null),
        () => exigirContato(dados, obterPaciente(aberto(), id) ?? { email: null, celular: null }),
        () => validarPaciente(dados, cadastroGravado(aberto(), id)),
      ],
      () => editarPaciente(aberto(), id, dados),
    );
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
  guardarLinksReuniao: async ({ links }) => guardarLinksReuniao(aberto(), links),
  arquivarSessoes: async ({ ids }) => {
    arquivarSessoes(aberto(), ids);
    return true;
  },
  definirValor: async ({ ids, centavos }) => {
    definirValor(aberto(), ids, centavos);
    return true;
  },
  marcarPagas: async ({ ids, paga, pagoEm }) => {
    marcarPagas(aberto(), ids, paga, new Date(), pagoEm);
    return true;
  },
  listarPacotes: async ({ pacienteId }) => listarPacotes(aberto(), pacienteId),
  criarPacote: async ({ pacienteId, dados }) => criarPacote(aberto(), pacienteId, dados),
  encerrarPacote: async ({ id, encerrado }) => {
    encerrarPacote(aberto(), id, encerrado);
    return true;
  },
  apagarPacote: async ({ id }) => {
    apagarPacote(aberto(), id);
    return true;
  },
  marcarParcelas: async ({ ids, paga, pagoEm }) => {
    marcarParcelas(aberto(), ids, paga, new Date(), pagoEm);
    return true;
  },
  obterParcela: async ({ id }) => obterParcela(aberto(), id),
  obterPix: async () => obterPix(aberto()),
  salvarPix: async ({ dados }) => {
    salvarPix(aberto(), dados);
    return true;
  },
  marcarLancadoReceitaSaude: async ({ ids, em }) => {
    marcarLancadoReceitaSaude(aberto(), ids, em);
    return true;
  },
  definirDataPagamento: async ({ ids, data }) => {
    definirDataPagamento(aberto(), ids, data);
    return true;
  },
  marcarNfseEmitida: async ({ ids, numero, em }) => {
    marcarNfseEmitida(aberto(), ids, numero, em);
    return true;
  },
  obterFormulario: async ({ pacienteId, modelo }) => obterFormulario(aberto(), pacienteId, modelo),
  salvarFormulario: async ({ pacienteId, modelo, valores }) => {
    salvarFormulario(aberto(), pacienteId, modelo, valores, new Date(), hojeLocal());
    return true;
  },
  conteudoRelatorio: async ({ pacienteId, modelo, opcoes }) =>
    conteudoRelatorio(aberto(), pacienteId, modelo, opcoes),
  listarModelos: async () => modelos.listarModelos(aberto()),
  obterModelo: async ({ id }) => modelos.obterModelo(aberto(), id),
  criarModelo: async ({ nome }) => modelos.criarModelo(aberto(), nome),
  renomearModelo: async ({ id, nome }) => {
    modelos.renomearModelo(aberto(), id, nome);
    return true;
  },
  arquivarModelo: async ({ id, arquivar }) => {
    modelos.arquivarModelo(aberto(), id, arquivar);
    return true;
  },
  criarSecao: async ({ modeloId, titulo }) => modelos.criarSecao(aberto(), modeloId, titulo),
  renomearSecao: async ({ id, titulo }) => {
    modelos.renomearSecao(aberto(), id, titulo);
    return true;
  },
  arquivarSecao: async ({ id, arquivar }) => {
    modelos.arquivarSecao(aberto(), id, arquivar);
    return true;
  },
  moverSecao: async ({ id, antesDe }) => {
    modelos.moverSecao(aberto(), id, antesDe);
    return true;
  },
  criarCampo: async ({ secaoId, dados }) => modelos.criarCampo(aberto(), secaoId, dados),
  editarCampo: async ({ id, dados }) => {
    modelos.editarCampo(aberto(), id, dados);
    return true;
  },
  arquivarCampo: async ({ id, arquivar }) => {
    modelos.arquivarCampo(aberto(), id, arquivar);
    return true;
  },
  excluirCampo: async ({ id }) => {
    modelos.excluirCampo(aberto(), id);
    return true;
  },
  moverCampo: async ({ id, secaoId, antesDe }) => {
    modelos.moverCampo(aberto(), id, secaoId, antesDe);
    return true;
  },
  palavrasFrequentes: async (filtro) => palavrasFrequentes(aberto(), filtro),
  palavrasIgnoradas: async () => palavrasIgnoradas(aberto()),
  vozesTranscricao: async () => vozesTranscricao(aberto()),
  salvarVozesTranscricao: async ({ vozes }) => {
    salvarVozesTranscricao(aberto(), vozes);
    return true;
  },
  obterAtendimento: async () => obterAtendimento(aberto()),
  salvarTiposPaciente: async ({ tipos }) => {
    salvarTipos(aberto(), tipos);
    return true;
  },
  salvarConvenio: async ({ id, dados }) => salvarConvenio(aberto(), id, dados),
  excluirConvenio: async ({ id }) => {
    excluirConvenio(aberto(), id);
    return true;
  },
  listarQuestionarios: async () => questionarios.listarQuestionarios(aberto()),
  obterQuestionario: async ({ id }) => questionarios.obterQuestionario(aberto(), id),
  criarQuestionario: async (pedido) => questionarios.criarQuestionario(aberto(), pedido),
  salvarQuestionario: async ({ id, dados }) => {
    questionarios.salvarQuestionario(aberto(), id, dados);
    return true;
  },
  arquivarQuestionario: async ({ id, arquivar }) => {
    questionarios.arquivarQuestionario(aberto(), id, arquivar);
    return true;
  },
  excluirQuestionario: async ({ id }) => {
    questionarios.excluirQuestionario(aberto(), id);
    return true;
  },
  listarAplicacoes: async ({ pacienteId }) => questionarios.listarAplicacoes(aberto(), pacienteId),
  obterAplicacao: async ({ id }) => questionarios.obterAplicacao(aberto(), id),
  salvarAplicacao: async (pedido) => questionarios.salvarAplicacao(aberto(), pedido),
  excluirAplicacao: async ({ id }) => {
    questionarios.excluirAplicacao(aberto(), id);
    return true;
  },
  criarPedidoPaciente: async (pedido) => envelope.criarPedido(aberto(), pedido),
  linkDoPedido: async ({ id }) => envelope.linkDoPedido(aberto(), id),
  listarPedidosPaciente: async ({ pacienteId }) => envelope.listarPedidos(aberto(), pacienteId),
  cancelarPedidoPaciente: async ({ id }) => {
    envelope.cancelarPedido(aberto(), id);
    return true;
  },
  apagarPedidoPaciente: async ({ id }) => {
    envelope.apagarPedido(aberto(), id);
    return true;
  },
  // Área do paciente (ADR 0029): o mesmo recebimento, mais a resposta ao convite.
  receberRespostas: async ({ texto }) => areaPaciente.receberNaArea(aberto(), texto),
  decidirCampos: async ({ pedidoId, decisoes }) => {
    envelope.decidirCampos(aberto(), pedidoId, decisoes);
    return true;
  },
  diarioDoPaciente: async ({ pacienteId }) => envelope.diarioDoPaciente(aberto(), pacienteId),
  tarefasDaBiblioteca: async () => envelope.tarefasDaBiblioteca(aberto()),
  salvarTarefas: async ({ tarefas }) => {
    envelope.salvarTarefas(aberto(), tarefas);
    return true;
  },
  listarMetas: async ({ pacienteId }) => clinico.listarMetas(aberto(), pacienteId),
  salvarMeta: async (pedido) => clinico.salvarMeta(aberto(), pedido),
  criarMetas: async ({ pacienteId, metas, origem }) =>
    clinico.criarMetas(aberto(), pacienteId, metas, origem),
  excluirMeta: async ({ id }) => {
    clinico.excluirMeta(aberto(), id);
    return true;
  },
  acompanhamentoDaSessao: async ({ sessaoId }) =>
    clinico.acompanhamentoDaSessao(aberto(), sessaoId),
  salvarAcompanhamento: async (pedido) => {
    clinico.salvarAcompanhamento(aberto(), pedido);
    return true;
  },
  listarAliancas: async ({ pacienteId }) => clinico.listarAliancas(aberto(), pacienteId),
  listarHorasSupervisao: async () => clinico.listarHorasSupervisao(aberto()),
  salvarHoraSupervisao: async ({ id, dados }) => clinico.salvarHoraSupervisao(aberto(), id, dados),
  excluirHoraSupervisao: async ({ id }) => {
    clinico.excluirHoraSupervisao(aberto(), id);
    return true;
  },
  preferenciasEvolucao: async () => clinico.preferenciasEvolucao(aberto()),
  salvarPreferenciasEvolucao: async ({ preferencias }) => {
    clinico.salvarPreferenciasEvolucao(aberto(), preferencias);
    return true;
  },
  salvarPalavrasIgnoradas: async ({ palavras }) => {
    salvarPalavrasIgnoradas(aberto(), palavras);
    return true;
  },
  obterCampanhas: async () => obterCampanhas(aberto()),
  salvarCampanha: async ({ campanha }) => salvarCampanha(aberto(), campanha),
  apagarCampanha: async ({ id }) => {
    apagarCampanha(aberto(), id);
    return true;
  },
  salvarCategorias: async ({ categorias }) => salvarCategorias(aberto(), categorias),
  registrarContatos: async ({ contatos }) => {
    registrarContatos(aberto(), contatos);
    return true;
  },
  restaurarSugeridas: async () => {
    restaurarSugeridas(aberto());
    return true;
  },
  definirNaoContatar: async ({ pacienteId, dia }) => {
    definirNaoContatar(aberto(), pacienteId, dia);
    return true;
  },
  salvarWhatsAppApi: async ({ config }) => {
    salvarWhatsAppApi(aberto(), config);
    return true;
  },
  exportarPlanilha: async ({ tipo, filtro }) => exportarPlanilha(aberto(), tipo, filtro),
  importarPlanilhaPacientes: async ({ texto }) => importarPlanilhaPacientes(aberto(), texto),
  moverSessao: async ({ id, data, hora }) => {
    moverSessao(aberto(), id, data, hora);
    return true;
  },
  marcarPresenca: async ({ ids, presenca }) => {
    marcarPresenca(aberto(), ids, presenca);
    return true;
  },
  listarLixeira: async () => listarLixeira(aberto(), hojeLocal()),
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
  obterArrumacao: async () => obterArrumacao(aberto()),
  salvarArrumacao: async ({ arrumacao }) => {
    salvarArrumacao(aberto(), arrumacao);
    return true;
  },
  listarModelosDocumento: async () => listarModelosDocumento(aberto()),
  obterModeloDocumento: async ({ id }) => obterModeloDocumento(aberto(), id),
  modeloDocumentoAtivo: async ({ tipo }) => modeloAtivo(aberto(), tipo),
  salvarModeloDocumento: async ({ dados, id }) => salvarModeloDocumento(aberto(), dados, id),
  arquivarModeloDocumento: async ({ id, arquivar }) => {
    arquivarModeloDocumento(aberto(), id, arquivar);
    return true;
  },
  obterAgendasExternas: async () => obterAgendasExternas(aberto()),
  salvarAgendaExterna: async ({ agenda }) => {
    salvarAgendaExterna(aberto(), agenda);
    return true;
  },
  desligarAgendaExterna: async ({ provedor }) => {
    desligarAgendaExterna(aberto(), provedor);
    return true;
  },
  obterTratamento: async () => obterTratamento(aberto()),
  salvarTratamento: async (t) => {
    salvarTratamento(aberto(), t);
    return true;
  },
  obterIdentidade: async () => obterIdentidade(aberto()),
  salvarIdentidade: async (id) => {
    salvarIdentidade(aberto(), id);
    return true;
  },
  // ─── Despesas, impostos e formação (grupo B, 06/11/2026) ───
  listarDespesas: async ({ ano }) => despesas.listarDespesas(aberto(), ano),
  salvarDespesa: async (pedido) => despesas.salvarDespesa(aberto(), pedido),
  excluirDespesa: async ({ id }) => {
    despesas.excluirDespesa(aberto(), id);
    return true;
  },
  lancarRecorrentes: async ({ mes }) => despesas.lancarRecorrentes(aberto(), mes),
  obterArquivo: async ({ id }) => despesas.obterArquivo(aberto(), id),
  listarFormacoes: async () => despesas.listarFormacoes(aberto()),
  salvarFormacao: async (pedido) => despesas.salvarFormacao(aberto(), pedido),
  excluirFormacao: async ({ id }) => {
    despesas.excluirFormacao(aberto(), id);
    return true;
  },
  obterFiscal: async () => despesas.obterFiscal(aberto()),
  salvarFiscal: async ({ config }) => {
    despesas.salvarFiscal(aberto(), config);
    return true;
  },
  tiposForaDoCarneLeao: async () => {
    const b = aberto();
    return [...despesas.tiposForaDoCarneLeao(b, despesas.obterFiscal(b))];
  },
  pacoteContador: async ({ ano, mes }) => despesas.pacoteContador(aberto(), ano, mes),
  obterImagens: async () => obterImagens(aberto()),
  salvarImagem: async ({ tipo, imagem }) => {
    await salvarImagem(aberto(), tipo, imagem);
    return true;
  },
  removerImagem: async ({ tipo }) => {
    removerImagem(aberto(), tipo);
    return true;
  },
  registrarDocumento: async ({ pacienteId, dados, modelo, registro }) =>
    registrarDocumento(aberto(), pacienteId, dados, new Date(), modelo, registro),
  listarDocumentosEmitidos: async ({ pacienteId }) =>
    listarDocumentosEmitidos(aberto(), pacienteId),
  obterDocumentoEmitido: async ({ id }) => obterDocumentoEmitido(aberto(), id),
  // ─── Documentos no padrão do CFP: registro, assinatura e rede (grupo C) ───
  registrarEntrega: async ({ id, entrega }) => {
    registrarEntrega(aberto(), id, entrega);
    return true;
  },
  registrarDevolutiva: async ({ id, devolutiva }) => {
    registrarDevolutiva(aberto(), id, devolutiva);
    return true;
  },
  anexarAssinado: async ({ id, pdf }) => {
    await anexarAssinado(aberto(), id, pdf);
    return true;
  },
  removerAssinado: async ({ id }) => {
    removerAssinado(aberto(), id);
    return true;
  },
  obterAssinado: async ({ id }) => obterAssinado(aberto(), id),
  listarRede: async () => rede.listarRede(aberto()),
  obterContatoRede: async ({ id }) => rede.obterContatoRede(aberto(), id),
  salvarContatoRede: async ({ dados, id }) => rede.salvarContatoRede(aberto(), dados, id),
  arquivarContatoRede: async ({ id, arquivar }) => {
    rede.arquivarContatoRede(aberto(), id, arquivar);
    return true;
  },
  excluirContatoRede: async ({ id }) => {
    rede.excluirContatoRede(aberto(), id);
    return true;
  },
  syncSituacao: async () => {
    const s = situacaoSync(aberto());
    // Uma restauração parou no meio: a sincronização volta na próxima rodada (`religar`).
    return !s.ligada && precisaReligar() ? { ...s, ligada: true } : s;
  },
  syncNuvemTemConsultorio: async ({ provedor, token }) =>
    (await pastaDaNuvem(provedor, token).listar(PASTA.cofres)).length > 0,
  syncConferirConta: async ({ provedor, token }) => {
    await conferirConta(pastaDaNuvem(provedor, token), token);
    return true;
  },
  syncRodar: async ({ provedor, token, pesado }) => {
    const atual = rodadaEmAndamento;
    if (atual) {
      // Pedido no meio de uma rodada (o "manda ao sair", logo depois de gravar): o que ficou por
      // enviar (gravado depois da fase de envio dela) vai numa rodada logo em seguida.
      const r = await atual;
      if (!banco || prontoParaSair(banco).pendentes === 0) return r;
      return tratadores.syncRodar({ provedor, token, pesado });
    }
    rodadaEmAndamento ??= (async (): Promise<Resumo> => {
      const pasta = pastaDaNuvem(provedor, token);
      await conferirConta(pasta, token);
      await religar(pasta, provedor);
      try {
        const r = await sincronizador(pasta).sincronizar({ pesado: pesado ?? true });
        // O pacote que desliga este aparelho pode ter chegado nesta rodada.
        await apagarSeDesligado(pasta, provedor);
        await alinharCofreComConta(provedor);
        return r;
      } catch (erro) {
        if (erro instanceof ErroSync && erro.codigo === 'desligado') {
          await apagarSeDesligado(pasta, provedor);
        }
        if (!(erro instanceof ErroSync && erro.codigo === 'restaurado') || !chaveAberta) {
          throw erro;
        }
        // Um backup foi restaurado em outro aparelho: os dados daqui viram os dele.
        const nome = identidadeDoAparelho(aberto())?.nome ?? 'Este aparelho';
        await trocarPeloConsultorio(
          pasta,
          provedor,
          { conta: true },
          nome,
          chaveAberta.slice(),
          lerCofre()?.passkeys,
        );
        return {
          enviadas: 0,
          recebidas: 0,
          recusados: [],
          conflitos: 0,
          relogioAdiantado: false,
          retratoEnviado: false,
          senhaTrocada: false,
          trocado: true,
        };
      }
    })().finally(() => {
      rodadaEmAndamento = null;
    });
    return rodadaEmAndamento;
  },
  syncDesligarAparelho: async ({ provedor, token, aparelho }) => {
    const b = aberto();
    const pasta = pastaDaNuvem(provedor, token);
    await conferirConta(pasta, token);
    await sincronizador(pasta).desligarAparelho(aparelho, {
      conta: true,
    });
    return situacaoSync(b);
  },
  conferirDesligado: async ({ provedor, token }) => {
    const b = aberto();
    const cofre = lerCofre();
    // Aparelho de antes de 28/10 (abre com a senha): o id dele está no banco.
    const aparelho = pelaConta(cofre)
      ? cofre.conta.provedor === provedor
        ? cofre.conta.aparelho
        : null
      : identidadeDoAparelho(b)?.id;
    if (!aparelho || !(await aparelhoDesligado(pastaDaNuvem(provedor, token), aparelho))) {
      return false;
    }
    // Uma rodada no meio terminaria escrevendo no banco que está sendo apagado.
    await rodadaEmAndamento?.catch(() => undefined);
    return apagarDesligado();
  },
  conflitos: async () => conflitosComContexto(aberto()),
  resolverConflito: async ({ tabela, registro, campo, texto }) => {
    const b = aberto();
    const eu = identidadeDoAparelho(b);
    if (!eu) throw new ErroApp('nao_configurado', 'A sincronização não está ligada.');
    resolverConflito(b, eu.id, { tabela, registro, campo }, texto);
    return true;
  },
  // ─── Grupo F: agenda, WhatsApp e convênios (06/11) ───
  marcarConfirmada: async ({ ids, confirmada }) => {
    marcarConfirmada(aberto(), ids, confirmada);
    return true;
  },
  listarEspera: async () => listarEspera(aberto()),
  salvarEspera: async ({ id, dados }) => salvarEspera(aberto(), id, dados),
  resolverEspera: async ({ id, dia, pacienteId }) => {
    resolverEspera(aberto(), id, dia, pacienteId);
    return true;
  },
  marcarAvisadoEspera: async ({ id, dia }) => {
    marcarAvisado(aberto(), id, dia);
    return true;
  },
  excluirEspera: async ({ id }) => {
    excluirEspera(aberto(), id);
    return true;
  },
  listarAutorizacoes: async ({ pacienteId }) => listarAutorizacoes(aberto(), pacienteId),
  salvarAutorizacao: async ({ id, dados }) => salvarAutorizacao(aberto(), id, dados),
  excluirAutorizacao: async ({ id }) => {
    excluirAutorizacao(aberto(), id);
    return true;
  },
  obterPreferencias: async () => obterPreferencias(aberto()),
  salvarPreferencias: async ({ mudancas }) => salvarPreferencias(aberto(), mudancas),
  // ─── Agenda pública (ADR 0028, 15/11): as chaves privadas nunca saem daqui ───
  obterAgendaPublica: async () => obterAgendaPublica(aberto()),
  prepararAgendaPublica: async ({ apelido, titulo }) =>
    prepararAgendaPublica(aberto(), apelido, titulo),
  salvarAgendaPublica: async ({ mudancas }) => salvarAgendaPublica(aberto(), mudancas),
  criarLinkAgenda: async ({ nome }) => criarLinkAgenda(aberto(), nome),
  mudarLinkAgenda: async ({ id, acao }) => mudarLinkAgenda(aberto(), id, acao),
  esquecerAgendaPublica: async () => {
    esquecerAgendaPublica(aberto());
    return true;
  },
  assinarPedidoAgenda: async ({ acao, corpo, ts }) =>
    assinarPedidoAgenda(aberto(), acao, corpo, ts),
  receberPedidosAgenda: async ({ pedidos }) => receberPedidosAgenda(aberto(), pedidos),
  listarPedidosHorario: async () => listarPedidosHorario(aberto()),
  contarPedidosNovos: async () => contarPedidosNovos(aberto()),
  cadastrarDoPedido: async ({ id }) => cadastrarDoPedido(aberto(), id),
  marcarPedidoHorario: async ({ id, situacao, sessaoId, pacienteId }) =>
    marcarPedidoHorario(aberto(), id, situacao, { sessaoId, pacienteId }),
  // ─── Reserva automática (ADR 0028, fase 7) ───
  contasParaAvisar: async () => contasParaAvisar(aberto()),
  contasAvisadas: async (a) => {
    contasAvisadas(aberto(), a);
    return true;
  },
  contasDoPaciente: async ({ pacienteId }) => contasDoPaciente(aberto(), pacienteId),
  mudarLiberacao: async ({ pacienteId, liberar }) => mudarLiberacao(aberto(), pacienteId, liberar),
  receberReservasAgenda: async ({ reservas }) => receberReservasAgenda(aberto(), reservas),
  listarReservasAgenda: async ({ desde }) => listarReservasAgenda(aberto(), desde),
  situacaoArea: async ({ pacienteId }) => areaPaciente.situacaoArea(aberto(), pacienteId),
  convidarArea: async ({ pacienteId }) => {
    // O convite vai pela caixa da agenda online: sem ela, não há por onde o paciente responder.
    const agenda = obterAgendaPublica(aberto());
    if (!agenda)
      throw new ErroValidacao({
        area: 'Crie a sua agenda online primeiro: a área do paciente usa o endereço dela.',
      });
    return areaPaciente.convidarArea(aberto(), pacienteId, agenda.apelido);
  },
  liberarNaArea: async (p) => areaPaciente.liberarNaArea(aberto(), p),
  recolherDaArea: async ({ id }) => {
    await areaPaciente.recolherDaArea(aberto(), id);
    return true;
  },
  desligarArea: async ({ pacienteId }) => {
    await areaPaciente.desligarArea(aberto(), pacienteId);
    return true;
  },
  envelopesParaEnviar: async ({ limite }) => areaPaciente.envelopesParaEnviar(aberto(), limite),
  marcarEntregues: async ({ ids }) => {
    areaPaciente.marcarEntregues(aberto(), ids);
    return true;
  },
  receberCaixaDaAgenda: async ({ respostas }) =>
    areaPaciente.receberCaixaDaAgenda(aberto(), respostas),
  marcarConflitoReserva: async ({ id }) => {
    marcarConflitoReserva(aberto(), id);
    return true;
  },
  resolverConflitoReserva: async ({ id }) => {
    resolverConflitoReserva(aberto(), id);
    return true;
  },
  // ─── Perfil no Google (briefing 2, 06/11) ───
  obterPerfilGoogle: async () => obterPerfilGoogle(aberto()),
  salvarPerfilGoogle: async ({ mudancas }) => salvarPerfilGoogle(aberto(), mudancas),
};

self.onmessage = async (ev: MessageEvent<Mensagem>) => {
  const { id, tipo, dados } = ev.data;
  let retorno: Retorno;
  try {
    await pronto;
    if (bancoReal && (FORA_DO_TUTORIAL.has(tipo) || tipo.startsWith('sync')))
      throw new ErroApp(
        'tutorial',
        'Termine ou pule o tutorial antes (ele usa pacientes inventados).',
      );
    const fn = tratadores[tipo] as (d: unknown) => Promise<unknown>;
    const resultado = await fn(dados);
    // A tela sincroniza logo depois de uma gravação (em vez de perguntar à nuvem a cada minuto).
    const gravou = carimbarDepois() > 0 && !tipo.startsWith('sync');
    retorno = gravou ? { id, ok: true, resultado, gravou } : { id, ok: true, resultado };
  } catch (erro) {
    const mensagem = String((erro as Error)?.message ?? erro);
    if (erro instanceof BackupInvalido) {
      retorno = { id, ok: false, codigo: 'backup_invalido', mensagem };
    } else if (semInternet(erro)) {
      retorno = {
        id,
        ok: false,
        codigo: 'sem_internet',
        mensagem: 'Sem conexão com a conta. Confira a internet e tente de novo.',
      };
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
