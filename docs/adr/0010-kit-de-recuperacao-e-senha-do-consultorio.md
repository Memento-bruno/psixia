# 0010. Kit de recuperação e a senha do consultório em todos os aparelhos

- Situação: substituída em parte por 0018 (entrar pela conta)
- Data: 2026-10-21
- Código: `packages/crypto/src/kit.ts`, `packages/crypto/src/embrulho.ts`,
  `packages/sync/src/sincronizador.ts`, `apps/web/src/banco/worker.ts`, `apps/web/src/telas/Kit.tsx`

## Contexto

O plano (§4.3 e §11) aceita que senha esquecida sem kit é dado perdido: não há servidor que guarde
uma cópia. O kit precisa então abrir os dados no aparelho (senha esquecida) e na nuvem (aparelho
perdido e senha esquecida). Com a sincronização, a senha também precisa ser a mesma em todos os
aparelhos, senão cada um abre com uma senha diferente.

## Decisão

- **Kit:** 24 palavras do padrão BIP39 (lista em português, 256 bits de acaso, `@scure/bip39`).
  Delas sai a CHAVE DO KIT (BLAKE2b com contexto `psieasy.kit.v1`), sem Argon2id: 2^256 já é acaso
  de sobra. As palavras aparecem uma vez; o app só segue depois de a pessoa digitar 3 delas,
  sorteadas. O PDF (Typst) traz as palavras e um QR com o mesmo texto, e só é baixado, nunca
  "compartilhado".
- **No aparelho:** o cofre local ganha `kit`. Sem sincronização, o kit embrulha a chave dos dados
  (`via: 'dados'`). Com sincronização, embrulha a chave do consultório (`via: 'consultorio'`) e o
  cofre guarda também a chave dos dados embrulhada pela do consultório (`consultorio`). A chave do
  kit fica dentro do banco cifrado (`sync_local`, nunca no retrato), para valer na nuvem quando a
  sincronização for ligada depois.
- **Na nuvem:** cada troca de senha ou de kit grava um cofre novo em `v1/cofres/<chave>/<ms>.json`
  com `kit` (chave do consultório embrulhada pelo kit), `motivo`, `de` e um **selo** (BLAKE2b com
  uma chave derivada da chave do consultório). Um aparelho só aceita um cofre cujo selo confere: quem
  mexer na pasta da nuvem não consegue trocar a senha nem o kit que os aparelhos adotam.
- **Troca de senha:** reembrulha a chave dos dados aqui e pede um cofre novo para a nuvem
  (`cofre_pendente`, gravado na próxima rodada, juntando com o kit do cofre mais recente). Os outros
  aparelhos veem `motivo: 'senha'` de outro aparelho e pedem a senha nova uma vez; ela só é aceita se
  abrir a mesma chave do consultório.
- **Esqueci a senha:** na tela de bloqueio, o kit abre a chave dos dados e a pessoa escolhe outra
  senha, que vai também para a nuvem. Num aparelho novo, "entrar com o kit" baixa o consultório pelo
  kit e a senha escolhida passa a valer em todos.

## Por quê

- Envelope (ADR 0008): trocar a senha ou fazer um kit novo só reembrulha 32 bytes.
- Guardar a chave do kit no banco não abre nada a mais: quem abre o banco já tem as chaves que o kit
  abriria. A exceção é um aparelho perdido; ao desligá-lo (próxima entrega), a chave do consultório
  muda e o kit precisa ser refeito.
- Testes: `packages/crypto/tests/kit.test.ts`, `packages/sync/tests/cofre.test.ts` (kit na nuvem,
  senha trocada offline com kit feito em outro aparelho, cofre adulterado ignorado),
  `apps/web/tests/kit.spec.ts` e o fim de `apps/web/tests/sincronizacao.spec.ts` (troca de senha
  chegando ao celular, notebook entrando pelo kit).

## Consequências

- O kit antigo deixa de valer quando um kit novo é feito (em qualquer aparelho).
- O backup em arquivo ainda abre só com a senha da época do backup; abrir um backup pelo kit fica
  para depois.
- Desligar um aparelho perdido troca a chave do consultório e exige um kit novo (Fase 3, próxima
  entrega).
