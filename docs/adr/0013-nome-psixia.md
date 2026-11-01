# 0013. O app passa a se chamar Psixia

- Situação: aceita (o Bruno conferiu no INPI em 2026-10-23: não existe Psixia)
- Data: 2026-10-23
- Código: textos das telas em `apps/web/src`, `packages/ui/src/componentes/Shell.tsx`,
  `apps/web/src/documentos/kit.typ`, `scripts/montar-site-provas.mjs`

## Contexto

Já existe outro programa chamado PsiEasy com registro no INPI. O Bruno escolheu o nome Psixia. Na
web e nas lojas de apps não aparece nada com esse nome; a busca no INPI (classes 9, 42 e 44) fica com
o Bruno, porque o INPI não abre a partir do ambiente do Claude. Ele conferiu: não existe Psixia
no INPI.

O app já tem dados de verdade: bancos cifrados no aparelho, backups, pastas na nuvem e chaves de
acesso. Trocar um identificador interno pode deixar esses dados sem abrir.

## Decisão

Troca **só o nome que a pessoa vê**: títulos das páginas, telas, mensagens, nome da chave de acesso
mostrado pelo aparelho, nomes de arquivos baixados (CSV, kit, backup) e o texto do kit em PDF.

Fica **igual de propósito**, porque mudar perde ou esconde dados:

- contextos de criptografia (`psieasy.cofre.v1`, `psieasy.embrulho.v1`, `psieasy.passkey.v1`,
  `psieasy.kit.v1`, `psieasy.cofre.selo.v1`) e a marca `PSIEASY-BACKUP` no início do backup;
- o banco no aparelho (`psieasy.db`, pool OPFS `psieasy`), as chaves de `localStorage`
  (`psieasy.tema`, `psieasy.nuvem.*`), o canal `psieasy-entrar` e o cache `psieasy-*` do service
  worker;
- a extensão `.psieasy` do backup, a coluna `padrao_psieasy` e os nomes dos formulários
  "(padrão PsiEasy)", que já estão gravados nos bancos;
- os nomes dos pacotes (`@psieasy/*`; trocados para `@psixia/*` no ADR 0023);
- a pasta da nuvem (OneDrive `Apps/PsiEasy` vem do nome do app no cadastro da Microsoft);
- tudo que fala do app antigo, que continua se chamando PsiEasy ("PsiEasy antigo",
  `Documentos\PsiEasy\data\minhaclinica.db`).

Ficam para um passo separado, com o Bruno: o nome do repositório, o Worker e a URL
(`psieasy-provas.brunofelixf.workers.dev`), os nomes dos apps de login no Google e na Microsoft e o
domínio. A URL entra nos endereços de retorno do login já cadastrados, e a origem da página é onde
moram o banco e as chaves de acesso no navegador: trocar a URL sem um plano de mudança faz o app
abrir vazio no endereço novo.

## Consequências

- Quem já usa o app não perde nada: só os textos mudam.
- Os nomes internos `psieasy` continuam no código. Não são vistos pela psicóloga.
- A troca de URL/domínio precisa de um plano próprio (backup e restauração, ou sincronização pela
  nuvem, no endereço novo).
