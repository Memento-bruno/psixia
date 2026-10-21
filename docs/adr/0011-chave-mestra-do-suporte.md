# 0011. Chave mestra do suporte para quem perdeu a senha e o kit

- Situação: aceita (falta a chave de verdade: o Bruno gera e manda só a parte pública)
- Data: 2026-10-21
- Código: `packages/crypto/src/mestra.ts`, `apps/web/src/chave-mestra.ts`,
  `apps/web/src/banco/worker.ts`, `apps/web/src/telas/Suporte.tsx`, `apps/web/src/mestra/main.tsx`

## Contexto

O plano (§11, item 2) perguntava se perder a senha e o kit podia significar perder os dados. O Bruno
respondeu que não (2026-10-21, "Quero uma chave mestra"): deve existir uma terceira chave, guardada
por ele, que também abra os dados. A arquitetura continua sem servidor (ADR 0001): os dados não
saem do aparelho e da nuvem da psicóloga.

## Decisão

- **A chave:** um par X25519. A parte secreta são 32 bytes aleatórios, gerados na ferramenta
  `/app/mestra/` (roda só no navegador, sem rede). Ela sai como 24 palavras (BIP39 em português,
  para o papel) e como um arquivo protegido por uma senha do suporte (Argon2id, mesmo cofre do app).
  Só a parte pública vai para o código (`apps/web/src/chave-mestra.ts`). Enquanto ela for `null`, o
  app não faz cópia nenhuma e nada aparece na tela.
- **A cópia:** com o banco aberto, o app guarda no cofre local `mestra = { id, selada }`, a chave dos
  dados selada (`crypto_box_seal`) para a parte pública. `id` são 16 bytes de BLAKE2b da parte
  pública: se a chave do app mudar, a cópia é refeita. O backup em arquivo leva o cofre e, com ele,
  a cópia. O cofre da nuvem não leva cópia: a nuvem só serve a aparelhos que já têm a sua.
- **Ligada por padrão, dá para desligar:** Mais › Segurança › Recuperação pelo suporte. A escolha é
  a configuração `recuperacao.suporte`, que sincroniza; cada aparelho apaga ou refaz a sua cópia
  depois de abrir e depois de cada sincronização. A tela de criar a senha avisa que a recuperação
  existe e onde desligar.
- **Pedido e resposta:** perdeu a senha e o kit, a tela de bloqueio (ou a restauração de um backup)
  baixa o PEDIDO, que leva só `{ tipo, versao, criadoEm, copia }`: nenhum dado de paciente, nenhum
  outro embrulho do cofre. O suporte abre a cópia na ferramenta e gera a RESPOSTA: a chave dos dados
  embrulhada numa senha provisória (sugerida como três palavras e um número). O arquivo vai por
  e-mail/WhatsApp e a senha provisória por telefone. No app, arquivo + senha provisória + senha nova:
  o app confere que a chave abre este banco (ou este backup) e grava o cofre com a senha nova. A
  provisória nunca fica gravada no aparelho.

## Por quê

- O suporte nunca recebe dados de pacientes, só 32 bytes trancados. Para ler um prontuário, ele
  precisaria também do banco ou do backup, que continuam com a psicóloga.
- Selar para uma chave pública não exige servidor nem internet: o app tranca sozinho, e só a parte
  secreta abre.
- Senha provisória por outro canal: quem interceptar o arquivo da resposta não abre nada.
- Testes: `packages/crypto/tests/mestra.test.ts` (pedido sem nada além da cópia, resposta só com a
  provisória, palavras do papel refazem a chave, outra chave não abre) e `apps/web/tests/mestra.spec.ts`
  (tela de bloqueio, backup num aparelho novo, desligar e ligar, ferramenta gerando a chave), PC e
  celular. A chave dos testes é inventada e só entra no build `--mode e2e`.

## Consequências

- Quem tiver a parte secreta e um banco ou backup de qualquer consultório com a recuperação ligada
  abre os dados. A psicóloga precisa saber disso (sigilo do CFP, LGPD): o texto está na tela de
  criar a senha e em Mais › Segurança. Um termo de uso deve dizer o mesmo antes do lançamento.
- Perder a parte secreta (papel e arquivo) não tranca ninguém: só deixa de existir a recuperação
  pelo suporte. Trocar a chave exige uma versão nova do app; as cópias se refazem sozinhas quando
  cada aparelho abre.
- O suporte precisa confirmar quem pede (telefone) antes de responder. A ferramenta não guarda
  registro: fica a cargo do Bruno.
- Desligar a recuperação apaga a cópia do aparelho, mas backups antigos continuam com a cópia da
  época.
