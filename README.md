# Solaf

Software para psicólogos organizarem pacientes, sessões, prontuário, financeiro e documentos.
Criado por Bruno Felix Fonseca. Esta é a reconstrução do zero da versão antiga do app (1.0.6.0 na
Microsoft Store), com o nome novo Solaf (o nome antigo é marca registrada de outro programa; veja o
[ADR 0013](docs/adr/0013-nome-psixia.md), o [ADR 0023](docs/adr/0023-sem-o-nome-antigo.md) e o
[ADR 0030](docs/adr/0030-nome-solaf.md)).

**Como funciona:** os dados moram no aparelho do psicólogo (computador e celular), cifrados, e
passam de um aparelho para o outro pela nuvem do próprio psicólogo (Google Drive ou OneDrive), sempre
cifrados. Não existe servidor do Solaf com dados de pacientes. Veja o
[ADR 0001](docs/adr/0001-dados-no-aparelho-e-nuvem-do-psicologo.md).

## Situação

Fase 1: banco novo e migrador do banco antigo ([docs/fase-1.md](docs/fase-1.md)). As provas
técnicas da Fase 0 estão em [docs/fase-0.md](docs/fase-0.md).

## Estrutura

```
apps/      verificador do banco antigo; app web (PWA) e app Windows (Tauri) a partir da Fase 2
packages/  db (banco novo), legacy-import (migrador), legacy-fixtures (bancos antigos inventados),
           sqlite3mc (SQLite cifrado oficial, SHA-256 fixado)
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
