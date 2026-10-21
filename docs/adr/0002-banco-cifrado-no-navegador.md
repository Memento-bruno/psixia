# 0002. Banco cifrado no navegador: SQLite3 Multiple Ciphers sobre o OPFS

- Situação: aceita. Passou no Chromium (teste automático), no Chrome do Windows, num Samsung S26 Ultra e num iPhone 11 (Safari), em 2026-10-20. Falta ver se o iPhone mantém os dados depois de dias sem abrir
- Data: 2026-10-20
- Prova: `spikes/sqlite-opfs` (prova 1)

## Contexto

No celular o app roda no navegador (PWA). O banco precisa ser o mesmo SQLite do Windows (para ler o
legado e usar o mesmo SQL), ficar guardado no aparelho e estar **cifrado no disco**: se alguém copiar
os arquivos do navegador, não lê nada.

## Decisão

- **SQLite3 Multiple Ciphers (SQLite3MC)** compilado para WebAssembly, cifra **ChaCha20-Poly1305**.
- Guardado no **OPFS** (o "disco" privado de cada site no navegador) pelo VFS **`opfs-sahpool`**.
- O SQLite3MC cifra "embrulhando" o VFS de baixo: abrimos o banco pelo VFS
  `multipleciphers-opfs-sahpool` e passamos a chave com `PRAGMA hexkey`.
- Tudo roda num Web Worker (o acesso síncrono ao OPFS só existe em workers e não trava a tela).

## Por quê (o que a prova mediu)

Teste automático em `spikes/sqlite-opfs/tests/prova1.spec.ts`, Chromium 141, perfil computador e
perfil celular (Pixel 7), 1.000 pacientes sintéticos:

| Medida | Computador | Celular emulado |
|---|---|---|
| Criar e gravar 1.000 pacientes | ~270 ms | ~270 ms |
| Abrir com a chave | ~41 ms | ~41 ms |
| Lista completa ordenada por nome | ~23 ms | ~25 ms |
| Lista depois de fechar e reabrir a aba | ~67 ms | ~59 ms |
| Chave errada | recusada | recusada |
| Arquivo no OPFS | sem cabeçalho SQLite e sem nenhum texto legível | idem |

Meta do plano: lista em menos de 100 ms. Atendida.

`opfs-sahpool` em vez do VFS `opfs`: não exige os cabeçalhos COOP/COEP nem SharedArrayBuffer, é o
mais rápido e o recomendado pelo SQLite para um app que abre o banco numa aba só.

## Consequências

- **Uma aba por vez:** o `opfs-sahpool` não deixa duas abas abrirem o mesmo banco. O app vai usar
  a Web Locks API para avisar "o PsiEasy já está aberto em outra aba". Na Fase 2.
- **De onde vem o SQLite3MC:** a prova 1 usou o pacote npm `@aztec/sqlite3mc-wasm` 5.2.1 (SQLite3MC
  2.3.5, SQLite 3.53.2), e a prova continua com ele. Desde a Fase 1 o app usa `packages/sqlite3mc`:
  o `sqlite3.mjs` e o `sqlite3.wasm` copiados do zip oficial da release 2.6.1 de
  `utelle/SQLite3MultipleCiphers` (SQLite 3.54.0, publicada em 2026-10-12), sem terceiros no meio.
  O SHA-256 do zip fica em `packages/sqlite3mc/fonte.json` e o de cada arquivo em
  `vendor/SHA256SUMS`. `pnpm --filter @psieasy/sqlite3mc vendorizar` baixa o zip, confere o
  SHA-256 e extrai; `conferir:zip` compara `vendor/` com o zip oficial; `conferir` (roda em todo
  `pnpm test`) confere `vendor/` sem rede. Ao carregar, o pacote recusa um motor de versão diferente
  da registrada. Para atualizar: mudar versão, URL e SHA-256 em `fonte.json`, rodar `vendorizar` e
  os testes.
- **No Windows (Tauri)** o mesmo SQLite3MC roda nativo, com a mesma cifra: o arquivo é compatível.
- A chave usada no banco é a chave dos dados (aleatória, 256 bits), nunca a senha direto (§4.3 do plano).
- **Falta:** abrir a página da prova num iPhone e num Android de verdade (Safari tem regras próprias
  de armazenamento) e conferir que os dados sobrevivem a fechar o navegador e a alguns dias sem uso.
  Plano B se o iPhone falhar: banco em memória e cópia cifrada salva a cada alteração.
