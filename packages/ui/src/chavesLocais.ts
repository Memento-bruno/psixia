// As chaves que o app guarda no navegador (localStorage e sessionStorage) se chamavam
// `psieasy.*` antes do nome Psixia (ADR 0023). Na abertura, cada chave antiga vira `psixia.*`, uma
// vez só: tema, cor, conta lembrada e logins em andamento continuam como estavam. Precisa rodar
// antes de qualquer leitura (primeira linha do main.tsx e do entrar.ts).
const ANTIGO = 'psieasy.';
const NOVO = 'psixia.';

function migrar(armazenamento: Storage): void {
  const antigas: string[] = [];
  for (let i = 0; i < armazenamento.length; i++) {
    const chave = armazenamento.key(i);
    if (chave?.startsWith(ANTIGO)) antigas.push(chave);
  }
  for (const chave of antigas) {
    const nova = NOVO + chave.slice(ANTIGO.length);
    const valor = armazenamento.getItem(chave);
    if (valor !== null && armazenamento.getItem(nova) === null) armazenamento.setItem(nova, valor);
    armazenamento.removeItem(chave);
  }
}

export function migrarChavesLocais(): void {
  for (const nome of ['localStorage', 'sessionStorage'] as const) {
    try {
      migrar(globalThis[nome]);
    } catch {
      // Navegador sem armazenamento (janela anônima restrita): não há o que trazer.
    }
  }
}
