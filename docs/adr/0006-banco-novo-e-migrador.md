# 0006. Banco do PsiEasy 2 e migrador do banco antigo

- Situação: aceita (testada com bancos inventados; falta rodar o verificador no banco real)
- Data: 2026-10-20
- Código: `packages/db`, `packages/legacy-import`, `packages/legacy-fixtures`, `apps/verificador`

## Contexto

Requisito número 1 do projeto: todo `minhaclinica.db` que existe hoje abre no PsiEasy 2 sem
perder nada. O banco antigo tem datas em texto `DD/MM/AAAA`, valores ora REAL ora texto `150,00`,
horas em texto livre (`08h`, `07h-08h`), máscaras vazias do Qt (`() -`), nunca migrou de schema
(`user_version = 0`) e pode variar entre versões (mapa do banco §10). O banco novo tem de nascer
pronto para a sincronização (ADR 0004): UUIDv7, lápide `excluido_em`, registro de alterações.

## Decisão

**Banco novo (`packages/db`)**

- As tabelas do plano §5.4 escritas com **Drizzle** (`src/schema.ts`). O SQL das migrações é
  gerado pelo `drizzle-kit` (`drizzle/0000_inicial.sql`) e embutido em `src/migracoes.gerado.ts`,
  para o mesmo código aplicar as migrações no navegador, no Windows e nos testes. O CI falha se o
  schema mudar sem a migração ser gerada (`pnpm --filter @psieasy/db db:conferir`).
- Migrações **numeradas desde o primeiro dia**: cada uma roda numa transação, grava uma linha em
  `schema_migrations` e atualiza o `PRAGMA user_version`. Banco de versão mais nova que o app é
  recusado com uma mensagem clara.
- Chaves estrangeiras **ligadas** em toda conexão; `CHECK` em booleanos e listas (situação do
  paciente, presença, tipo de campo). Dinheiro em centavos inteiros, datas ISO.
- Um contrato mínimo de SQLite síncrono (`Banco`: `exec`, `run`, `all`) com dois adaptadores:
  `node:sqlite` (testes e linha de comando) e SQLite3 Multiple Ciphers em WebAssembly (navegador).
  A gravação usa os nomes de coluna do schema do Drizzle e os tipos de `$inferInsert`, sem depender
  de um driver do Drizzle.
- UUIDv7 próprio (RFC 9562), com contador dentro do mesmo milissegundo para os IDs saírem sempre em
  ordem.

**Migrador (`packages/legacy-import`)**

1. Confere o cabeçalho (`SQLite format 3`) e o `PRAGMA integrity_check`; recusa explicando, sem
   alterar nada.
2. Abre só uma **cópia, somente leitura** (no navegador, em memória; na linha de comando, numa pasta
   temporária).
3. Lê `PRAGMA table_info` e aceita tabelas e colunas faltando ou sobrando; o relatório lista tudo.
4. Converte pelas regras do plano §9.3 (`src/converter.ts`, funções puras com testes).
5. Grava **tudo numa transação**. Qualquer erro desfaz a importação inteira.
6. Cada linha antiga vai como estava (JSON) para `legado_linhas`, **ligada ao registro novo** que
   gerou (`registro_tabela`, `registro_id`). Tabelas desconhecidas também são guardadas.
7. Cria os modelos de formulário "padrão PsiEasy" (anamnese com 23 campos em 3 seções; histórico com
   14 campos em 2 seções, com 💊 ♿ ❤️‍🩹 como alertas e "comportamentos de risco" como sensível),
   com `chave_legado` em cada campo e ordem em índice fracionário.
8. Gera o **relatório de conferência** recalculando tudo dos dois lados **em SQL**, sem reaproveitar
   o código da importação: linhas guardadas por tabela, quantidades, sessões e soma dos valores por
   paciente, total pago, presenças e faltas, e respostas preenchidas por pergunta.

Regras que não estavam no plano:

- **Idempotência pelo SHA-256 do arquivo.** O mesmo arquivo de novo devolve a importação que já
  existe. Um arquivo diferente por cima de uma importação é recusado; com `refazer`, o que a
  importação anterior criou é apagado e a nova entra, sem duplicar.
- **Sessão, ficha ou recibo de um código que não existe** (o app antigo não ligava as chaves
  estrangeiras): cria um paciente "Paciente sem cadastro (P000042)", inativo, para não perder nada.
- **Data da anamnese** (`data_criacao`) vai para `respostas_formulario.preenchido_em`, não para
  `atualizado_em`: as colunas de controle são da sincronização e não podem receber datas antigas.
- **A importação não escreve no registro de alterações** (`alteracoes`). Na Fase 3, o banco
  importado vira a primeira "foto" que a sincronização envia; escrever 100 mil alterações campo a
  campo agora só deixaria a importação lenta.
- O relatório leva **só contagens, totais e códigos de paciente** (`P000123`), nunca nomes ou texto
  clínico. Um teste confere isso.

**Provas (`packages/legacy-fixtures` e testes)**

- Gerador de bancos antigos **inventados** com todos os formatos do mapa do banco, em 6 variações:
  1.0.6.0, sem as tabelas criadas sob demanda, "antigo" (colunas faltando; as versões 0.0.1 e 0.1.0
  têm o mesmo schema da 1.0.6.0, e a variação protege contra versões não conferidas e bancos
  editados à mão), colunas e tabela a mais, códigos numéricos e datas ISO.
- Teste de propriedade com **2.000 bancos aleatórios** a cada push: toda linha guardada, mesmo
  número de sessões e mesma soma por paciente (conferida por uma terceira fonte, os próprios dados
  gerados), chaves estrangeiras íntegras e segunda importação sem duplicar.
- Teste que falha se alguma das **99 colunas** ficar sem destino ou apontar para coluna inexistente.

**Verificador (`apps/verificador`)**

- Página que roda no navegador: o usuário escolhe o `minhaclinica.db`, a migração roda num Web
  Worker, com o mesmo SQLite3MC do app, num banco só em memória, e a tela mostra o relatório.
- A página publicada tem `Content-Security-Policy` com `connect-src 'self'`: o navegador **impede**
  qualquer envio para fora. Um teste do Playwright confere isso e que nenhuma requisição sai.
- Também existe pela linha de comando: `pnpm --filter @psieasy/legacy-import verificar arquivo.db`.

## Consequências

- O banco real do Bruno nunca precisa sair do computador dele para provar a migração.
- "Refazer importação" apaga de verdade o que a importação anterior criou. Hoje não há problema
  (nada sincroniza ainda); a partir da Fase 3, refazer depois de sincronizar vai precisar de
  lápides em vez de apagar, e a tela vai ter de avisar que o que foi editado depois se perde.
- O SQLite3MC do verificador vem do zip oficial com SHA-256 fixado (`packages/sqlite3mc`, ADR
  0002). Um teste roda o verificador com esse motor no Node e confere que o relatório sai igual ao
  do `node:sqlite` nas 6 variações de banco antigo.
- O verificador rodou no banco real do Bruno em 2026-10-20: conferência 100% OK. Os zips antigos foram
  lidos em 2026-10-21: 0.0.1 e 0.1.0 têm o schema da 1.0.6.0; 1.0.1, 1.0.2 e 1.0.5
  não puderam ser lidas, e por isso um teste confere que colunas a mais (`ALTER TABLE`) são
  guardadas e relatadas (`docs/fase-1.md`, Versões antigas).
