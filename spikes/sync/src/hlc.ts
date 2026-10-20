// Relógio lógico híbrido (HLC). Junta a hora do aparelho com um contador para que:
// 1) toda alteração tenha um carimbo único e ordenável entre aparelhos;
// 2) quem viu uma alteração e editou depois sempre tenha carimbo maior, mesmo com o relógio
//    do celular atrasado (a causalidade não depende do relógio estar certo).
// O carimbo vira texto de tamanho fixo, então comparar texto = comparar carimbos.

export type Carimbo = string;

const MS = 15;
const CONT = 6;

export function formatar(ms: number, contador: number, no: string): Carimbo {
  return `${String(ms).padStart(MS, '0')}-${String(contador).padStart(CONT, '0')}-${no}`;
}

export function ler(c: Carimbo): { ms: number; contador: number; no: string } {
  const [ms, contador, no] = c.split('-');
  return { ms: Number(ms), contador: Number(contador), no: no ?? '' };
}

export class RelogioHibrido {
  private ms = 0;
  private contador = 0;

  constructor(
    readonly no: string,
    private readonly agora: () => number = Date.now,
  ) {}

  /** Carimbo para uma alteração feita neste aparelho. */
  novo(): Carimbo {
    const fisico = this.agora();
    if (fisico > this.ms) {
      this.ms = fisico;
      this.contador = 0;
    } else {
      this.contador++;
    }
    return formatar(this.ms, this.contador, this.no);
  }

  /** Ajusta o relógio ao receber uma alteração de outro aparelho. */
  receber(remoto: Carimbo): void {
    const r = ler(remoto);
    const fisico = this.agora();
    const maior = Math.max(this.ms, r.ms, fisico);
    if (maior === this.ms && maior === r.ms)
      this.contador = Math.max(this.contador, r.contador) + 1;
    else if (maior === this.ms) this.contador++;
    else if (maior === r.ms) this.contador = r.contador + 1;
    else this.contador = 0;
    this.ms = maior;
  }
}
