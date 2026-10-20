// Transporte pela pasta oculta do app no Google Drive / OneDrive, simulada em memória.
// Cada aparelho só ESCREVE na própria subpasta (alteracoes/<aparelho>/<número>.bin) e LÊ a dos
// outros. Como ninguém sobrescreve arquivo de ninguém, não há disputa de escrita na nuvem.
// Todo pacote sai cifrado com XChaCha20-Poly1305 usando a chave dos dados, que nunca vai à nuvem.
// O nome do arquivo entra como "dado associado": trocar arquivos de lugar também é detectado.
import sodium from 'libsodium-wrappers-sumo';
import type { Alteracao, Replica } from './replica';

export interface PastaNuvem {
  listar(prefixo: string): Promise<string[]>;
  ler(nome: string): Promise<Uint8Array>;
  gravar(nome: string, dados: Uint8Array): Promise<void>;
}

export class PastaNuvemSimulada implements PastaNuvem {
  readonly arquivos = new Map<string, Uint8Array>();
  async listar(prefixo: string) {
    return [...this.arquivos.keys()].filter((n) => n.startsWith(prefixo)).sort();
  }
  async ler(nome: string) {
    const d = this.arquivos.get(nome);
    if (!d) throw new Error(`Arquivo não existe: ${nome}`);
    return d;
  }
  async gravar(nome: string, dados: Uint8Array) {
    this.arquivos.set(nome, dados);
  }
}

export async function prontoParaCifrar(): Promise<void> {
  await sodium.ready;
}

export function novaChaveDados(): Uint8Array {
  return sodium.crypto_aead_xchacha20poly1305_ietf_keygen();
}

export function cifrar(chave: Uint8Array, nome: string, texto: string): Uint8Array {
  const nonce = sodium.randombytes_buf(sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const cifrado = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
    sodium.from_string(texto),
    sodium.from_string(nome),
    null,
    nonce,
    chave,
  );
  const saida = new Uint8Array(nonce.length + cifrado.length);
  saida.set(nonce);
  saida.set(cifrado, nonce.length);
  return saida;
}

/** Lança erro se o pacote foi alterado, trocado de nome ou cifrado com outra chave. */
export function decifrar(chave: Uint8Array, nome: string, dados: Uint8Array): string {
  const n = sodium.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
  const claro = sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null,
    dados.subarray(n),
    sodium.from_string(nome),
    dados.subarray(0, n),
    chave,
  );
  return sodium.to_string(claro);
}

const PASTA = 'alteracoes/';
const nomePacote = (no: string, seq: number) =>
  `${PASTA}${no}/${String(seq).padStart(10, '0')}.bin`;

export class Sincronizador {
  private enviados = 0;
  private readonly lidos = new Map<string, number>();

  constructor(
    private readonly replica: Replica,
    private readonly pasta: PastaNuvem,
    private readonly chave: Uint8Array,
  ) {}

  async enviar(): Promise<number> {
    const pendentes = this.replica.retirarPendentes();
    if (pendentes.length === 0) return 0;
    this.enviados++;
    const nome = nomePacote(this.replica.no, this.enviados);
    await this.pasta.gravar(nome, cifrar(this.chave, nome, JSON.stringify(pendentes)));
    return pendentes.length;
  }

  async receber(): Promise<number> {
    let recebidas = 0;
    for (const nome of await this.pasta.listar(PASTA)) {
      const [no, arquivo] = nome.slice(PASTA.length).split('/');
      if (!no || !arquivo || no === this.replica.no) continue;
      const seq = Number(arquivo.replace('.bin', ''));
      if (seq <= (this.lidos.get(no) ?? 0)) continue;
      const alteracoes = JSON.parse(
        decifrar(this.chave, nome, await this.pasta.ler(nome)),
      ) as Alteracao[];
      this.replica.aplicar(alteracoes);
      this.lidos.set(no, seq);
      recebidas += alteracoes.length;
    }
    return recebidas;
  }

  async sincronizar(): Promise<void> {
    await this.enviar();
    await this.receber();
  }
}
