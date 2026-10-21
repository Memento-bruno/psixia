// Tema claro, escuro ou automático (segue o aparelho). Guardado no navegador por enquanto; quando
// as configurações forem para o banco, a escolha vai junto e sincroniza.

export type Tema = 'claro' | 'escuro' | 'automatico';
const CHAVE = 'psieasy.tema';

export function lerTema(): Tema {
  try {
    const t = localStorage.getItem(CHAVE);
    return t === 'claro' || t === 'escuro' ? t : 'automatico';
  } catch {
    return 'automatico';
  }
}

export function aplicarTema(tema: Tema): void {
  const raiz = document.documentElement;
  if (tema === 'automatico') raiz.removeAttribute('data-tema');
  else raiz.setAttribute('data-tema', tema);
  try {
    if (tema === 'automatico') localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, tema);
  } catch {
    // navegador sem armazenamento: o tema vale só nesta sessão
  }
}
