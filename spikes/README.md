# Provas técnicas (Fase 0)

Protótipos **descartáveis**: servem para provar que uma peça funciona, não para virar o app.
O código que sobreviver entra nos pacotes de `packages/` na Fase 1, reescrito e testado.

| Pasta | Prova | ADR |
|---|---|---|
| `sqlite-opfs` | 1. Banco SQLite cifrado gravando no armazenamento do navegador | 0002 |
| `nuvem-drive` | 2. Pacotes cifrados indo e voltando pela pasta oculta do app no Google Drive e no OneDrive | — |
| `typst-pdf` | 3. Recibo e declaração em PDF com Typst, offline | 0003 |
| `passkey-prf` | 4. Destravar o cofre com digital, rosto ou Windows Hello | 0005 |
| `sync` | 6. Sincronização própria com conflitos de texto clínico preservados | 0004 |

Situação de cada prova e roteiro de testes nos aparelhos: [docs/fase-0.md](../docs/fase-0.md).
