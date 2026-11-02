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
};

export function pedir<T extends TipoPedido>(
  tipo: T,
  dados: Pedidos[T]['pedido'],
  transferir: Transferable[] = [],
): Promise<Pedidos[T]['resposta']> {
  const id = proximo++;
  return new Promise((ok, erro) => {
    pendentes.set(id, { ok: ok as (v: unknown) => void, erro });
    worker.postMessage({ id, tipo, dados } as Mensagem, transferir);
  });
}
