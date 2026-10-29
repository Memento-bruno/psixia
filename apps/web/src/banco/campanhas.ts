// Campanhas guardadas em `configuracoes` (vão para o outro aparelho pela sincronização): os textos
// de cada campanha, os contatos feitos e quem pediu para não receber mensagens.
import { type Banco, uuidv7, valor } from '@psieasy/db';
import {
  CAMPANHAS_PADRAO,
  type Campanha,
  type Contato,
  type EstadoCampanhas,
  PUBLICOS,
} from '../app/campanhas';
import { ErroValidacao } from './pacientes';

const CHAVE_LISTA = 'campanhas.lista';
const CHAVE_CONTATOS = 'campanhas.contatos';
const CHAVE_NAO_CONTATAR = 'campanhas.naoContatar';
/** Os contatos mais antigos saem do registro depois disso (o resultado fica com os recentes). */
const MAX_CONTATOS = 5000;

function ler<T>(banco: Banco, chave: string, padrao: T): T {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [chave],
  );
  try {
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}

function gravar(banco: Banco, chave: string, dados: unknown, agora: Date) {
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, chave, JSON.stringify(dados)],
  );
}

export function obterCampanhas(banco: Banco): EstadoCampanhas {
  return {
    campanhas: ler<Campanha[]>(banco, CHAVE_LISTA, [...CAMPANHAS_PADRAO]),
    contatos: ler<Contato[]>(banco, CHAVE_CONTATOS, []),
    naoContatar: ler<Record<string, string>>(banco, CHAVE_NAO_CONTATAR, {}),
  };
}

/** Cria (`id` vazio) ou altera uma campanha. Devolve o `id`. */
export function salvarCampanha(banco: Banco, c: Campanha, agora = new Date()): string {
  const erros: Record<string, string> = {};
  const nome = c.nome.trim();
  const texto = c.texto.trim();
  if (!nome) erros.nome = 'Dê um nome à campanha.';
  if (!texto) erros.texto = 'Escreva a mensagem.';
  if (!(c.publico in PUBLICOS)) erros.publico = 'Escolha para quem é a campanha.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const lista = obterCampanhas(banco).campanhas;
  const id = c.id || uuidv7();
  const nova: Campanha = { id, nome, publico: c.publico, assunto: c.assunto.trim() || nome, texto };
  const i = lista.findIndex((x) => x.id === id);
  if (i >= 0) lista[i] = nova;
  else lista.push(nova);
  gravar(banco, CHAVE_LISTA, lista, agora);
  return id;
}

/** Apaga a campanha; os contatos que ela fez ficam no registro. */
export function apagarCampanha(banco: Banco, id: string, agora = new Date()) {
  const lista = obterCampanhas(banco).campanhas.filter((c) => c.id !== id);
  gravar(banco, CHAVE_LISTA, lista, agora);
}

export function registrarContato(banco: Banco, contato: Contato, agora = new Date()) {
  const contatos = [...obterCampanhas(banco).contatos, contato].slice(-MAX_CONTATOS);
  gravar(banco, CHAVE_CONTATOS, contatos, agora);
}

/** O paciente pediu para não receber mensagens (`dia`), ou voltou a aceitar (`null`). */
export function definirNaoContatar(
  banco: Banco,
  pacienteId: string,
  dia: string | null,
  agora = new Date(),
) {
  const { naoContatar } = obterCampanhas(banco);
  if (dia) naoContatar[pacienteId] = dia;
  else delete naoContatar[pacienteId];
  gravar(banco, CHAVE_NAO_CONTATAR, naoContatar, agora);
}
