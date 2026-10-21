# Fase 3: segurança e sincronização

A Fase 3 liga o computador ao celular pela nuvem do psicólogo (Google Drive ou OneDrive), sempre
cifrado. Ela termina quando dois aparelhos editando sem internet se acertam sozinhos depois, tanto no
teste automático quanto no uso real.

## Situação

| Entrega | Onde | Situação |
|---|---|---|
| Motor da sincronização: captura por gatilhos, registro campo a campo com HLC, texto clínico com as duas versões num conflito, pacotes e retratos cifrados, aparelho novo pelo retrato | `packages/sync`, [ADR 0009](adr/0009-motor-da-sincronizacao.md) | ✅ com nuvem simulada |
| Simulação de 2 e 3 aparelhos offline; pacote adulterado ou trocado de lugar recusado | `packages/sync/tests` | ✅ |
| No app: entrar na conta Google/Microsoft, tela da sincronização, tela de conflitos, aparelho novo entra no consultório | `apps/web` | Em andamento |
| Kit de recuperação (24 palavras e QR em PDF), troca de senha em todos os aparelhos | | A fazer |
| Digital, rosto ou Windows Hello | | A fazer |
| Desligar um aparelho perdido (chave nova) e atalho do QR para parear | | A fazer |
| Teste real: PC e celular editando sem internet | Bruno e a psicóloga | A fazer |

## Como rodar

```bash
pnpm --filter @psieasy/sync test   # inclui 100 cenários aleatórios com três aparelhos
```
