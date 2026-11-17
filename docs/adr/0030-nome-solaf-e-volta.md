# ADR 0030: Solaf por um dia, e a volta para Psixia

- Data: 2026-11-17
- Estado: Aceita. O nome continua **Psixia** ([ADR 0013](0013-nome-psixia.md)).

## Contexto
Em 17/11/2026 o Bruno escolheu o nome Solaf, e o PR #202 trocou tudo o que se vê. No mesmo dia
ele voltou atrás: "Psixia é o melhor nome até agora. Deixe TUDO como psixia".

## Decisão
O PR #202 foi desfeito. Ficaram só as peças que protegem quem abriu o app enquanto ele se chamava
Solaf:

- **Migrações 22 e 23**: a `0021_modelos_padrao_solaf.sql` (Psixia → Solaf) fica na lista, e a
  `0022_modelos_padrao_psixia_de_volta.sql` faz o caminho de volta. Tirar a 0021 deixaria os bancos
  que já passaram por ela "mais novos que o app". O título do documento aceita Psixia, Solaf e PsiEasy.
- **Agenda "Solaf"** no Google ou no Outlook: ao sincronizar, volta a se chamar "Psixia"; ao religar,
  a "Solaf" também é reaproveitada.
- **Pasta "Solaf"** no Drive do paciente: volta a se chamar "Psixia" quando ainda não houver uma "Psixia".
- **Arquivos** `.solaf`, `.solaf-supervisao` e `.solaf-resposta` continuam abrindo. Os novos voltam
  a sair como `.psixia`.
