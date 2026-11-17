// Regras sem criptografia, que a tela pode importar sem carregar a libsodium.

/** Mínimo de 8 caracteres; espaços e acentos contam. */
export const SENHA_MINIMA = 8;

// Palavras que aparecem primeiro em qualquer lista de senhas tentadas, com ou sem números no fim.
const COMUNS = new Set([
  'senha',
  'password',
  'qwerty',
  'qwertyuiop',
  'asdfgh',
  'abc',
  'abcdef',
  'admin',
  'brasil',
  'iloveyou',
  'teamo',
  'psicologia',
  'psicologa',
  'psicologo',
  'psi',
  'clinica',
  'consultorio',
  'terapia',
  'paciente',
  'psixia',
  'solaf',
  'psieasy',
  'mudar',
  'trocar',
]);

const SEQUENCIAS = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl'];

const semAcento = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Por que a senha nova é fácil de adivinhar, ou null se está boa. Quem copia a pasta da nuvem pode
 * testar senhas sem limite no próprio computador; o Argon2id deixa cada tentativa lenta, mas uma
 * data de nascimento ou "senha123" cai em minutos. Só vale para senha nova: a que já existe abre.
 */
export function fraquezaDaSenha(senha: string): string | null {
  if ([...senha].length < SENHA_MINIMA) return `Use pelo menos ${SENHA_MINIMA} caracteres.`;
  const s = semAcento(senha);
  if (/^\d+$/.test(s) && s.length < 12) {
    return 'Só números é fácil de adivinhar (datas, telefones). Junte palavras numa frase.';
  }
  if (new Set(s).size <= 2) return 'Muitos caracteres repetidos. Junte palavras numa frase.';
  if (SEQUENCIAS.some((q) => q.includes(s) || [...q].reverse().join('').includes(s))) {
    return 'Sequência de teclado ou do alfabeto é fácil de adivinhar. Junte palavras numa frase.';
  }
  const letras = s.replace(/[^a-z]/g, '');
  if (s.length < 16 && ((letras === '' && !/^\d+$/.test(s)) || COMUNS.has(letras))) {
    return 'Esta senha está entre as primeiras que qualquer um tenta. Junte palavras numa frase.';
  }
  return null;
}
