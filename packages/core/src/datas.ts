// Datas guardadas como `AAAA-MM-DD` (ISO). Na tela, `DD/MM/AAAA`. Sem fuso: a data é a do
// consultório, então nada aqui usa `Date` em UTC.

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function dataExiste(ano: number, mes: number, dia: number): boolean {
  if (mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= new Date(ano, mes, 0).getDate();
}

/** `2026-10-21` → `21/10/2026`. Valor fora do formato volta como veio. */
export function dataBr(iso: string): string {
  const m = ISO.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}

/** `21/10/2026` (ou `21-10-2026`, `21.10.2026`) → `2026-10-21`; data que não existe → `null`. */
export function lerDataBr(texto: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(texto.trim());
  if (!m) return null;
  const [dia, mes, ano] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!dataExiste(ano, mes, dia)) return null;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Hoje no relógio do aparelho, como `AAAA-MM-DD`. */
export function hojeLocal(agora: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`;
}

function partes(iso: string): [number, number, number] | null {
  const m = ISO.exec(iso);
  if (!m) return null;
  const r: [number, number, number] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return dataExiste(...r) ? r : null;
}

/** Idade em anos completos na data `hoje`; `null` se alguma data for inválida ou futura. */
export function idade(nascimento: string, hoje: string): number | null {
  const n = partes(nascimento);
  const h = partes(hoje);
  if (!n || !h) return null;
  let anos = h[0] - n[0];
  if (h[1] < n[1] || (h[1] === n[1] && h[2] < n[2])) anos--;
  return anos >= 0 ? anos : null;
}

const bissexto = (ano: number) => (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;

/** Faz aniversário em `hoje`? Quem nasceu em 29/02 comemora em 28/02 nos anos não bissextos. */
export function fazAniversario(nascimento: string, hoje: string): boolean {
  const n = partes(nascimento);
  const h = partes(hoje);
  if (!n || !h) return false;
  if (n[1] === 2 && n[2] === 29 && !bissexto(h[0])) return h[1] === 2 && h[2] === 28;
  return n[1] === h[1] && n[2] === h[2];
}
