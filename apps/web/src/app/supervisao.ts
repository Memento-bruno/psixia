// O pacote para supervisão já pseudonimizado (06/11), como arquivo cifrado com senha. A cifra é a
// mesma do cofre do Psixia (@psixia/crypto): a senha passa pelo Argon2id e embrulha uma chave
// aleatória, que cifra o conteúdo com XChaCha20-Poly1305. A senha vai à supervisora por outro
// caminho (de viva voz, por exemplo). Ela abre o arquivo no Psixia, em Supervisão › Abrir pacote.
import {
  ARGON2_PADRAO,
  abrirCofre,
  type Cofre,
  criarCofre,
  esquecer,
  type ParametrosArgon2,
} from '@psixia/crypto';
import { cifrarCaixa, deBase64, decifrarCaixa, paraBase64 } from '@psixia/crypto/caixa';

export type PacoteSupervisao = {
  titulo: string;
  /** Marcador do paciente ("[PACIENTE]") e o que a psicóloga quis contar do caso. */
  paciente: string;
  contexto: string;
  sessoes: { rotulo: string; texto: string }[];
  /** Quando foi montado (só o dia). */
  montadoEm: string;
};

const FORMATO = 'psixia.supervisao';
const AD = 'psixia.supervisao.v1';
export const EXTENSAO_PACOTE = '.psixia-supervisao';

type Arquivo = { formato: typeof FORMATO; versao: 1; cofre: Cofre; dados: string };

export class PacoteSupervisaoInvalido extends Error {
  constructor(m = 'Este arquivo não é um pacote de supervisão do Psixia.') {
    super(m);
    this.name = 'PacoteSupervisaoInvalido';
  }
}

export async function cifrarPacote(
  pacote: PacoteSupervisao,
  senha: string,
  p: ParametrosArgon2 = ARGON2_PADRAO,
): Promise<Uint8Array> {
  const { cofre, chaveDados } = await criarCofre(senha, p);
  try {
    const dados = cifrarCaixa(chaveDados, AD, new TextEncoder().encode(JSON.stringify(pacote)));
    const arquivo: Arquivo = { formato: FORMATO, versao: 1, cofre, dados: paraBase64(dados) };
    return new TextEncoder().encode(JSON.stringify(arquivo));
  } finally {
    esquecer(chaveDados);
  }
}

/** Senha errada: `SenhaErrada` (de @psixia/crypto). Arquivo de outro tipo: `PacoteSupervisaoInvalido`. */
export async function abrirPacote(bytes: Uint8Array, senha: string): Promise<PacoteSupervisao> {
  let arquivo: Arquivo;
  try {
    arquivo = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new PacoteSupervisaoInvalido();
  }
  if (arquivo?.formato !== FORMATO || arquivo.versao !== 1) throw new PacoteSupervisaoInvalido();
  const chave = await abrirCofre(arquivo.cofre, senha);
  try {
    const claro = decifrarCaixa(chave, AD, deBase64(arquivo.dados));
    return JSON.parse(new TextDecoder().decode(claro)) as PacoteSupervisao;
  } finally {
    esquecer(chave);
  }
}

/** O pacote em texto corrido (para copiar ou conferir). */
export function textoDoPacote(p: PacoteSupervisao): string {
  return [
    p.titulo,
    p.contexto.trim() && `Contexto: ${p.contexto.trim()}`,
    ...p.sessoes.map((s) => `${s.rotulo}\n${s.texto}`),
  ]
    .filter(Boolean)
    .join('\n\n');
}
