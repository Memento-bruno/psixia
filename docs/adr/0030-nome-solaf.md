# ADR 0030: o app passa a se chamar Solaf

- Data: 2026-11-17
- Estado: Aceita (pedido do Bruno em 2026-11-17: "Vamos seguir com Solaf, pode mudar o nome em tudo!")
- Substitui: o nome Psixia do [ADR 0013](0013-nome-psixia.md)

## Contexto
O Bruno achou "Psixia" feio e pediu um nome curto, fácil em português e inglês. Depois de muitas
rodadas, escolheu **Solaf**, com o subtítulo "Gestão para psicólogos". Uma busca na web em
16/11/2026 não achou app, marca ou clínica com esse nome exato. Domínio, INPI (classes 9, 42 e 44)
e Instagram ficam para o Bruno conferir.

## Decisão
Tudo o que a pessoa vê passa a dizer Solaf: telas, mensagens, site, manifesto, termos,
privacidade, PDFs, nomes de arquivo, nome do app instalado (manifesto PWA), chave de acesso
(passkey), emissor do código do autenticador, administração e checkout. Os pacotes internos passam
de `@psixia/*` para `@solaf/*` e o pacote raiz para `solaf`.

O que já está guardado com o nome antigo é tratado assim:

- **Formulários "(padrão Psixia)"**: a migração 22 (`0021_modelos_padrao_solaf.sql`) troca o final
  para "(padrão Solaf)". Formulários renomeados pela psicóloga ficam como estão. O título do
  documento aceita os três finais (Solaf, Psixia, PsiEasy).
- **Agenda "Psixia" no Google e no Outlook**: ao sincronizar, o app renomeia para "Solaf". Ao religar,
  reaproveita a "Solaf" ou a antiga "Psixia".
- **Pasta "Psixia" no Drive do paciente**: se não houver "Solaf", a antiga é renomeada, para os PDFs
  ficarem juntos.
- **Arquivos**: backup novo é `.solaf`, supervisão `.solaf-supervisao`, resposta `.solaf-resposta`.
  As telas de abrir aceitam também `.psixia`, `.psieasy`, `.psixia-supervisao` e `.psixia-resposta`.

## Fica com o nome antigo de propósito
Mudar estes quebraria dados, sessões ou links já existentes, e ninguém os vê:

- Chaves do navegador (`psixia.*`), nome do banco (`psixia.db`), cache do service worker
  (`psixia-*`), mensagens internas (`psixia:*`), cookies do servidor (`psixia_*`).
- Cabeçalhos `X-Psixia-Ts` e `X-Psixia-Assinatura` entre o app e o Worker da agenda.
- Marcas `psixia=1` e `psixiaSessao` nos eventos da agenda, que o app usa para achar as suas sessões.
- Mágicas dos arquivos cifrados (`PSIXIA-*`), contextos de cifra e o arquivo `psixia-paciente.json`.
- A migração 0007 e os ADRs antigos, que são histórico.

## Ainda falta (quando houver domínio)
Endereço do app e do Worker da agenda (`psixia-agenda.brunofelixf.workers.dev`), nome do
repositório, nome dos apps no Google Cloud e no Azure (a pasta "Aplicativos/<nome>" do OneDrive
vem do nome do app no Azure), e-mail de suporte. Mudar o endereço muda a origem do navegador, então
precisa de um plano de migração (ver o [ADR 0013](0013-nome-psixia.md)).
