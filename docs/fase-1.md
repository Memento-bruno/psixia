# Fase 1: base do app e migrador

A Fase 1 entrega o banco novo e o migrador do banco antigo, que é o requisito número 1: todo
`minhaclinica.db` abre no PsiEasy 2 sem perder nada. Ela termina quando o migrador passa em todos
os bancos de teste **e no banco real do Bruno**, com o relatório de conferência batendo 100%.
Decisões e porquês: [ADR 0006](adr/0006-banco-novo-e-migrador.md).

## Situação

| Entrega | Onde | Situação |
|---|---|---|
| Tabelas do PsiEasy 2 (plano §5.4) com Drizzle, migrações numeradas | `packages/db` | ✅ |
| UUIDv7, `excluido_em`, `criado_em`, `atualizado_em` em toda tabela que sincroniza | `packages/db` | ✅ (teste confere) |
| Dinheiro em centavos, datas ISO, `CHECK` em booleanos e listas, chaves estrangeiras ligadas | `packages/db` | ✅ |
| Migrador: cópia só leitura, detecção de versão, regras do §9.3, `legado_linhas`, uma transação | `packages/legacy-import` | ✅ |
| Relatório de conferência (quantidades, total por paciente, o que precisou de interpretação) | `packages/legacy-import` | ✅ |
| Rodar duas vezes sem duplicar; "refazer importação" | `packages/legacy-import` | ✅ |
| Bancos antigos inventados com todos os formatos do banco real (6 variações) | `packages/legacy-fixtures` | ✅ |
| 2.000 bancos aleatórios a cada push; teste das 99 colunas | `packages/legacy-import/tests` | ✅ |
| Página do verificador (navegador, sem rede) e verificador de linha de comando | `apps/verificador`, `psieasy-migrar` | ✅ no Chromium |
| SQLite3MC baixado do zip oficial com SHA-256 fixado (ADR 0002) | `packages/sqlite3mc` | ✅ 2.6.1 (SQLite 3.54.0) |
| Bancos das versões antigas | `docs/fase-1.md` §Versões antigas | ✅ 0.0.1 e 0.1.0 iguais à 1.0.6.0; colunas a mais ou a menos de qualquer versão são guardadas e relatadas |
| **Verificador no banco real** | PC do Bruno | ✅ 2026-10-20: conferência OK, nada se perdeu |

## O que depende do Bruno

1. ~~Rodar o verificador no `minhaclinica.db` real~~: feito em 2026-10-20, conferência 100% OK
   (749 pacientes, 1.995 sessões, 140 anamneses, 67 históricos, totais em reais iguais).
2. ~~Deixar o PC conectado para abrir os zips antigos~~: feito em 2026-10-21 (veja abaixo).
3. Ativar a proteção da branch `main` no GitHub (nada entra sem testes verdes e sem aprovação).

## Versões antigas

Em 2026-10-21 os zips de `E:\VSC` foram lidos no PC do Bruno, só para leitura.

- **Conferido:** as versões 0.0.1 e 0.1.0 (BETA), as mais antigas, criam as tabelas com um
  `conexao.py` **idêntico byte a byte** ao da 1.0.6.0. As tabelas `anamnese` e
  `profissional_cadastrado`, criadas por outras telas, têm as mesmas colunas, e os `INSERT` e
  `UPDATE` usam as mesmas colunas. Nenhuma das três versões tem `ALTER TABLE`.
- **Não conferido:** as 1.0.1, 1.0.2 e 1.0.5 ficam no meio. Os zips delas passam de 400 MB e não
  foram copiados. Não existem zips 1.0.3 e 1.0.4. O mais provável é que tenham o mesmo schema,
  mas uma delas pode ter criado uma coluna que depois sumiu do código. Como as tabelas usam
  `CREATE TABLE IF NOT EXISTS`, essa coluna continuaria hoje no banco de quem instalou aquela versão.

Por isso o migrador não depende do schema exato:

- **Coluna a mais:** é guardada com o valor em `legado_linhas` e listada no relatório como
  "diferente da 1.0.6.0". Há um teste com `ALTER TABLE`.
- **Coluna a menos:** o campo fica vazio, sem erro.
- **Tabela a mais:** é guardada inteira.

As variações "antigo" (colunas faltando) e "colunas-extras" entram nos 2.000 bancos aleatórios a
cada push.

## Como rodar

```bash
pnpm install
pnpm test                                   # inclui os 2.000 bancos aleatórios
PSIEASY_RODADAS=20000 pnpm --filter @psieasy/legacy-import test   # mais rodadas, se quiser
pnpm --filter @psieasy/verificador test:e2e # página do verificador no Chromium
pnpm --filter @psieasy/verificador dev      # abrir a página para testar à mão
pnpm --filter @psieasy/legacy-import verificar caminho/minhaclinica.db
pnpm --filter @psieasy/db db:gerar          # depois de mudar packages/db/src/schema.ts
```
