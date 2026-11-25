// Página de suporte e feedback (19/11, pedido do Bruno): qualquer pessoa manda um relato de bug,
// sugestão ou dúvida em /suporte, e ele aparece na seção "Feedbacks" da administração.
// Só texto livre (a página pede para não escrever dado de paciente) e, se a pessoa quiser, um
// e-mail para resposta. Guardado no mesmo Durable Object das licenças (plano gratuito).
// Proteção contra spam: campo-isca, tempo mínimo de preenchimento, limite por endereço (guardado
// só como resumo HMAC, nunca o IP), limite do dia para todos e teto de relatos guardados.

import { limparAnexosSemRelato, listarAnexos, prepararAnexos } from './anexos';
import { type Banco, ErroLicenca, hmac } from './licencas';

export const TIPOS_FEEDBACK = ['bug', 'sugestao', 'duvida', 'outro'] as const;
export type TipoFeedback = (typeof TIPOS_FEEDBACK)[number];

export const MAX_MENSAGEM = 3000;
const MAX_CONTATO = 200;
const MAX_VERSAO = 40;
/** Relatos por endereço por dia e para todos por dia; teto de relatos guardados. */
export const LIMITE_POR_ENDERECO = 5;
export const LIMITE_DIA = 200;
export const TETO_GUARDADOS = 2000;
/** Quem manda mais depressa que isso é robô (a página leva mais tempo para ser preenchida). */
export const TEMPO_MINIMO_MS = 4000;
const DIA = 86_400_000;

export function prepararFeedbacks(b: Banco): void {
  b.exec(`CREATE TABLE IF NOT EXISTS feedbacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    criado INTEGER NOT NULL,
    tipo TEXT NOT NULL,
    mensagem TEXT NOT NULL,
    contato TEXT,
    versao TEXT,
    origem TEXT,
    endereco TEXT NOT NULL,
    lido INTEGER NOT NULL DEFAULT 0
  )`);
  b.exec('CREATE INDEX IF NOT EXISTS feedbacks_criado ON feedbacks (criado)');
  // Chave de uso único para juntar anexos ao relato (25/11); bancos antigos ganham a coluna.
  if (!b.exec('PRAGMA table_info(feedbacks)').some((c) => c.name === 'chave'))
    b.exec('ALTER TABLE feedbacks ADD COLUMN chave TEXT');
  prepararAnexos(b);
}

const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export type PedidoFeedback = {
  tipo?: unknown;
  mensagem?: unknown;
  contato?: unknown;
  versao?: unknown;
  origem?: unknown;
  /** Campo-isca: pessoas não veem nem preenchem; robôs preenchem. */
  site?: unknown;
  /** Quanto tempo a página ficou aberta antes de enviar (ms), medido pela própria página. */
  aberta?: unknown;
};

/**
 * Guarda um relato. Devolve `{ok: true}` também quando descarta um robô (ele não aprende o que o
 * barrou). Erros de uso (mensagem vazia, limite) voltam como ErroLicenca com texto para a pessoa.
 */
export async function registrarFeedback(
  b: Banco,
  segredo: string,
  ip: string,
  p: PedidoFeedback,
  agora = Date.now(),
): Promise<{ ok: true; id?: number; chave?: string }> {
  if (texto(p.site, 100) !== '') return { ok: true };
  const aberta = Number(p.aberta);
  if (!Number.isFinite(aberta) || aberta < TEMPO_MINIMO_MS) return { ok: true };

  const mensagem = texto(p.mensagem, MAX_MENSAGEM);
  if (mensagem.length < 10)
    throw new ErroLicenca('mensagem', 'Conte um pouco mais (pelo menos 10 letras).', 400);
  const tipo = TIPOS_FEEDBACK.find((t) => t === p.tipo) ?? 'outro';
  const contato = texto(p.contato, MAX_CONTATO);
  if (contato !== '' && !EMAIL.test(contato))
    throw new ErroLicenca(
      'contato',
      'Esse e-mail não parece certo. Deixe em branco, se preferir.',
      400,
    );

  const desde = agora - DIA;
  const endereco = await hmac(segredo || 'sem-segredo', 'feedback-ip', ip);
  const doEndereco = Number(
    b.exec(
      'SELECT COUNT(*) AS n FROM feedbacks WHERE endereco = ? AND criado > ?',
      endereco,
      desde,
    )[0]?.n,
  );
  if (doEndereco >= LIMITE_POR_ENDERECO)
    throw new ErroLicenca('limite', 'Você já mandou vários relatos hoje. Tente amanhã.', 429);
  const doDia = Number(b.exec('SELECT COUNT(*) AS n FROM feedbacks WHERE criado > ?', desde)[0]?.n);
  if (doDia >= LIMITE_DIA)
    throw new ErroLicenca('limite', 'Recebemos relatos demais hoje. Tente amanhã.', 429);

  // Teto: ao chegar nele, apaga primeiro os já lidos mais antigos; se não houver, o mais antigo.
  const total = Number(b.exec('SELECT COUNT(*) AS n FROM feedbacks')[0]?.n);
  if (total >= TETO_GUARDADOS) {
    b.exec(
      `DELETE FROM feedbacks WHERE id IN (SELECT id FROM feedbacks ORDER BY lido DESC, criado ASC LIMIT ?)`,
      total - TETO_GUARDADOS + 1,
    );
    limparAnexosSemRelato(b);
  }

  const chave = [...crypto.getRandomValues(new Uint8Array(24))]
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const id = Number(
    b.exec(
      'INSERT INTO feedbacks (criado, tipo, mensagem, contato, versao, origem, endereco, chave) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
      agora,
      tipo,
      mensagem,
      contato || null,
      texto(p.versao, MAX_VERSAO) || null,
      p.origem === 'app' ? 'app' : 'site',
      endereco,
      chave,
    )[0]?.id,
  );
  return { ok: true, id, chave };
}

export function listarFeedbacks(b: Banco) {
  const linhas = b.exec(
    'SELECT id, criado, tipo, mensagem, contato, versao, origem, lido FROM feedbacks ORDER BY lido ASC, criado DESC LIMIT 500',
  );
  const anexos = listarAnexos(
    b,
    linhas.map((r) => Number(r.id)),
  );
  return {
    naoLidos: Number(b.exec('SELECT COUNT(*) AS n FROM feedbacks WHERE lido = 0')[0]?.n),
    itens: linhas.map((r) => ({
      anexos: anexos.get(Number(r.id)) ?? [],
      id: Number(r.id),
      criado: Number(r.criado),
      tipo: String(r.tipo),
      mensagem: String(r.mensagem),
      contato: r.contato === null ? null : String(r.contato),
      versao: r.versao === null ? null : String(r.versao),
      origem: String(r.origem),
      lido: Number(r.lido) === 1,
    })),
  };
}

export function marcarFeedback(b: Banco, id: number, lido: boolean): void {
  b.exec('UPDATE feedbacks SET lido = ? WHERE id = ?', lido ? 1 : 0, id);
}

export function apagarFeedback(b: Banco, id: number): void {
  b.exec('DELETE FROM feedbacks WHERE id = ?', id);
  limparAnexosSemRelato(b);
}
