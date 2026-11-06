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

/**
 * CPF que perdeu os zeros do começo (o Excel grava a coluna de número `4744645712` em vez de
 * `04744645712`): só números, com 9 ou 10 dígitos, ganha os zeros se assim ficar válido. Qualquer
 * outra coisa volta como veio.
 */
export function completarZerosCpf(cpf: string): string {
  const t = cpf.trim();
  if (!/^\d{9,10}$/.test(t)) return cpf;
  const completo = t.padStart(11, '0');
  return cpfValido(completo) ? completo : cpf;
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

// Formatos fixos do cadastro (pedido do Bruno, 01/11). O banco já recebe tudo por parâmetro, então
// texto nenhum vira comando SQL; estes limites são para o cadastro ficar limpo e previsível: só os
// caracteres que um nome, uma cidade ou uma profissão usam, sem quebras de linha nem símbolos.

/** Tamanho máximo de cada campo de texto do cadastro. */
export const LIMITES = {
  nome: 120,
  texto: 80,
  email: 254,
  telefone: 20,
} as const;

/** Letras (com acento), espaço e a pontuação de nomes: `D'Ávila`, `Maria-José`, `Jr.`. */
const NAO_NOME = /[^\p{L}\p{M} .'’-]/gu;
/** Como o nome, mais números e `/ ( ) , & º ª` (profissão, formação: `Técnico em TI 2`). */
const NAO_TEXTO = /[^\p{L}\p{M}\d .,'’/()&ºª-]/gu;

const espacos = (s: string) => s.replace(/\s+/g, ' ');

/** Enquanto digita: tira o que não cabe num nome de pessoa ou de cidade e corta no limite. */
export function filtrarNome(texto: string, limite: number = LIMITES.nome): string {
  return espacos(texto.replace(/\s/g, ' ').replace(NAO_NOME, '')).trimStart().slice(0, limite);
}

/** Enquanto digita: profissão, formação e outros textos curtos. */
export function filtrarTexto(texto: string, limite: number = LIMITES.texto): string {
  return espacos(texto.replace(/\s/g, ' ').replace(NAO_TEXTO, '')).trimStart().slice(0, limite);
}

/** Confere um nome já pronto (o banco confere de novo ao gravar). */
export const nomeValido = (s: string, limite: number = LIMITES.nome) =>
  s.length <= limite && s.replace(NAO_NOME, '') === s;

export const textoValido = (s: string, limite: number = LIMITES.texto) =>
  s.length <= limite && s.replace(NAO_TEXTO, '') === s;

/** E-mail enquanto digita: sem espaços nem quebras, no máximo 254 caracteres. */
export const filtrarEmail = (texto: string) => texto.replace(/\s/g, '').slice(0, LIMITES.email);

/** E-mail do cadastro: só os caracteres comuns de endereço, para ir com segurança no cabeçalho. */
export function emailSeguro(email: string): boolean {
  const e = email.trim();
  return (
    e.length <= LIMITES.email &&
    /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(e) &&
    emailValido(e)
  );
}

/**
 * Máscara de telefone enquanto digita. Do Brasil: `(11) 98888-7777` ou `(11) 3333-4444`. Do
 * exterior: começa com `+` e fica `+351 912345678` (só números depois do código, até 15).
 */
export function mascararTelefone(texto: string): string {
  const s = texto.trimStart();
  if (s.startsWith('+')) {
    const d = digitos(s).slice(0, 15);
    const pais = s.match(/^\+\s*(\d{1,3})\s/)?.[1];
    if (pais && d.startsWith(pais) && d.length > pais.length)
      return `+${pais} ${d.slice(pais.length)}`;
    return `+${d}`;
  }
  const d = digitos(s).slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  const ddd = d.slice(0, 2);
  const resto = d.slice(2);
  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  const meio = d.length === 11 ? 5 : 4;
  return `(${ddd}) ${resto.slice(0, meio)}-${resto.slice(meio)}`;
}

/** Telefone completo: do Brasil com DDD (10 ou 11 números) ou do exterior com `+` (8 a 15). */
export function telefoneValido(texto: string): boolean {
  const s = texto.trim();
  if (s.length > LIMITES.telefone || /[^\d\s()+-]/.test(s)) return false;
  return normalizarCelular(s) !== null;
}

/** As 27 unidades da federação, para a naturalidade. */
export const UFS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
] as const;

/** Nacionalidades da lista (a do Brasil primeiro). Uma que veio do app antigo continua aceita. */
export const NACIONALIDADES = [
  'Brasileira',
  'Alemã',
  'Angolana',
  'Argentina',
  'Boliviana',
  'Britânica',
  'Cabo-verdiana',
  'Canadense',
  'Chilena',
  'Chinesa',
  'Colombiana',
  'Coreana',
  'Cubana',
  'Equatoriana',
  'Espanhola',
  'Estadunidense',
  'Francesa',
  'Haitiana',
  'Italiana',
  'Japonesa',
  'Libanesa',
  'Mexicana',
  'Moçambicana',
  'Paraguaia',
  'Peruana',
  'Portuguesa',
  'Síria',
  'Ucraniana',
  'Uruguaia',
  'Venezuelana',
  'Outra',
] as const;

/** Sem acento e em minúsculas, para comparar o que veio digitado ou escolhido no app antigo. */
const semAcento = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * O app antigo gravava o país ("Brasil", "Venezuela"); o novo usa a nacionalidade ("Brasileira",
 * "Venezuelana"). Os países das nacionalidades da lista, com os nomes comuns de cada um.
 */
const PAISES: Record<string, (typeof NACIONALIDADES)[number]> = {
  brasil: 'Brasileira',
  alemanha: 'Alemã',
  angola: 'Angolana',
  argentina: 'Argentina',
  bolivia: 'Boliviana',
  'reino unido': 'Britânica',
  inglaterra: 'Britânica',
  'gra-bretanha': 'Britânica',
  escocia: 'Britânica',
  'pais de gales': 'Britânica',
  'irlanda do norte': 'Britânica',
  'cabo verde': 'Cabo-verdiana',
  canada: 'Canadense',
  chile: 'Chilena',
  china: 'Chinesa',
  colombia: 'Colombiana',
  coreia: 'Coreana',
  'coreia do sul': 'Coreana',
  cuba: 'Cubana',
  equador: 'Equatoriana',
  espanha: 'Espanhola',
  'estados unidos': 'Estadunidense',
  'estados unidos da america': 'Estadunidense',
  eua: 'Estadunidense',
  franca: 'Francesa',
  haiti: 'Haitiana',
  italia: 'Italiana',
  japao: 'Japonesa',
  libano: 'Libanesa',
  mexico: 'Mexicana',
  mocambique: 'Moçambicana',
  paraguai: 'Paraguaia',
  peru: 'Peruana',
  portugal: 'Portuguesa',
  siria: 'Síria',
  ucrania: 'Ucraniana',
  uruguai: 'Uruguaia',
  venezuela: 'Venezuelana',
};

/**
 * A nacionalidade da lista que corresponde ao texto: o país do app antigo vira o adjetivo
 * ("Brasil" › "Brasileira"), e a nacionalidade escrita com outra caixa fica como na lista. O que não
 * é reconhecido volta como veio (sem espaços nas pontas); vazio volta `null`.
 */
export function nacionalidadeDoPais(texto: string | null | undefined): string | null {
  const t = texto?.trim() ?? '';
  if (t === '') return null;
  const n = semAcento(t).replace(/\s+/g, ' ');
  return PAISES[n] ?? NACIONALIDADES.find((x) => semAcento(x) === n) ?? t;
}

/** `Campinas - SP` ↔ { cidade: 'Campinas', uf: 'SP' }. Sem UF (como no app antigo), só a cidade. */
export function lerNaturalidade(texto: string | null): { cidade: string; uf: string } {
  const t = (texto ?? '').trim();
  const m = t.match(/^(.*\S)\s*[-/]\s*([A-Za-z]{2})$/);
  if (m && (UFS as readonly string[]).includes((m[2] as string).toUpperCase()))
    return { cidade: m[1] as string, uf: (m[2] as string).toUpperCase() };
  return { cidade: t, uf: '' };
}

export const juntarNaturalidade = (cidade: string, uf: string) => {
  const c = cidade.trim();
  if (!c) return '';
  return uf ? `${c} - ${uf}` : c;
};

/** Link de reunião: só `https://`, sem espaços. Outro endereço não vira link na tela. */
export const linkHttps = (link: string | null | undefined): string | null =>
  link && /^https:\/\/[^\s]+$/.test(link.trim()) ? link.trim() : null;
