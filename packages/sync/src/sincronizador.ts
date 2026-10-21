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

import { abrirCofre, cofreDaChave, type ParametrosArgon2 } from '@psieasy/crypto';
import {
  abrirSelado,
  aleatorio,
  deBase64,
  novoParDeChaves,
  PacoteInvalido,
  paraBase64,
  prontoCaixa,
} from '@psieasy/crypto/caixa';
import { type Banco, emTransacao, valor } from '@psieasy/db';
import { lerCarimbo } from './hlc';
import type { ArquivoRemoto, PastaRemota } from './nuvem';
import {
  type ArquivoCofre,
  abrirArquivo,
  type CabecalhoRetrato,
  caminhoChaveSelada,
  caminhoCofre,
  caminhoPacote,
  caminhoRetrato,
  lerCaminhoCofre,
  lerCaminhoPacote,
  lerCaminhoRetrato,
  lerPacote,
  lerRetrato,
  montarPacote,
  montarRetrato,
  PASTA,
  selarArquivo,
} from './pacote';
import {
  type Alteracao,
  aplicarRemotas,
  carimbar,
  listarConflitos,
  marcarEnviadas,
  pendentes,
  ultimoCarimbo,
} from './registro';

export type CodigoErroSync =
  | 'nao_configurado'
  | 'ja_configurado'
  | 'nuvem_ja_tem_consultorio'
  | 'nuvem_vazia'
  | 'sem_retrato'
  | 'desligado';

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

/** Um retrato novo quando o último tem mais que isso (o aparelho novo lê menos pacotes). */
const IDADE_RETRATO_MS = 3 * 24 * 60 * 60 * 1000;
const POR_PACOTE = 5000;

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

/** Esquece tudo da sincronização neste aparelho (ao restaurar um backup, por exemplo). */
export function esquecerSincronizacao(banco: Banco): void {
  emTransacao(banco, () => {
    banco.run("DELETE FROM sync_local WHERE chave <> 'captura.pausada'");
    banco.run('DELETE FROM alteracoes_fila');
  });
}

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
   * Primeiro aparelho: cria o consultório na nuvem com a senha, envia o retrato do banco e passa a
   * sincronizar. Recusa se a nuvem já tem um consultório (aí o caminho é entrar nele).
   */
  async criarConsultorio(senha: string, nomeAparelho: string): Promise<void> {
    await prontoCaixa();
    if (identidadeDoAparelho(this.banco)) {
      throw new ErroSync('ja_configurado', 'Este aparelho já sincroniza.');
    }
    if ((await arquivosCofre(this.amb.pasta)).length > 0) {
      throw new ErroSync(
        'nuvem_ja_tem_consultorio',
        'Esta conta já tem um consultório do PsiEasy. Entre nele em vez de criar outro.',
      );
    }
    const eu = novaIdentidade(nomeAparelho);
    const idChave = hexAleatorio(8);
    const chave = aleatorio(32);
    const agora = new Date(this.agora()).toISOString();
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
    const cofre: ArquivoCofre = {
      versao: 1,
      chave: idChave,
      criadoEm: agora,
      senha: await cofreDaChave(chave, senha, this.amb.argon2),
    };
    await this.amb.pasta.gravar(
      caminhoCofre(idChave, this.agora()),
      new TextEncoder().encode(JSON.stringify(cofre)),
    );
    // Ninguém mais está na nuvem: tudo o que este aparelho já registrou vai dentro do retrato.
    marcarEnviadas(this.banco, eu.id, ultimoCarimbo(this.banco) ?? '', agora);
    await this.enviarRetrato();
  }

  /** Uma rodada completa. Chamadas ao mesmo tempo esperam a mesma rodada. */
  sincronizar(): Promise<Resumo> {
    this.emAndamento ??= this.rodada().finally(() => {
      this.emAndamento = null;
    });
    return this.emAndamento;
  }

  private async rodada(): Promise<Resumo> {
    await prontoCaixa();
    const eu = this.eu();
    await this.conferirChaveAtual(eu);
    const enviadas = await this.enviar();
    const r = await this.receber();
    let retratoEnviado = false;
    if (await this.retratoVelho()) {
      await this.enviarRetrato();
      retratoEnviado = true;
    }
    gravarLocal(this.banco, 'ultima', new Date(this.agora()).toISOString());
    return {
      enviadas,
      recebidas: r.recebidas,
      recusados: r.recusados,
      relogioAdiantado: r.adiantamentoMs > 24 * 60 * 60 * 1000,
      conflitos: listarConflitos(this.banco).length,
      retratoEnviado,
    };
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
    if (!ultimo || this.chave(ultimo.info.chave)) return;
    await this.buscarChaveSelada(eu, ultimo.info.chave);
    const c = this.chaves();
    gravarLocal(this.banco, 'chaves', { ...c, atual: ultimo.info.chave });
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
      marcarEnviadas(
        this.banco,
        eu.id,
        (lote[lote.length - 1] as Alteracao).hlc,
        new Date(this.agora()).toISOString(),
      );
      total += lote.length;
    }
  }

  /** Lê e aplica os pacotes novos dos outros aparelhos. */
  async receber(): Promise<{ recebidas: number; recusados: string[]; adiantamentoMs: number }> {
    const eu = this.eu();
    const lidos = { ...(lerLocal<Record<string, number>>(this.banco, 'lidos') ?? {}) };
    const novos = (await this.amb.pasta.listar(PASTA.alteracoes))
      .map((a) => ({ a, info: lerCaminhoPacote(a.caminho) }))
      .filter(
        (x): x is { a: ArquivoRemoto; info: NonNullable<ReturnType<typeof lerCaminhoPacote>> } =>
          !!x.info && x.info.aparelho !== eu.id && x.info.seq > (lidos[x.info.aparelho] ?? 0),
      )
      .sort((x, y) => x.info.seq - y.info.seq);
    const recebidas: Alteracao[] = [];
    const recusados: string[] = [];
    const parados = new Set<string>();
    const vistos = new Set<string>();
    for (const { a, info } of novos) {
      if (parados.has(info.aparelho) || vistos.has(a.caminho)) continue;
      vistos.add(a.caminho);
      try {
        const chave = this.chave(info.chave) ?? (await this.buscarChaveSelada(eu, info.chave));
        const claro = await abrirArquivo(chave, a.caminho, await this.amb.pasta.ler(a));
        recebidas.push(...lerPacote(claro, info));
        lidos[info.aparelho] = info.seq;
      } catch (erro) {
        if (!(erro instanceof PacoteInvalido)) throw erro;
        // Não pula o pacote ruim: para de ler esse aparelho aqui e avisa.
        recusados.push(a.caminho);
        parados.add(info.aparelho);
      }
    }
    const r = aplicarRemotas(
      this.banco,
      recebidas,
      () => gravarLocal(this.banco, 'lidos', lidos),
      this.agora,
    );
    return { recebidas: r.novas, recusados, adiantamentoMs: r.adiantamentoMs };
  }

  private async retratoVelho(): Promise<boolean> {
    const { atual } = this.chaves();
    const ultimo = (await this.amb.pasta.listar(`${PASTA.retratos}${atual}/`))
      .map((a) => lerCaminhoRetrato(a.caminho))
      .filter((x) => !!x)
      .at(-1);
    if (!ultimo) return true;
    return this.agora() - lerCarimbo(ultimo.hlc).ms > IDADE_RETRATO_MS;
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
  cabecalho: CabecalhoRetrato;
  /** O banco do retrato, sem cifra: vai direto para o banco cifrado do aparelho novo. */
  banco: Uint8Array;
};

/**
 * Aparelho novo: abre o cofre da nuvem com a senha e baixa o retrato mais recente.
 * Senha errada: `SenhaErrada` (de @psieasy/crypto).
 */
export async function baixarConsultorio(pasta: PastaRemota, senha: string): Promise<Entrada> {
  await prontoCaixa();
  const cofre = await cofreDaNuvem(pasta);
  if (!cofre)
    throw new ErroSync('nuvem_vazia', 'Esta conta ainda não tem um consultório do PsiEasy.');
  const chave = await abrirCofre(cofre.senha, senha);
  const retratos = (await pasta.listar(`${PASTA.retratos}${cofre.chave}/`)).filter((a) =>
    lerCaminhoRetrato(a.caminho),
  );
  const ultimo = retratos.at(-1);
  if (!ultimo) throw new ErroSync('sem_retrato', 'A nuvem ainda não tem uma cópia do banco.');
  const { cabecalho, banco } = lerRetrato(
    await abrirArquivo(chave, ultimo.caminho, await pasta.ler(ultimo)),
  );
  return { idChave: cofre.chave, chave, cabecalho, banco };
}

/**
 * Depois de o banco do retrato virar o banco deste aparelho: dá a ele uma identidade nova, guarda a
 * chave e marca até onde o retrato já leu de cada aparelho.
 */
export function configurarAparelhoNovo(
  banco: Banco,
  entrada: Pick<Entrada, 'idChave' | 'chave' | 'cabecalho'>,
  nomeAparelho: string,
  agora: () => number = Date.now,
): Identidade {
  const eu = novaIdentidade(nomeAparelho);
  const iso = new Date(agora()).toISOString();
  emTransacao(banco, () => {
    banco.run("DELETE FROM sync_local WHERE chave <> 'captura.pausada'");
    banco.run('DELETE FROM alteracoes_fila');
    banco.run('UPDATE alteracoes SET enviada_em = ? WHERE enviada_em IS NULL', [iso]);
    gravarLocal(banco, 'identidade', eu);
    gravarLocal(banco, 'chaves', {
      atual: entrada.idChave,
      porId: { [entrada.idChave]: paraBase64(entrada.chave) },
    });
    gravarLocal(banco, 'enviados', 0);
    gravarLocal(banco, 'lidos', entrada.cabecalho.cursores);
    registrarAparelho(banco, eu, iso);
  });
  carimbar(banco, eu.id, agora);
  return eu;
}

export const ultimaSincronizacao = (banco: Banco) => lerLocal<string>(banco, 'ultima');
