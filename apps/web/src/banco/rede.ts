// Rede de encaminhamento (grupo C, 06/11/2026): os contatos profissionais para onde a psicóloga
// encaminha (psiquiatra, CAPS, neurologista…). Ficam em `rede_contatos`, que sincroniza, e
// preenchem a carta de encaminhamento. Não guardam nada de paciente.
import { type Banco, inserir, schema, uuidv7 } from '@psixia/db';
import { CATEGORIAS_REDE, type CategoriaRede } from '../documentos/rede';
import { ErroValidacao } from './pacientes';

export { CATEGORIAS_REDE, type CategoriaRede };

export type ContatoRede = {
  id: string;
  nome: string;
  categoria: CategoriaRede;
  registro: string | null;
  servico: string | null;
  telefone: string | null;
  email: string | null;
  endereco: string | null;
  observacoes: string | null;
  arquivado: boolean;
};

export type DadosContatoRede = Omit<ContatoRede, 'id' | 'arquivado'>;

type Linha = Omit<ContatoRede, 'arquivado' | 'categoria'> & {
  categoria: string;
  arquivado_em: string | null;
};

const ler = (l: Linha): ContatoRede => ({
  id: l.id,
  nome: l.nome,
  categoria: (l.categoria in CATEGORIAS_REDE ? l.categoria : 'outro') as CategoriaRede,
  registro: l.registro,
  servico: l.servico,
  telefone: l.telefone,
  email: l.email,
  endereco: l.endereco,
  observacoes: l.observacoes,
  arquivado: l.arquivado_em !== null,
});

const COLUNAS =
  'id, nome, categoria, registro, servico, telefone, email, endereco, observacoes, arquivado_em';

/** Os contatos, os ativos primeiro, por nome. */
export function listarRede(banco: Banco): ContatoRede[] {
  return banco
    .all<Linha>(
      `SELECT ${COLUNAS} FROM rede_contatos WHERE excluido_em IS NULL
        ORDER BY arquivado_em IS NOT NULL, nome COLLATE NOCASE`,
    )
    .map(ler);
}

export function obterContatoRede(banco: Banco, id: string): ContatoRede | null {
  const l = banco.all<Linha>(
    `SELECT ${COLUNAS} FROM rede_contatos WHERE id = ? AND excluido_em IS NULL`,
    [id],
  )[0];
  return l ? ler(l) : null;
}

const limpo = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);

/** Cria ou altera um contato. Devolve o `id`. */
export function salvarContatoRede(
  banco: Banco,
  d: DadosContatoRede,
  id?: string,
  agora = new Date(),
): string {
  const erros: Record<string, string> = {};
  const nome = limpo(d.nome);
  if (!nome) erros.nome = 'Escreva o nome do profissional ou do serviço.';
  if (!(d.categoria in CATEGORIAS_REDE)) erros.categoria = 'Escolha a categoria.';
  const email = limpo(d.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) erros.email = 'E-mail inválido.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  const valores = {
    nome: nome as string,
    categoria: d.categoria,
    registro: limpo(d.registro),
    servico: limpo(d.servico),
    telefone: limpo(d.telefone),
    email,
    endereco: limpo(d.endereco),
    observacoes: limpo(d.observacoes),
  };
  if (id) {
    banco.run(
      `UPDATE rede_contatos SET nome = ?, categoria = ?, registro = ?, servico = ?, telefone = ?,
         email = ?, endereco = ?, observacoes = ?, atualizado_em = ? WHERE id = ?`,
      [...Object.values(valores), iso, id],
    );
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.rede_contatos, {
    id: novo,
    criado_em: iso,
    atualizado_em: iso,
    ...valores,
  });
  return novo;
}

export function arquivarContatoRede(
  banco: Banco,
  id: string,
  arquivar: boolean,
  agora = new Date(),
): void {
  const iso = agora.toISOString();
  banco.run('UPDATE rede_contatos SET arquivado_em = ?, atualizado_em = ? WHERE id = ?', [
    arquivar ? iso : null,
    iso,
    id,
  ]);
}

export function excluirContatoRede(banco: Banco, id: string, agora = new Date()): void {
  const iso = agora.toISOString();
  banco.run('UPDATE rede_contatos SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [
    iso,
    iso,
    id,
  ]);
}
