/**
 * O passo numerado de uma história (pedido do Bruno, 31/10): usado em Campanhas
 * (campanha → como mandar → mensagem → quem) e em Configurações (cadastro → agenda →
 * identidade → aparência → banco → o restante).
 */
export function Passo({ numero, titulo }: { numero: number; titulo: string }) {
  return (
    <h2 className="m-0 flex items-center gap-2 text-sm font-semibold">
      <span
        aria-hidden
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primaria text-xs text-white"
      >
        {numero}
      </span>
      {titulo}
    </h2>
  );
}
