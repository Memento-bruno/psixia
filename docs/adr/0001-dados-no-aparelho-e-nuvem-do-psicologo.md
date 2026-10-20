# 0001. Dados no aparelho, cópia cifrada na nuvem do próprio psicólogo

- Situação: aceita
- Data: 2026-10-20 (escolhida pelo Bruno no cartão de decisão, opção D do plano)

## Contexto

O PsiEasy 1 guarda tudo num `minhaclinica.db` no Windows. O PsiEasy 2 precisa funcionar também no
celular, ser grátis para o usuário, funcionar sem internet, e o Bruno não quer guardar dado clínico
de ninguém: se vazar, a responsabilidade tem de ser de quem tem a chave, o psicólogo.

## Decisão

- Cada aparelho tem o banco completo (local-first). Tudo funciona offline.
- Para levar os dados a outro aparelho, o app grava **pacotes cifrados** na pasta oculta do app no
  Google Drive (`appDataFolder`) ou no OneDrive (App Folder) **do próprio psicólogo**.
- A chave dos dados nasce no aparelho e nunca vai para a nuvem sem estar embrulhada pela senha.
- Não existe servidor do PsiEasy com dados de pacientes.

## Por quê

É a única opção que junta celular, custo zero para todos e nenhum dado clínico com o Bruno.
Detalhes e alternativas descartadas (servidor comum, servidor com dados cifrados, só desktop) estão na
§2 do plano de arquitetura (`psieasy-legado/plano-psieasy-2.md`, na pasta do projeto).

## Consequências

- Senha e kit de recuperação perdidos significam dados perdidos (decisão 2 do plano, ainda com o Bruno).
- Quem não tem conta Google nem Microsoft usa um aparelho só, com backup cifrado em arquivo.
- As provas da Fase 0 conferem se cada peça desta decisão funciona nos aparelhos reais (ADRs 0002 a 0005).
