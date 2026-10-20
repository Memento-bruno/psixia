# PsiEasy 2

Software para psicólogos organizarem pacientes, sessões, prontuário, financeiro e documentos.
Criado por Bruno Felix Fonseca. Esta é a reconstrução do PsiEasy (1.0.6.0 na Microsoft Store) do zero.

**Como funciona:** os dados moram no aparelho do psicólogo (computador e celular), cifrados, e
passam de um aparelho para o outro pela nuvem do próprio psicólogo (Google Drive ou OneDrive), sempre
cifrados. Não existe servidor do PsiEasy com dados de pacientes. Veja o
[ADR 0001](docs/adr/0001-dados-no-aparelho-e-nuvem-do-psicologo.md).

## Situação

Fase 0: provas técnicas. Resultado de cada prova em [docs/fase-0.md](docs/fase-0.md).

## Estrutura

```
apps/      app web (PWA) e app Windows (Tauri), a partir da Fase 1
packages/  regras, banco, sincronização, cifra, formulários, documentos, a partir da Fase 1
spikes/    provas técnicas descartáveis da Fase 0
docs/adr/  registros de decisão
```

## Regras do repositório

- Dado real de paciente **nunca** entra aqui. Testes usam dados inventados.
- Toda mudança entra por pull request com testes verdes.
- Cada decisão importante vira um ADR em `docs/adr/`.

## Desenvolvimento

Requer Node 22 e pnpm 10.

```bash
pnpm install
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e
```
