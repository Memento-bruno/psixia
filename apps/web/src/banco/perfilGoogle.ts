// Perfil no Google (briefing 2, grupo perfil-google, 06/11): o que a psicóloga escolhe no assistente
// e quer guardar (a descrição revisada, os temas, os serviços e as fotos já feitas). Fica em
// `configuracoes`, então sincroniza com os outros aparelhos pelo motor que já existe. Nada vai para o
// Google: o assistente só monta os textos para ela copiar.
import { type Banco, uuidv7, valor } from '@psixia/db';

export const CHAVE_PERFIL_GOOGLE = 'perfil.google';

export type ModalidadePerfil = 'presencial' | 'online' | 'ambos';

export type PerfilGoogle = {
  /** A descrição que ela revisou; `null` usa a montada pelo Psixia. */
  descricao: string | null;
  /** Público e temas, em poucas palavras (ex.: "adultos, ansiedade, luto"). */
  temas: string | null;
  modalidade: ModalidadePerfil | null;
  /** Ids dos serviços que ela oferece (veja SERVICOS em app/perfilGoogle). */
  servicos: string[];
  /** Ids das fotos do checklist que ela já colocou no perfil. */
  fotos: string[];
};

export const PERFIL_GOOGLE_VAZIO: PerfilGoogle = {
  descricao: null,
  temas: null,
  modalidade: null,
  servicos: [],
  fotos: [],
};

const MODALIDADES: readonly ModalidadePerfil[] = ['presencial', 'online', 'ambos'];
const textos = (x: unknown): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string'))] : [];
const texto = (x: unknown): string | null => (typeof x === 'string' && x.trim() ? x.trim() : null);

export function obterPerfilGoogle(banco: Banco): PerfilGoogle {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_PERFIL_GOOGLE],
  );
  if (!v) return { ...PERFIL_GOOGLE_VAZIO, servicos: [], fotos: [] };
  try {
    const p = JSON.parse(v) as Record<string, unknown>;
    return {
      descricao: texto(p.descricao),
      temas: texto(p.temas),
      modalidade: MODALIDADES.includes(p.modalidade as ModalidadePerfil)
        ? (p.modalidade as ModalidadePerfil)
        : null,
      servicos: textos(p.servicos),
      fotos: textos(p.fotos),
    };
  } catch {
    return { ...PERFIL_GOOGLE_VAZIO, servicos: [], fotos: [] };
  }
}

/** Grava só o que veio (o resto fica como estava). */
export function salvarPerfilGoogle(
  banco: Banco,
  mudancas: Partial<PerfilGoogle>,
  agora = new Date(),
): PerfilGoogle {
  const atual = obterPerfilGoogle(banco);
  const novo: PerfilGoogle = { ...atual };
  if ('descricao' in mudancas) novo.descricao = texto(mudancas.descricao);
  if ('temas' in mudancas) novo.temas = texto(mudancas.temas);
  if ('modalidade' in mudancas)
    novo.modalidade = MODALIDADES.includes(mudancas.modalidade as ModalidadePerfil)
      ? (mudancas.modalidade as ModalidadePerfil)
      : null;
  if (mudancas.servicos) novo.servicos = textos(mudancas.servicos);
  if (mudancas.fotos) novo.fotos = textos(mudancas.fotos);
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_PERFIL_GOOGLE, JSON.stringify(novo)],
  );
  return novo;
}
