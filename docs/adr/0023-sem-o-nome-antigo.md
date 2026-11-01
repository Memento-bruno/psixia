# 0023. Tirar o nome antigo (PsiEasy) do app

- Situação: aceita
- Data: 2026-11-01
- Complementa o [ADR 0013](0013-nome-psixia.md)

## Contexto

"PsiEasy" é marca registrada de outro programa. O Bruno pediu (2026-11-01) para desvincular tudo
que tem esse nome. O ADR 0013 trocou o nome do app, mas deixou o nome antigo em textos que falam
do app antigo ("Importar do PsiEasy antigo"), nos formulários "(padrão PsiEasy)" e nos pacotes
`@psieasy/*`.

## Decisão

Agora, sem depender de domínio nem de contas novas:

- **Textos visíveis** no app, no site e no verificador: o app antigo passa a ser "a versão antiga"
  ("Importar da versão antiga", "Usa a versão antiga?"). As mensagens de erro da importação também.
- **Formulários padrão**: "Anamnese (padrão Psixia)" e "Histórico médico e psicológico
  (padrão Psixia)". A migração 8 (`0007_modelos_padrao_psixia.sql`) troca só o final do nome nos
  bancos que já existem; um formulário renomeado pela psicóloga fica como está. O título do
  relatório em PDF (`documentos/textos.ts`) aceita os dois finais, para o caso de um aparelho
  ainda na versão anterior mandar o nome velho pela sincronização.
- **Pacotes**: `@psieasy/*` → `@psixia/*`, o projeto raiz `psixia` e o comando `psixia-migrar`.

Fica **igual de propósito**, porque mudar faz bancos, backups e aparelhos pararem de abrir: os
contextos de criptografia `psieasy.*.v1`, a marca `PSIEASY-BACKUP`, o banco `psieasy.db` e o pool
OPFS, as chaves de `localStorage` `psieasy.*`, o canal `psieasy-entrar`, o cache do service worker,
a extensão `.psieasy`, a coluna `padrao_psieasy` e o código de erro `nao_e_psieasy`. Ninguém vê
esses nomes.

Fica **para quando existir o domínio e a conta Google da empresa**: o e-mail de suporte
(`psieasy@outlook.com`), a URL e o Worker (`psieasy-provas`), o repositório, os nomes dos apps de
login no Google e na Microsoft (o nome da Microsoft define a pasta `Apps/PsiEasy` do OneDrive, que
aparece na política de privacidade) e o nome da versão antiga na Microsoft Store (atualização 1.0.7).

O caminho `Documentos\PsiEasy\data\minhaclinica.db` continua escrito na Ajuda, na importação e no
verificador: é a pasta que a versão antiga cria no computador, e sem ele a psicóloga não acha o
arquivo.

## Consequências

- Quem já usa o app vê os formulários com o nome novo depois de atualizar; respostas, versões e
  histórico não mudam (só o nome do modelo).
- Os documentos antigos (`docs/fase-*.md`, ADRs anteriores) continuam citando o nome antigo como
  registro histórico.

## Atualização de 2026-11-01 (segundo passo)

O Bruno autorizou tirar o nome de todo lugar possível: a única usuária da versão antiga é a esposa
dele, que já está migrando. Mudou também, sempre lendo o que já existe:

- Chaves do navegador `psieasy.*` → `psixia.*`. Na abertura (`apps/web/src/chavesAntigas.ts`,
  primeiro import do `main.tsx` e do `entrar.ts`), cada chave antiga de `localStorage` e
  `sessionStorage` é copiada para a nova (sem passar por cima de uma que já exista) e apagada.
- Backup novo começa com `PSIXIA-BACKUP`; os que começam com `PSIEASY-BACKUP` continuam abrindo.
  A marca fica fora da cifra, então nada muda no conteúdo. Um aparelho ainda na versão anterior não
  abre o backup novo (o app se atualiza sozinho ao abrir com internet).
- Cache do service worker `psixia-*` (os `psieasy-*` são apagados), canal e janela do login
  `psixia-entrar`, nomes dos plugins de build, pastas temporárias dos testes, `PSIXIA_RODADAS`,
  código de erro `nao_e_banco_antigo` e os nomes internos das provas.
- O caminho `Documentos\PsiEasy\data` saiu dos textos: agora "pasta `data` do app antigo, dentro de
  `Documentos`".

Os contextos de criptografia, o arquivo do banco no navegador (`psieasy.db`, pool `psieasy`) e a
coluna `padrao_psieasy` esperam a escolha do Bruno: trocar exige continuar lendo os nomes antigos
(o kit de 24 palavras, a digital, os pacotes na nuvem e os backups foram feitos com eles).
