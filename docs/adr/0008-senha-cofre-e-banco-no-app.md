# 0008. Senha, cofre de chaves e banco cifrado dentro do app

- Situação: aceita
- Data: 2026-10-21
- Código: `packages/crypto`, `apps/web/src/banco`

## Contexto

A Fase 2 pede "senha obrigatória para abrir e bloqueio automático por inatividade" num aparelho
só. A Fase 3 vai acrescentar kit de recuperação, digital e sincronização, que precisam da mesma
chave do banco. As provas 1 e 4 (ADR 0002 e 0005) já mostraram o banco cifrado no OPFS e a
passkey nos três aparelhos de teste.

## Decisão

- **Criptografia de envelope desde o primeiro dia** (plano §4.3): o banco é cifrado pelo SQLite3MC
  (ChaCha20-Poly1305) com uma **chave dos dados** aleatória de 32 bytes. A senha passa pelo
  **Argon2id** (3 passadas, 64 MiB) e vira a chave que só **embrulha** a chave dos dados
  (XChaCha20-Poly1305, libsodium).
- O cofre (sal, parâmetros, chave embrulhada) fica num arquivo `cofre.db` separado, sem cifra:
  sem a senha ele não serve para nada. O banco fica em `psieasy.db`, os dois no OPFS pelo VFS
  `opfs-sahpool`.
- Tudo roda num **Web Worker**: a chave nunca chega à tela, e o Argon2id e a importação não travam
  a interface.
- Senha com pelo menos 8 caracteres; acentos são normalizados (NFC) para valer igual em qualquer
  teclado.
- **Bloqueio automático** depois de 10 minutos sem toque, tecla ou rolagem, e um botão "Bloquear"
  em "Mais". Bloquear fecha o banco e esquece a chave.
- Na primeira abertura com o banco vazio, o app oferece **importar o PsiEasy antigo** (o migrador
  da Fase 1, no próprio aparelho, com o relatório de conferência) ou usar pacientes de exemplo
  inventados.

## Por quê

- Trocar a senha reembrulha 32 bytes em vez de recifrar o banco inteiro.
- Na Fase 3, o kit de recuperação e a digital viram outros embrulhos da mesma chave, sem migração.
- 64 MiB de memória é o máximo seguro para celulares simples; acima disso o navegador pode fechar.

## Consequências

- **Esquecer a senha, por enquanto, é perder o acesso ao banco do app novo.** Até o kit de
  recuperação (Fase 3), a proteção é o backup cifrado em arquivo (próximo passo desta fase) e o
  próprio `minhaclinica.db`, que continua intacto no computador.
- O worker tem ~830 KB (SQLite, libsodium, migrador). Ele só carrega depois da primeira tela e,
  com o app instalado (PWA), fica guardado no aparelho.
