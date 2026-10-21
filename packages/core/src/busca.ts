// Busca de pacientes por nome, CPF ou código. Corrige o app antigo (mapa do legado §6.1 e
// problema 54): "P000123" acha o paciente, e "jose" acha "José".

/** Minúsculas, sem acentos e com espaços simples. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export type PacienteBuscavel = { nome: string; cpf: string | null; codigo: string };

/**
 * Cada palavra digitada precisa aparecer no nome (em qualquer ordem: "silva ana" acha
 * "Ana Silva"). Só dígitos, ou "P" seguido de dígitos, também procura no código (os zeros à
 * esquerda não importam: "123", "P123" e "P000123" acham P000123) e, com 3 dígitos ou mais, no CPF.
 */
export function correspondeBusca(p: PacienteBuscavel, termo: string): boolean {
  const t = normalizar(termo);
  if (t === '') return true;
  const codigo = /^p?\s*0*(\d+)$/.exec(t.replace(/[.\-\s]/g, ''));
  if (codigo) {
    const numero = codigo[1] ?? '';
    const digitosCodigo = p.codigo.replace(/\D/g, '').replace(/^0+/, '');
    if (digitosCodigo.startsWith(numero)) return true;
    const soDigitos = t.replace(/\D/g, '');
    if (!t.startsWith('p') && soDigitos.length >= 3 && p.cpf?.includes(soDigitos)) return true;
  }
  const nome = normalizar(p.nome);
  return t.split(' ').every((palavra) => nome.includes(palavra));
}

/** Filtra e ordena por nome (ordem alfabética do português, sem diferenciar acentos). */
export function buscarPacientes<T extends PacienteBuscavel>(
  lista: readonly T[],
  termo: string,
): T[] {
  const coll = new Intl.Collator('pt-BR', { sensitivity: 'base' });
  return lista
    .filter((p) => correspondeBusca(p, termo))
    .sort((a, b) => coll.compare(a.nome, b.nome));
}
