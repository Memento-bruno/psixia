// Relógio lógico híbrido (HLC, ADR 0004). Junta a hora do aparelho com um contador para que:
// 1) toda alteração tenha um carimbo único e ordenável entre aparelhos;
// 2) quem viu uma alteração e editou depois sempre tenha carimbo maior, mesmo com o relógio do
//    celular atrasado (a causalidade não depende do relógio estar certo).
// O carimbo é texto de tamanho fixo, então comparar texto = comparar carimbos. O relógio não guarda
// estado: o último carimbo é o maior que já existe no registro de alterações (próprio ou recebido).

export type Carimbo = string;

const MS = 15;
const CONT = 6;
const CONTADOR_MAXIMO = 10 ** CONT - 1;

export function formatarCarimbo(ms: number, contador: number, aparelho: string): Carimbo {
  return `${String(ms).padStart(MS, '0')}-${String(contador).padStart(CONT, '0')}-${aparelho}`;
}

export function lerCarimbo(c: Carimbo): { ms: number; contador: number; aparelho: string } {
  const [ms, contador, aparelho] = c.split('-');
  return { ms: Number(ms), contador: Number(contador), aparelho: aparelho ?? '' };
}

/** Próximo carimbo deste aparelho, maior que `ultimo` (o maior carimbo já visto, de qualquer um). */
export function proximoCarimbo(
  ultimo: Carimbo | null | undefined,
  agoraMs: number,
  aparelho: string,
): Carimbo {
  if (!ultimo) return formatarCarimbo(agoraMs, 0, aparelho);
  const u = lerCarimbo(ultimo);
  if (agoraMs > u.ms) return formatarCarimbo(agoraMs, 0, aparelho);
  // O contador tem 6 dígitos: passar de 999999 quebraria a ordem do texto. Com um relógio muito
  // adiantado em outro aparelho, o contador sobe a cada alteração; aí o carimbo anda 1 ms.
  if (u.contador >= CONTADOR_MAXIMO) return formatarCarimbo(u.ms + 1, 0, aparelho);
  return formatarCarimbo(u.ms, u.contador + 1, aparelho);
}

/** Hora (ISO) em que o carimbo foi feito, pelo relógio de quem o fez. */
export const horaDoCarimbo = (c: Carimbo) => new Date(lerCarimbo(c).ms).toISOString();
