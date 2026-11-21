// Sincronização pela pasta do app no Google Drive ou no OneDrive do psicólogo (ADR 0001, 0004, 0009).
//
// Chaves: a CHAVE DA SINCRONIZAÇÃO (32 bytes) cifra tudo o que vai à nuvem e é a mesma em todos os
// aparelhos do consultório. Ela fica dentro do banco cifrado de cada aparelho e, na nuvem, só
// embrulhada pela senha (Argon2id). Cada aparelho tem também um par de chaves próprio, para receber a
// chave nova quando um aparelho perdido é desligado.
//
// Ciclo: carimbar o que mudou aqui → enviar em pacotes numerados → ler os pacotes novos dos outros →
// aplicar numa transação. Um aparelho novo começa pelo retrato mais recente (o banco inteiro) e lê só
// os pacotes posteriores.

import { abrirCofre, type Cofre, cofreDaChave, type ParametrosArgon2 } from '@psixia/crypto';
import {
  abrirSelado,
  aleatorio,
  deBase64,
  novoParDeChaves,
  PacoteInvalido,
  paraBase64,
  prontoCaixa,
  selar,
} from '@psixia/crypto/caixa';
import { desembrulhar, embrulhar } from '@psixia/crypto/embrulho';
import { type Banco, emTransacao, valor } from '@psixia/db';
import { lerCarimbo } from './hlc';
import type { ArquivoRemoto, PastaRemota } from './nuvem';
import {
  type ArquivoCofre,
  abrirArquivo,
  type CabecalhoRetrato,
  caminhoChaveSelada,
  caminhoCofre,
  caminhoDesligado,
  caminhoPacote,
  caminhoRetrato,
  cofreAutentico,
  lerCaminhoCofre,
  lerCaminhoPacote,
  lerCaminhoRetrato,
  lerPacote,
  lerRetrato,
  montarPacote,
  montarRetrato,
  PASTA,
  selarArquivo,
  selarCofre,
} from './pacote';
import {
  type Alteracao,
  aplicarRemotas,
  carimbar,
  contarConflitos,
  marcarEnviadas,
  marcarPacoteEnviado,
  pendentes,
  ultimoCarimbo,
} from './registro';
import { registrarOQueFalta } from './semRegistro';

export type CodigoErroSync =
  | 'nao_configurado'
  | 'ja_configurado'
  | 'nuvem_ja_tem_consultorio'
  | 'nuvem_vazia'
  | 'sem_retrato'
  | 'sem_kit'
  | 'aparelho_invalido'
  | 'desligado'
  | 'precisa_senha'
  | 'sem_conta'
  | 'restaurado';

export class ErroSync extends Error {
  constructor(
    readonly codigo: CodigoErroSync,
    mensagem: string,
  ) {
    super(mensagem);
    this.name = 'ErroSync';
  }
}

export type Identidade = { id: string; nome: string; publica: string; privada: string };
type Chaves = { atual: string; porId: Record<string, string> };
/** Troca de senha ou kit feita aqui e ainda não gravada na nuvem (vai na próxima rodada). */
type CofrePendente = {
  chave: string;
  senha?: Cofre | undefined;
  kit?: string | undefined;
  /** O consultório passa a entrar pela conta (a chave vai aberta no cofre, sem senha nem kit). */
  conta?: boolean | undefined;
};

/** Como o consultório abre na nuvem: pela senha (até 28/10) ou pela conta Google/Microsoft. */
export type Protecao = string | { conta: true };

/** Estado deste aparelho que sobrevive a desligar a sincronização. */
const LOCAIS_PERMANENTES = "('captura.pausada', 'kit.chave')";

/** Um retrato novo quando o último tem mais que isso (o aparelho novo lê menos pacotes). */
const IDADE_RETRATO_MS = 3 * 24 * 60 * 60 * 1000;
const POR_PACOTE = 5000;
/**
 * O que chega dos outros aparelhos entra em transações deste tamanho, cada uma com até onde já leu:
 * se o app sair no meio de uma recepção grande, a próxima continua de onde parou.
 */
const POR_TRANSACAO = 5000;

const hexAleatorio = (bytes: number) =>
  [...aleatorio(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');

function lerLocal<T>(banco: Banco, chave: string): T | null {
  const v = valor<string>(banco, 'SELECT valor FROM sync_local WHERE chave = ?', [chave]);
  return v === undefined ? null : (JSON.parse(v) as T);
}

function gravarLocal(banco: Banco, chave: string, v: unknown): void {
  banco.run('INSERT OR REPLACE INTO sync_local (chave, valor) VALUES (?, ?)', [
    chave,
    JSON.stringify(v),
  ]);
}

export const identidadeDoAparelho = (banco: Banco) => lerLocal<Identidade>(banco, 'identidade');

/**
 * A chave do consultório mudou (um aparelho foi desligado). Daqui em diante este aparelho só aceita
 * pacotes da chave nova: o desligado ainda tem a antiga e poderia gravar com ela em nome de outro.
 * Para nada se perder, cada aparelho, ao trocar de chave, manda de novo com a chave nova tudo o que
 * já tinha mandado (quem já tinha recebido ignora as repetidas), e volta a ler a nuvem do começo,
 * só na chave nova.
 */
function trocouDeChave(banco: Banco, aparelho: string): void {
  banco.run('UPDATE alteracoes SET enviada_em = NULL WHERE dispositivo_id = ?', [aparelho]);
  gravarLocal(banco, 'lidos', {});
}

/** Esquece tudo da sincronização neste aparelho (ao restaurar um backup, por exemplo). */
export function esquecerSincronizacao(banco: Banco): void {
  emTransacao(banco, () => {
    banco.run(`DELETE FROM sync_local WHERE chave NOT IN ${LOCAIS_PERMANENTES}`);
    banco.run('DELETE FROM alteracoes_fila');
  });
}

/** A chave da sincronização em uso e o id dela na nuvem, ou null se este aparelho não sincroniza. */
export function chaveAtual(banco: Banco): { id: string; chave: Uint8Array } | null {
  const c = lerLocal<Chaves>(banco, 'chaves');
  const b64 = c?.porId[c.atual];
  return c && b64 ? { id: c.atual, chave: deBase64(b64) } : null;
}

/** A chave da sincronização em uso, ou null se este aparelho não sincroniza. */
export function chaveDaSincronizacao(banco: Banco): Uint8Array | null {
  const c = lerLocal<Chaves>(banco, 'chaves');
  const b64 = c?.porId[c.atual];
  return b64 ? deBase64(b64) : null;
}

/**
 * A chave do kit de recuperação fica dentro do banco cifrado (quem abre o banco já tem as chaves que
 * o kit abriria), para o kit valer também na nuvem quando a sincronização for ligada depois.
 */
export function guardarChaveDoKit(banco: Banco, chave: Uint8Array): void {
  gravarLocal(banco, 'kit.chave', paraBase64(chave));
}

export function chaveDoKitGuardada(banco: Banco): Uint8Array | null {
  const b64 = lerLocal<string>(banco, 'kit.chave');
  return b64 ? deBase64(b64) : null;
}

/** O cofre da nuvem mais recente que este aparelho já conferiu (selo válido). */
export const cofreConhecido = (banco: Banco) => lerLocal<ArquivoCofre>(banco, 'cofre_nuvem');

/** A senha foi trocada em outro aparelho e este ainda abre com a antiga. */
export const senhaTrocadaEmOutroAparelho = (banco: Banco) =>
  lerLocal<number>(banco, 'senha_trocada') !== null;

/** Este aparelho passou a usar a mesma senha da nuvem. */
export function senhaAlinhada(banco: Banco): void {
  banco.run("DELETE FROM sync_local WHERE chave = 'senha_trocada'");
}

/**
 * Senha nova (já embrulhando a chave da sincronização) ou kit novo para gravar na nuvem na próxima
 * rodada. Se já havia um pedido, os dois se juntam.
 */
export function pedirCofreNovo(
  banco: Banco,
  novo: { senha?: Cofre; kit?: string; conta?: true },
): void {
  const c = lerLocal<Chaves>(banco, 'chaves');
  if (!c) return;
  const antes = lerLocal<CofrePendente>(banco, 'cofre_pendente');
  const mesmo = antes?.chave === c.atual ? antes : null;
  gravarLocal(banco, 'cofre_pendente', {
    chave: c.atual,
    senha: novo.senha ?? mesmo?.senha,
    kit: novo.kit ?? mesmo?.kit,
    conta: novo.conta ?? mesmo?.conta,
  } satisfies CofrePendente);
  if (novo.senha) senhaAlinhada(banco);
}

/**
 * O retrato vai de novo na próxima rodada (o banco mudou sem passar pelo registro de alterações,
 * como na importação da versão antiga depois de o consultório já existir na nuvem).
 */
export function pedirRetrato(banco: Banco): void {
  if (!identidadeDoAparelho(banco)) return;
  gravarLocal(banco, 'retrato_pendente', true);
  // E o que entrou vai também campo a campo, para os aparelhos que já estão no consultório.
  banco.run("DELETE FROM sync_local WHERE chave = 'registro.completo'");
}

/**
 * Uma vez por aparelho (e de novo depois de cada importação): o que está no banco sem registro
 * ganha registro, para ir aos outros aparelhos (ver semRegistro.ts).
 */
function completarRegistro(banco: Banco, aparelho: string): void {
  registrarOQueFalta(banco, aparelho, () => gravarLocal(banco, 'registro.completo', true));
}

const registroCompleto = (banco: Banco) => !!lerLocal<boolean>(banco, 'registro.completo');

function registrarAparelho(banco: Banco, eu: Identidade, agora: string) {
  banco.run(
    `INSERT INTO dispositivos (id, criado_em, atualizado_em, nome, chave_publica, pareado_em)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, atualizado_em = excluded.atualizado_em`,
    [eu.id, agora, agora, eu.nome, eu.publica, agora],
  );
}

function novaIdentidade(nome: string): Identidade {
  const par = novoParDeChaves();
  return {
    id: hexAleatorio(8),
    nome,
    publica: paraBase64(par.publica),
    privada: paraBase64(par.privada),
  };
}

async function arquivosCofre(pasta: PastaRemota) {
  return (await pasta.listar(PASTA.cofres))
    .map((a) => ({ a, info: lerCaminhoCofre(a.caminho) }))
    .filter((x): x is { a: ArquivoRemoto; info: { chave: string; ms: number } } => !!x.info)
    .sort((x, y) => x.info.ms - y.info.ms);
}

async function lerCofreArquivo(pasta: PastaRemota, a: ArquivoRemoto): Promise<ArquivoCofre | null> {
  try {
    return JSON.parse(new TextDecoder().decode(await pasta.ler(a))) as ArquivoCofre;
  } catch (erro) {
    if (erro instanceof SyntaxError) return null;
    throw erro;
  }
}

/** A chave aberta de um cofre "pela conta", se o selo confere com ela. */
function chaveDoCofreConta(cofre: ArquivoCofre | null, idChave?: string): Uint8Array | null {
  if (!cofre?.conta || (idChave && cofre.chave !== idChave)) return null;
  try {
    const chave = deBase64(cofre.conta);
    return chave.length === 32 && cofreAutentico(cofre, chave) ? chave : null;
  } catch {
    // Texto que não é uma chave (pasta mexida): ignora o cofre.
    return null;
  }
}

/**
 * A chave do consultório pela conta (para abrir este aparelho). Com `idChave`, a daquela chave,
 * mesmo que o consultório já tenha outra (o aparelho estava bloqueado quando ela mudou).
 */
export async function chaveDaConta(
  pasta: PastaRemota,
  idChave?: string,
): Promise<{ idChave: string; chave: Uint8Array; cofre: ArquivoCofre }> {
  await prontoCaixa();
  const lista = (await arquivosCofre(pasta)).filter((x) => !idChave || x.info.chave === idChave);
  for (const x of lista.reverse()) {
    const cofre = await lerCofreArquivo(pasta, x.a);
    const chave = chaveDoCofreConta(cofre, x.info.chave);
    if (cofre && chave) return { idChave: x.info.chave, chave, cofre };
  }
  throw new ErroSync(
    lista.length ? 'precisa_senha' : 'sem_conta',
    lista.length
      ? 'Este consultório ainda abre com a senha antiga do Psixia.'
      : 'Esta conta não tem os dados deste aparelho. Entre com a conta onde o Psixia guarda os dados.',
  );
}

/**
 * A pasta desta conta tem o consultório da chave `idChave` (a deste aparelho)? Uma conta vazia, ou
 * com outro consultório, não é a deste aparelho: nada pode ir para ela.
 */
export async function contaTemConsultorio(pasta: PastaRemota, idChave: string): Promise<boolean> {
  return (await pasta.listar(`${PASTA.cofres}${idChave}/`)).some(
    (a) => lerCaminhoCofre(a.caminho)?.chave === idChave,
  );
}

/**
 * Este aparelho foi desligado (perdido ou roubado) em outro aparelho? Quem diz "sim" apaga os dados
 * do aparelho, então só vale o aviso que `desligarAparelho` grava (`{ em, por }`), feito por OUTRO
 * aparelho: arquivo que falta, estranho ou que diga que o aparelho desligou a si mesmo não apaga
 * nada. Sem internet ou erro da nuvem: lança, e quem chama não apaga nada.
 */
export async function aparelhoDesligado(pasta: PastaRemota, aparelho: string): Promise<boolean> {
  const caminho = caminhoDesligado(aparelho);
  const arquivo = (await pasta.listar(caminho)).find((a) => a.caminho === caminho);
  if (!arquivo) return false;
  let aviso: { em?: unknown; por?: unknown } | null;
  try {
    aviso = JSON.parse(new TextDecoder().decode(await pasta.ler(arquivo)));
  } catch (erro) {
    if (erro instanceof SyntaxError) return false;
    throw erro;
  }
  return (
    typeof aviso?.em === 'string' &&
    typeof aviso.por === 'string' &&
    aviso.por !== '' &&
    aviso.por !== aparelho
  );
}

/** O cofre mais recente da nuvem (o da chave em uso), ou null se a nuvem não tem consultório. */
export async function cofreDaNuvem(pasta: PastaRemota): Promise<ArquivoCofre | null> {
  const ultimo = (await arquivosCofre(pasta)).at(-1);
  if (!ultimo) return null;
  const json = new TextDecoder().decode(await pasta.ler(ultimo.a));
  return JSON.parse(json) as ArquivoCofre;
}

export type Resumo = {
  enviadas: number;
  recebidas: number;
  /** Pacotes recusados (alterados na nuvem ou de outra chave). Não foram aplicados. */
  recusados: string[];
  conflitos: number;
  /** Um aparelho com o relógio muito adiantado (mais de um dia) mandou alterações. */
  relogioAdiantado: boolean;
  retratoEnviado: boolean;
  /** Trabalho pesado (retrato, registro da importação) ficou para uma rodada com o app parado. */
  adiado?: boolean;
  /** A senha foi trocada em outro aparelho: este precisa da senha nova. */
  senhaTrocada: boolean;
  /** Um backup foi restaurado em outro aparelho e os dados daqui foram trocados pelos dele. */
  trocado?: boolean;
};

export type AmbienteSync = {
  banco: Banco;
  pasta: PastaRemota;
  /** Bytes do banco inteiro para o retrato, já sem o estado deste aparelho (`sync_local`). */
  exportarRetrato: () => Uint8Array;
  agora?: () => number;
  argon2?: ParametrosArgon2;
};

export class Sincronizador {
  private emAndamento: Promise<Resumo> | null = null;
  private readonly agora: () => number;

  constructor(private readonly amb: AmbienteSync) {
    this.agora = amb.agora ?? Date.now;
  }

  private get banco() {
    return this.amb.banco;
  }

  private eu(): Identidade {
    const eu = identidadeDoAparelho(this.banco);
    if (!eu)
      throw new ErroSync('nao_configurado', 'A sincronização não está ligada neste aparelho.');
    return eu;
  }

  private chaves(): Chaves {
    const c = lerLocal<Chaves>(this.banco, 'chaves');
    if (!c)
      throw new ErroSync('nao_configurado', 'A sincronização não está ligada neste aparelho.');
    return c;
  }

  private chave(id: string): Uint8Array | null {
    const b64 = this.chaves().porId[id];
    return b64 ? deBase64(b64) : null;
  }

  /**
   * Primeiro aparelho: cria o consultório na nuvem com a senha (ou aberto para a conta), envia o
   * retrato do banco e passa a sincronizar. Recusa se a nuvem já tem um consultório (aí o caminho é
   * entrar nele), a não ser com `substituir`: restaurar um backup troca os dados do consultório
   * inteiro, numa chave nova; os outros aparelhos veem a chave nova e baixam o retrato de novo.
   */
  async criarConsultorio(
    protecao: Protecao,
    nomeAparelho: string,
    {
      substituir = false,
      depoisDoCofre,
    }: {
      substituir?: boolean;
      /**
       * Logo depois de o cofre chegar à nuvem, antes do retrato (que pode ter megabytes): quem
       * chama guarda aí o que precisa para abrir este aparelho de novo. Se a internet cair no envio
       * do retrato, o consultório já está criado e o retrato vai na próxima rodada.
       */
      depoisDoCofre?: () => void | Promise<void>;
    } = {},
  ): Promise<string> {
    await prontoCaixa();
    if (identidadeDoAparelho(this.banco)) {
      throw new ErroSync('ja_configurado', 'Este aparelho já sincroniza.');
    }
    const existentes = await arquivosCofre(this.amb.pasta);
    if (existentes.length > 0 && !substituir) {
      throw new ErroSync(
        'nuvem_ja_tem_consultorio',
        'Esta conta já tem um consultório do Psixia. Entre nele em vez de criar outro.',
      );
    }
    const eu = novaIdentidade(nomeAparelho);
    const idChave = hexAleatorio(8);
    const chave = aleatorio(32);
    const agora = new Date(this.agora()).toISOString();
    const kit = typeof protecao === 'string' ? chaveDoKitGuardada(this.banco) : null;
    const cofre = selarCofre(
      {
        versao: 1,
        chave: idChave,
        criadoEm: agora,
        ...(typeof protecao === 'string'
          ? { senha: await cofreDaChave(chave, protecao, this.amb.argon2) }
          : { conta: paraBase64(chave) }),
        ...(kit ? { kit: await embrulhar(chave, kit) } : {}),
        motivo: substituir ? 'restauracao' : 'criacao',
        de: eu.id,
      },
      chave,
    );
    const ms = Math.max(this.agora(), (existentes.at(-1)?.info.ms ?? 0) + 1);
    // O cofre vai antes de este aparelho guardar a identidade: se a internet cair aqui, nada mudou
    // neste aparelho e dá para tentar de novo.
    await this.gravarCofre(cofre, ms);
    emTransacao(this.banco, () => {
      gravarLocal(this.banco, 'identidade', eu);
      gravarLocal(this.banco, 'chaves', {
        atual: idChave,
        porId: { [idChave]: paraBase64(chave) },
      });
      gravarLocal(this.banco, 'enviados', 0);
      gravarLocal(this.banco, 'lidos', {});
      registrarAparelho(this.banco, eu, agora);
    });
    carimbar(this.banco, eu.id, this.agora);
    completarRegistro(this.banco, eu.id);
    // Ninguém mais está na nuvem: tudo o que este aparelho já registrou vai dentro do retrato.
    marcarEnviadas(this.banco, eu.id, ultimoCarimbo(this.banco) ?? '', agora);
    await depoisDoCofre?.();
    // Sem retrato da chave nova na nuvem, a próxima rodada manda de novo (`precisaDeRetrato`).
    await this.enviarRetrato();
    return idChave;
  }

  /**
   * Uma rodada completa. Chamadas ao mesmo tempo esperam a mesma rodada; se no fim dela ficou algo
   * por enviar (gravado depois da fase de envio), quem pediu no meio ganha mais uma rodada.
   */
  /**
   * `pesado: false` deixa para depois o trabalho que trava o banco do app por segundos (a tela pede
   * assim enquanto a psicóloga está usando o app; cliente com agenda lenta, 20/11): o retrato (a
   * cópia do banco inteiro, que só serve a aparelhos que entrarem no consultório depois) e o
   * registro do que entrou sem registro (a importação do banco antigo, com dezenas de milhares de
   * campos). O resumo diz se algo ficou para depois (`adiado`).
   */
  sincronizar(opcoes: { pesado?: boolean } = {}): Promise<Resumo> {
    const atual = this.emAndamento;
    if (atual) return atual.then((r) => (this.pendentes() > 0 ? this.sincronizar(opcoes) : r));
    this.emAndamento = this.rodada(opcoes.pesado ?? true).finally(() => {
      this.emAndamento = null;
    });
    return this.emAndamento;
  }

  private async rodada(pesado: boolean): Promise<Resumo> {
    await prontoCaixa();
    const eu = this.eu();
    await this.publicarCofre(eu);
    await this.conferirChaveAtual(eu);
    let adiado = false;
    if (!registroCompleto(this.banco)) {
      if (pesado) completarRegistro(this.banco, eu.id);
      else adiado = true;
    }
    const enviadas = await this.enviar();
    const r = await this.receber();
    let retratoEnviado = false;
    const retrato = await this.precisaDeRetrato();
    if (retrato) {
      // Sem nenhum retrato na nuvem, outro aparelho não entra no consultório: vai mesmo em uso.
      if (pesado || retrato === 'falta') {
        await this.enviarRetrato();
        this.banco.run("DELETE FROM sync_local WHERE chave = 'retrato_pendente'");
        retratoEnviado = true;
      } else adiado = true;
    }
    gravarLocal(this.banco, 'ultima', new Date(this.agora()).toISOString());
    return {
      enviadas,
      recebidas: r.recebidas,
      recusados: r.recusados,
      relogioAdiantado: r.adiantamentoMs > 24 * 60 * 60 * 1000,
      conflitos: contarConflitos(this.banco),
      retratoEnviado,
      ...(adiado ? { adiado } : {}),
      senhaTrocada: senhaTrocadaEmOutroAparelho(this.banco),
    };
  }

  private async gravarCofre(cofre: ArquivoCofre, ms: number): Promise<void> {
    await this.amb.pasta.gravar(
      caminhoCofre(cofre.chave, ms),
      new TextEncoder().encode(JSON.stringify(cofre)),
    );
    gravarLocal(this.banco, 'cofre_nuvem', cofre);
    gravarLocal(this.banco, 'cofre_ms', ms);
  }

  /** O cofre da nuvem, se o selo confere com a chave que este aparelho tem. */
  private async lerCofreConferido(a: ArquivoRemoto, idChave: string) {
    const chave = this.chave(idChave);
    if (!chave) return null;
    try {
      const cofre = JSON.parse(
        new TextDecoder().decode(await this.amb.pasta.ler(a)),
      ) as ArquivoCofre;
      return cofre.chave === idChave && cofreAutentico(cofre, chave) ? cofre : null;
    } catch (erro) {
      if (erro instanceof SyntaxError) return null;
      throw erro;
    }
  }

  /** Grava na nuvem a senha ou o kit trocados aqui, mantendo do cofre atual o que não mudou. */
  private async publicarCofre(eu: Identidade): Promise<void> {
    const pedido = lerLocal<CofrePendente>(this.banco, 'cofre_pendente');
    if (!pedido) return;
    const { atual } = this.chaves();
    const apagar = () => this.banco.run("DELETE FROM sync_local WHERE chave = 'cofre_pendente'");
    if (pedido.chave !== atual) return apagar();
    const ultimo = (await arquivosCofre(this.amb.pasta))
      .filter((x) => x.info.chave === atual)
      .at(-1);
    const base =
      (ultimo && (await this.lerCofreConferido(ultimo.a, atual))) ??
      cofreConhecido(this.banco) ??
      null;
    const chave = this.chave(atual) as Uint8Array;
    // Pela conta, a chave vai aberta e não há mais senha nem kit.
    const conta = pedido.conta || base?.conta ? paraBase64(chave) : undefined;
    const senha = conta ? undefined : (pedido.senha ?? base?.senha);
    if (!senha && !conta) return;
    const kit = conta ? undefined : (pedido.kit ?? base?.kit);
    const ms = Math.max(this.agora(), (ultimo?.info.ms ?? 0) + 1);
    const cofre = selarCofre(
      {
        versao: 1,
        chave: atual,
        criadoEm: new Date(ms).toISOString(),
        ...(senha ? { senha } : {}),
        ...(conta ? { conta } : {}),
        ...(kit ? { kit } : {}),
        motivo: pedido.conta ? 'conta' : pedido.senha ? 'senha' : 'kit',
        de: eu.id,
      },
      chave,
    );
    await this.gravarCofre(cofre, ms);
    apagar();
  }

  /** Se a chave da nuvem mudou (um aparelho foi desligado), pega a nova selada para este aparelho. */
  private async conferirChaveAtual(eu: Identidade): Promise<void> {
    const desligado = valor(
      this.banco,
      'SELECT revogado_em FROM dispositivos WHERE id = ? AND revogado_em IS NOT NULL',
      [eu.id],
    );
    if (desligado) throw new ErroSync('desligado', 'Este aparelho foi desligado da sincronização.');
    const ultimo = (await arquivosCofre(this.amb.pasta)).at(-1);
    if (!ultimo) return;
    if (!this.chave(ultimo.info.chave)) {
      if (!(await this.temChaveSelada(eu, ultimo.info.chave))) {
        // Sem chave selada para este aparelho, mas o consultório entra pela conta: a chave nova
        // é de um backup restaurado em outro aparelho, e os dados daqui precisam ser trocados.
        const cofre = await lerCofreArquivo(this.amb.pasta, ultimo.a);
        if (chaveDoCofreConta(cofre, ultimo.info.chave)) {
          throw new ErroSync(
            'restaurado',
            'Um backup foi restaurado em outro aparelho: os dados daqui vão ser trocados por ele.',
          );
        }
      }
      await this.buscarChaveSelada(eu, ultimo.info.chave);
      const c = this.chaves();
      emTransacao(this.banco, () => {
        gravarLocal(this.banco, 'chaves', { ...c, atual: ultimo.info.chave });
        // Chave nova porque um aparelho foi desligado: o kit antigo não abre mais o consultório.
        this.banco.run("DELETE FROM sync_local WHERE chave = 'kit.chave'");
        trocouDeChave(this.banco, eu.id);
      });
    }
    // Senha ou kit trocados em outro aparelho: guarda o cofre novo (se o selo confere) e avisa.
    if (ultimo.info.ms === lerLocal<number>(this.banco, 'cofre_ms')) return;
    const cofre = await this.lerCofreConferido(ultimo.a, ultimo.info.chave);
    if (!cofre) return;
    gravarLocal(this.banco, 'cofre_nuvem', cofre);
    gravarLocal(this.banco, 'cofre_ms', ultimo.info.ms);
    if (cofre.motivo === 'senha' && cofre.de !== eu.id) {
      gravarLocal(this.banco, 'senha_trocada', ultimo.info.ms);
    }
  }

  private async temChaveSelada(eu: Identidade, id: string): Promise<boolean> {
    const caminho = caminhoChaveSelada(id, eu.id);
    return (await this.amb.pasta.listar(caminho)).some((a) => a.caminho === caminho);
  }

  private async buscarChaveSelada(eu: Identidade, id: string): Promise<Uint8Array> {
    const caminho = caminhoChaveSelada(id, eu.id);
    const arquivo = (await this.amb.pasta.listar(caminho)).find((a) => a.caminho === caminho);
    if (!arquivo) {
      throw new ErroSync('desligado', 'Este aparelho foi desligado da sincronização.');
    }
    const chave = abrirSelado(
      { publica: deBase64(eu.publica), privada: deBase64(eu.privada) },
      await this.amb.pasta.ler(arquivo),
    );
    const c = this.chaves();
    gravarLocal(this.banco, 'chaves', { ...c, porId: { ...c.porId, [id]: paraBase64(chave) } });
    return chave;
  }

  /** Envia o que este aparelho registrou e ainda não foi. Devolve quantas alterações foram. */
  async enviar(): Promise<number> {
    const eu = this.eu();
    carimbar(this.banco, eu.id, this.agora);
    let total = 0;
    for (;;) {
      const lote = pendentes(this.banco, eu.id, POR_PACOTE);
      if (lote.length === 0) return total;
      const { atual } = this.chaves();
      const chave = this.chave(atual) as Uint8Array;
      // O número é reservado antes do envio: se a conexão cair, o número fica sem uso e o próximo
      // pacote leva as mesmas alterações. Quem lê aceita números pulados e ignora repetidas.
      const seq = (lerLocal<number>(this.banco, 'enviados') ?? 0) + 1;
      gravarLocal(this.banco, 'enviados', seq);
      const caminho = caminhoPacote(eu.id, seq, atual);
      await this.amb.pasta.gravar(
        caminho,
        await selarArquivo(chave, caminho, montarPacote(eu.id, seq, lote)),
      );
      marcarPacoteEnviado(this.banco, eu.id, lote, new Date(this.agora()).toISOString());
      total += lote.length;
    }
  }

  /** Lê e aplica os pacotes novos dos outros aparelhos. */
  async receber(): Promise<{ recebidas: number; recusados: string[]; adiantamentoMs: number }> {
    const eu = this.eu();
    const lidos = { ...(lerLocal<Record<string, number>>(this.banco, 'lidos') ?? {}) };
    // Só a chave em uso: o que vier com uma chave já trocada pode ser do aparelho desligado (quem
    // mandou de verdade manda de novo com a chave nova, veja `trocouDeChave`). Pacotes de uma chave
    // mais nova que esta aparecem na próxima rodada, depois de `conferirChaveAtual`.
    const { atual } = this.chaves();
    const chave = this.chave(atual) as Uint8Array;
    // Um aparelho desligado (perdido ou roubado) não manda mais nada: o que ele ainda gravar na
    // nuvem com a chave antiga é ignorado.
    const desligados = new Set(
      this.banco
        .all<{ id: string }>('SELECT id FROM dispositivos WHERE revogado_em IS NOT NULL')
        .map((d) => d.id),
    );
    const novos = (await this.amb.pasta.listar(PASTA.alteracoes))
      .map((a) => ({ a, info: lerCaminhoPacote(a.caminho) }))
      .filter(
        (x): x is { a: ArquivoRemoto; info: NonNullable<ReturnType<typeof lerCaminhoPacote>> } =>
          !!x.info &&
          x.info.aparelho !== eu.id &&
          !desligados.has(x.info.aparelho) &&
          x.info.chave === atual &&
          x.info.seq > (lidos[x.info.aparelho] ?? 0),
      )
      .sort((x, y) => x.info.seq - y.info.seq);
    let recebidas: Alteracao[] = [];
    const recusados: string[] = [];
    const parados = new Set<string>();
    const vistos = new Set<string>();
    let novas = 0;
    let adiantamentoMs = 0;
    const aplicar = () => {
      const lidosAgora = { ...lidos };
      const r = aplicarRemotas(
        this.banco,
        recebidas,
        () => gravarLocal(this.banco, 'lidos', lidosAgora),
        this.agora,
      );
      novas += r.novas;
      adiantamentoMs = Math.max(adiantamentoMs, r.adiantamentoMs);
      recebidas = [];
    };
    for (const { a, info } of novos) {
      if (parados.has(info.aparelho) || vistos.has(a.caminho)) continue;
      vistos.add(a.caminho);
      try {
        const claro = await abrirArquivo(chave, a.caminho, await this.amb.pasta.ler(a));
        recebidas.push(...lerPacote(claro, info));
        lidos[info.aparelho] = info.seq;
      } catch (erro) {
        if (!(erro instanceof PacoteInvalido)) throw erro;
        // Não pula o pacote ruim: para de ler esse aparelho aqui e avisa.
        recusados.push(a.caminho);
        parados.add(info.aparelho);
      }
      if (recebidas.length >= POR_TRANSACAO) aplicar();
    }
    aplicar();
    return { recebidas: novas, recusados, adiantamentoMs };
  }

  /** Por que mandar um retrato agora: falta (não há nenhum), pedido, velho; ou não precisa. */
  private async precisaDeRetrato(): Promise<'falta' | 'pedido' | 'velho' | null> {
    const { atual } = this.chaves();
    const ultimo = (await this.amb.pasta.listar(`${PASTA.retratos}${atual}/`))
      .map((a) => lerCaminhoRetrato(a.caminho))
      .filter((x) => !!x)
      .at(-1);
    if (!ultimo) return 'falta';
    if (lerLocal<boolean>(this.banco, 'retrato_pendente')) return 'pedido';
    return this.agora() - lerCarimbo(ultimo.hlc).ms > IDADE_RETRATO_MS ? 'velho' : null;
  }

  /** Grava na nuvem o banco inteiro (sem o estado deste aparelho), para aparelhos novos. */
  async enviarRetrato(): Promise<void> {
    const eu = this.eu();
    await this.enviar();
    const { atual } = this.chaves();
    const hlc = ultimoCarimbo(this.banco);
    if (!hlc) return;
    const cabecalho: CabecalhoRetrato = {
      v: 1,
      de: eu.id,
      hlc,
      cursores: {
        ...(lerLocal<Record<string, number>>(this.banco, 'lidos') ?? {}),
        [eu.id]: lerLocal<number>(this.banco, 'enviados') ?? 0,
      },
      criadoEm: new Date(this.agora()).toISOString(),
    };
    const bytes = this.amb.exportarRetrato();
    try {
      const caminho = caminhoRetrato(atual, hlc);
      await this.amb.pasta.gravar(
        caminho,
        await selarArquivo(
          this.chave(atual) as Uint8Array,
          caminho,
          montarRetrato(cabecalho, bytes),
        ),
      );
    } finally {
      bytes.fill(0);
    }
  }

  /**
   * Desliga um aparelho perdido: cria uma chave nova do consultório, entrega a chave selada a cada
   * aparelho que continua, grava o cofre novo com a senha e um retrato com a chave nova. O aparelho
   * desligado fica só com a chave antiga e não lê mais nada do que vier depois. O kit de
   * recuperação abria a chave antiga: precisa ser refeito.
   */
  async desligarAparelho(idAparelho: string, protecao: Protecao): Promise<void> {
    await prontoCaixa();
    const eu = this.eu();
    if (idAparelho === eu.id) {
      throw new ErroSync(
        'aparelho_invalido',
        'Para sair, desligue a sincronização neste aparelho.',
      );
    }
    const ficam = this.banco.all<{ id: string; chave_publica: string }>(
      'SELECT id, chave_publica FROM dispositivos WHERE revogado_em IS NULL AND excluido_em IS NULL',
    );
    if (!ficam.some((d) => d.id === idAparelho)) {
      throw new ErroSync('aparelho_invalido', 'Este aparelho não está no consultório.');
    }
    // Pela conta, uma chave nova não adiantaria (quem tem a conta lê a chave nova no cofre). O
    // aparelho é marcado como desligado: os outros ignoram o que ele mandar, e ele não abre mais
    // pela conta. Daí em diante, a proteção é tirar o acesso dele na própria conta Google/Microsoft.
    if (typeof protecao !== 'string') {
      const agora = new Date(this.agora()).toISOString();
      this.banco.run('UPDATE dispositivos SET revogado_em = ?, atualizado_em = ? WHERE id = ?', [
        agora,
        agora,
        idAparelho,
      ]);
      await this.amb.pasta.gravar(
        caminhoDesligado(idAparelho),
        new TextEncoder().encode(JSON.stringify({ em: agora, por: eu.id })),
      );
      await this.enviar();
      return;
    }
    const senha = protecao;
    // O que já estava esperando vai ainda com a chave antiga (os outros aparelhos a têm).
    await this.enviar();
    const idChave = hexAleatorio(8);
    const chave = aleatorio(32);
    for (const d of ficam) {
      if (d.id === idAparelho || d.id === eu.id) continue;
      await this.amb.pasta.gravar(
        caminhoChaveSelada(idChave, d.id),
        selar(deBase64(d.chave_publica), chave),
      );
    }
    const c = this.chaves();
    const agora = this.agora();
    emTransacao(this.banco, () => {
      gravarLocal(this.banco, 'chaves', {
        atual: idChave,
        porId: { ...c.porId, [idChave]: paraBase64(chave) },
      });
      this.banco.run("DELETE FROM sync_local WHERE chave IN ('kit.chave', 'cofre_pendente')");
      trocouDeChave(this.banco, eu.id);
      this.banco.run('UPDATE dispositivos SET revogado_em = ?, atualizado_em = ? WHERE id = ?', [
        new Date(agora).toISOString(),
        new Date(agora).toISOString(),
        idAparelho,
      ]);
    });
    const ultimo = (await arquivosCofre(this.amb.pasta)).at(-1);
    const ms = Math.max(agora, (ultimo?.info.ms ?? 0) + 1);
    await this.gravarCofre(
      selarCofre(
        {
          versao: 1,
          chave: idChave,
          criadoEm: new Date(ms).toISOString(),
          senha: await cofreDaChave(chave, senha, this.amb.argon2),
          motivo: 'chave',
          de: eu.id,
        },
        chave,
      ),
      ms,
    );
    await this.enviarRetrato();
  }

  pendentes(): number {
    const eu = identidadeDoAparelho(this.banco);
    if (!eu) return 0;
    carimbar(this.banco, eu.id, this.agora);
    return Number(
      valor(
        this.banco,
        'SELECT count(*) FROM alteracoes WHERE dispositivo_id = ? AND enviada_em IS NULL',
        [eu.id],
      ) ?? 0,
    );
  }
}

export type Entrada = {
  idChave: string;
  chave: Uint8Array;
  cofre: ArquivoCofre;
  cofreMs: number;
  cabecalho: CabecalhoRetrato;
  /** O banco do retrato, sem cifra: vai direto para o banco cifrado do aparelho novo. */
  banco: Uint8Array;
};

/**
 * Aparelho novo: abre o cofre da nuvem com a senha (ou com a chave do kit, quando a senha se perdeu)
 * e baixa o retrato mais recente. Senha errada: `SenhaErrada` (de @psixia/crypto); kit errado:
 * `EmbrulhoErrado` (de @psixia/crypto/embrulho).
 */
export async function baixarConsultorio(
  pasta: PastaRemota,
  acesso: { senha: string } | { kit: Uint8Array } | { conta: true },
): Promise<Entrada> {
  await prontoCaixa();
  const doCofre = (await arquivosCofre(pasta)).at(-1);
  if (!doCofre)
    throw new ErroSync('nuvem_vazia', 'Esta conta ainda não tem um consultório do Psixia.');
  const cofre = JSON.parse(new TextDecoder().decode(await pasta.ler(doCofre.a))) as ArquivoCofre;
  let chave: Uint8Array;
  if ('conta' in acesso) {
    const aberta = chaveDoCofreConta(cofre, doCofre.info.chave);
    if (!aberta) {
      throw new ErroSync(
        'precisa_senha',
        'Este consultório ainda abre com a senha antiga do Psixia. Digite-a uma vez.',
      );
    }
    chave = aberta;
  } else if ('senha' in acesso) {
    if (!cofre.senha) {
      throw new ErroSync('nao_configurado', 'Este consultório entra pela conta, sem senha.');
    }
    chave = await abrirCofre(cofre.senha, acesso.senha);
  } else {
    if (!cofre.kit) {
      throw new ErroSync(
        'sem_kit',
        'O kit de recuperação ainda não foi feito para este consultório. Entre com a senha.',
      );
    }
    chave = await desembrulhar(cofre.kit, acesso.kit);
  }
  const retratos = (await pasta.listar(`${PASTA.retratos}${cofre.chave}/`)).filter((a) =>
    lerCaminhoRetrato(a.caminho),
  );
  const ultimo = retratos.at(-1);
  if (!ultimo) throw new ErroSync('sem_retrato', 'A nuvem ainda não tem uma cópia do banco.');
  const { cabecalho, banco } = lerRetrato(
    await abrirArquivo(chave, ultimo.caminho, await pasta.ler(ultimo)),
  );
  return { idChave: cofre.chave, chave, cofre, cofreMs: doCofre.info.ms, cabecalho, banco };
}

/**
 * Depois de o banco do retrato virar o banco deste aparelho: dá a ele uma identidade nova, guarda a
 * chave e marca até onde o retrato já leu de cada aparelho.
 */
export function configurarAparelhoNovo(
  banco: Banco,
  entrada: Pick<Entrada, 'idChave' | 'chave' | 'cabecalho'> &
    Partial<Pick<Entrada, 'cofre' | 'cofreMs'>>,
  nomeAparelho: string,
  agora: () => number = Date.now,
): Identidade {
  const eu = novaIdentidade(nomeAparelho);
  const iso = new Date(agora()).toISOString();
  emTransacao(banco, () => {
    banco.run(`DELETE FROM sync_local WHERE chave NOT IN ${LOCAIS_PERMANENTES}`);
    banco.run('DELETE FROM alteracoes_fila');
    banco.run('UPDATE alteracoes SET enviada_em = ? WHERE enviada_em IS NULL', [iso]);
    gravarLocal(banco, 'identidade', eu);
    gravarLocal(banco, 'chaves', {
      atual: entrada.idChave,
      porId: { [entrada.idChave]: paraBase64(entrada.chave) },
    });
    gravarLocal(banco, 'enviados', 0);
    gravarLocal(banco, 'lidos', entrada.cabecalho.cursores);
    // O que veio no retrato sem registro é registrado por quem o gravou (e chega pelos pacotes).
    gravarLocal(banco, 'registro.completo', true);
    if (entrada.cofre && entrada.cofreMs && cofreAutentico(entrada.cofre, entrada.chave)) {
      gravarLocal(banco, 'cofre_nuvem', entrada.cofre);
      gravarLocal(banco, 'cofre_ms', entrada.cofreMs);
    }
    registrarAparelho(banco, eu, iso);
  });
  carimbar(banco, eu.id, agora);
  return eu;
}

export const ultimaSincronizacao = (banco: Banco) => lerLocal<string>(banco, 'ultima');
