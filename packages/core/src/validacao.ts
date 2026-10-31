// Validações de cadastro. Um lugar só, usado pelo cadastro e pelo migrador.

export const digitos = (s: string) => s.replace(/\D/g, '');

/** CPF com 11 dígitos e dígitos verificadores corretos (`000.000.000-00` aceita máscara). */
export function cpfValido(cpf: string): boolean {
  const d = digitos(cpf);
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** `12345678909` → `123.456.789-09`; fora de 11 dígitos volta como veio. */
export function formatarCpf(cpf: string): string {
  const d = digitos(cpf);
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}

/**
 * Máscara do campo de CPF enquanto a pessoa digita: guarda só números, no máximo 11, e vai
 * montando `000.000.000-00`. Letras e símbolos somem; colar `529.982.247-25` também funciona.
 */
export function mascararCpf(texto: string): string {
  const d = digitos(texto).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Conferência simples de e-mail: algo@algo.dominio, sem espaços. */
export function emailValido(email: string): boolean {
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email.trim());
}

/**
 * Celular no formato E.164 (`+5511999999999`), para o WhatsApp. Com `+`, usa o código do país
 * digitado; sem `+`, Brasil é o padrão. Corrige o erro do app antigo com o DDD 55 (Santa Maria, RS):
 * `55 99999-9999` tem 11 dígitos e é um celular do Brasil, não um número que já tem o código 55.
 */
export function normalizarCelular(texto: string): string | null {
  const s = texto.trim();
  const d = digitos(s);
  if (s.startsWith('+')) return d.length >= 8 && d.length <= 15 ? `+${d}` : null;
  const semZero = d.replace(/^0+/, '');
  if (semZero.length === 10 || semZero.length === 11) return `+55${semZero}`;
  if (semZero.startsWith('55') && (semZero.length === 12 || semZero.length === 13)) {
    return `+${semZero}`;
  }
  return null;
}
