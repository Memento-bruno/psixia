// "Sair e limpar este navegador" (pedido do Bruno, 01/11): depois de o worker apagar o banco e o
// cofre, a tela apaga o resto do que o Psixia guardou neste navegador. Só o navegador: nada aqui
// fala com o Google Drive ou o OneDrive, onde a cópia do consultório continua inteira.

async function semFalhar(passo: () => unknown): Promise<void> {
  try {
    await passo();
  } catch {
    // Um passo que o navegador não tem (ou recusa) não impede os outros.
  }
}

type PastaOpfs = FileSystemDirectoryHandle & { keys(): AsyncIterable<string> };

/** Apaga localStorage, sessionStorage, caches, IndexedDB, o que sobrou no OPFS e o service worker (o app não usa cookies). */
export async function limparNavegador(): Promise<void> {
  await semFalhar(() => localStorage.clear());
  await semFalhar(() => sessionStorage.clear());
  await semFalhar(async () => {
    for (const nome of await caches.keys()) await caches.delete(nome);
  });
  await semFalhar(async () => {
    for (const { name } of await indexedDB.databases()) {
      if (name) indexedDB.deleteDatabase(name);
    }
  });
  await semFalhar(async () => {
    const raiz = (await navigator.storage.getDirectory()) as PastaOpfs;
    const nomes: string[] = [];
    for await (const nome of raiz.keys()) nomes.push(nome);
    for (const nome of nomes) await semFalhar(() => raiz.removeEntry(nome, { recursive: true }));
  });
  await semFalhar(async () => {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
  });
}
