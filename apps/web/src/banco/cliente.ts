// Lado da tela: manda pedidos ao worker do banco e espera a resposta.
import type { Mensagem, Pedidos, Retorno, TipoPedido } from './protocolo';

export class ErroBanco extends Error {
  constructor(
    readonly codigo: string,
    mensagem: string,
    /** Erros por campo, quando o formulário tem dados inválidos. */
    readonly campos: Record<string, string> = {},
  ) {
    super(mensagem);
    this.name = 'ErroBanco';
  }
}

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
const pendentes = new Map<number, { ok: (v: unknown) => void; erro: (e: Error) => void }>();
let proximo = 1;

const aoGravarOuvintes = new Set<() => void>();
/** Avisa quando um pedido gravou algo que vai para a nuvem. Devolve como parar de ouvir. */
export function aoGravar(ouvinte: () => void): () => void {
  aoGravarOuvintes.add(ouvinte);
  return () => aoGravarOuvintes.delete(ouvinte);
}

worker.onmessage = (ev: MessageEvent<Retorno>) => {
  const r = ev.data;
  if (r.ok && r.gravou) for (const o of aoGravarOuvintes) o();
  const p = pendentes.get(r.id);
  if (!p) return;
  pendentes.delete(r.id);
  if (r.ok) p.ok(r.resultado);
  else p.erro(new ErroBanco(r.codigo, r.mensagem, r.campos));
  if (!r.ok && r.codigo === 'apagado') voltarAoComeco(r.mensagem);
};

let voltando = false;
/**
 * O worker apagou os dados deste aparelho (desligado em outro, ADR 0018), não importa por qual
 * caminho isso foi descoberto (entrar, digital, senha, sincronização): avisa e volta à primeira
 * tela, que agora é a de entrar.
 */
function voltarAoComeco(mensagem: string): void {
  if (voltando) return;
  voltando = true;
  window.alert(mensagem);
  window.location.reload();
}

type Bloqueio = (tipo: TipoPedido) => ErroBanco | null;
let bloqueio: Bloqueio = () => null;
/**
 * Quem pode barrar um pedido antes do banco: a licença vencida barra os que criam registros novos
 * (app/licenca.ts). Fica aqui, e não lá, para o banco não depender da licença.
 */
export function definirBloqueio(b: Bloqueio): void {
  bloqueio = b;
}

export function pedir<T extends TipoPedido>(
  tipo: T,
  dados: Pedidos[T]['pedido'],
  transferir: Transferable[] = [],
): Promise<Pedidos[T]['resposta']> {
  const barrado = bloqueio(tipo);
  if (barrado) return Promise.reject(barrado);
  const id = proximo++;
  return new Promise((ok, erro) => {
    pendentes.set(id, { ok: ok as (v: unknown) => void, erro });
    worker.postMessage({ id, tipo, dados } as Mensagem, transferir);
  });
}
