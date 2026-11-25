// Como o profissional quer ser chamado (25/11/2026): gênero e título. Fica em `configuracoes`, então
// sincroniza entre os aparelhos. Os textos gerados (bio, aviso de privacidade, carta…) usam isto em
// vez de sempre sair no feminino.
import { type Banco, uuidv7, valor } from '@psixia/db';

export const CHAVE_TRATAMENTO = 'tratamento';

export type Genero = 'f' | 'm' | 'n';

export type Tratamento = {
  genero: Genero;
  /** Como se apresenta: "Psicóloga", "Psicólogo", "Psi"… Vazio = o padrão do gênero. */
  titulo: string | null;
};

export const TRATAMENTO_PADRAO: Tratamento = { genero: 'f', titulo: null };

const PADRAO: Record<Genero, string> = {
  f: 'Psicóloga',
  m: 'Psicólogo',
  n: 'Psicólogo(a)',
};

/** Os títulos que a tela oferece para cada gênero. */
export const TITULOS: Record<Genero, readonly string[]> = {
  f: ['Psicóloga', 'Psi', 'Profissional de psicologia'],
  m: ['Psicólogo', 'Psi', 'Profissional de psicologia'],
  n: ['Psicólogo(a)', 'Psi', 'Profissional de psicologia'],
};

export const NOME_GENERO: Record<Genero, string> = {
  f: 'Feminino',
  m: 'Masculino',
  n: 'Neutro',
};

export function tituloDe(t: Tratamento = TRATAMENTO_PADRAO): string {
  return t.titulo?.trim() || PADRAO[t.genero];
}

const ehGenero = (x: unknown): x is Genero => x === 'f' || x === 'm' || x === 'n';

export function obterTratamento(banco: Banco): Tratamento {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_TRATAMENTO],
  );
  let lida: Partial<Tratamento> = {};
  try {
    lida = v ? (JSON.parse(v) as Partial<Tratamento>) : {};
  } catch {
    // configuração estragada: volta ao padrão
  }
  return {
    genero: ehGenero(lida.genero) ? lida.genero : 'f',
    titulo: typeof lida.titulo === 'string' && lida.titulo.trim() ? lida.titulo.trim() : null,
  };
}

export function salvarTratamento(banco: Banco, t: Tratamento, agora = new Date()): void {
  if (!ehGenero(t.genero)) throw new Error('Gênero inválido.');
  const iso = agora.toISOString();
  const titulo = t.titulo?.trim() ? t.titulo.trim().slice(0, 40) : null;
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_TRATAMENTO, JSON.stringify({ genero: t.genero, titulo })],
  );
}
