# 0019. Campanhas para reter e recuperar pacientes, enviadas pela própria psicóloga

- Situação: aceita
- Data: 2026-10-29
- Código: `apps/web/src/app/campanhas.ts`, `apps/web/src/app/mensagens.ts`,
  `apps/web/src/banco/campanhas.ts`, `apps/web/src/telas/Campanhas.tsx`

## Contexto

O Bruno pediu uma seção onde a psicóloga faça campanhas para evitar que pacientes saiam (churn) e
para recuperar quem já saiu. O app já calcula o risco de abandono (Painel e ficha) e passa para
inativo quem fica 90 dias sem vir.

## Decisão

- Nova seção **Campanhas** (menu do alto; no celular, botão no alto de Pacientes). Quatro
  campanhas prontas, cada uma com um público calculado na hora: *Se afastando* (risco médio ou alto
  e sem sessão marcada), *Sem próxima sessão* (veio nos últimos 60 dias e nada marcado),
  *Inativos* (pararam de vir nos últimos 2 anos) e *Aniversariantes* (próximos 7 dias). A
  psicóloga edita os textos e cria outras, inclusive para *Todos os ativos* (avisos de férias).
- **Nada é enviado pelo app.** O botão WhatsApp abre `wa.me` com o texto pronto e o botão E-mail
  abre o `mailto:` do aparelho, um paciente por vez. Sem API paga do WhatsApp, sem servidor de
  e-mail, sem envio em massa (um e-mail com vários pacientes expõe um ao outro).
- **Ética (Código de Ética do psicólogo, art. 20):** os textos sugeridos não falam de preço,
  desconto ou resultado; se a psicóloga escrever algo assim, aparece um aviso (não bloqueia).
  Pacientes de **alta** nunca entram: a alta é uma decisão clínica. Os textos não levam nada
  clínico, porque o celular ou o e-mail do paciente pode ser visto por outra pessoa.
- **LGPD:** quem pede para não receber vai para "Pediram para não receber" e sai de todas as
  campanhas até a psicóloga incluir de novo. O texto para inativos já diz como pedir isso.
- **Sem insistir:** depois de um contato, o paciente sai da lista daquela campanha por um tempo
  (14 a 300 dias, conforme o público) e fica em "Já contatados".
- **Resultado:** cada campanha mostra quantos foram contatados e quantos voltaram ou marcaram
  sessão depois do primeiro contato.
- Guardado em `configuracoes` (`campanhas.lista`, `campanhas.contatos`, `campanhas.naoContatar`),
  que já vai para os outros aparelhos pela sincronização. Sem migração.

## Consequências

- O registro de contato é feito ao tocar no botão; se ela desistir de enviar, o contato conta
  mesmo assim (dá para ver em "Já contatados").
- Dois aparelhos registrando contatos ao mesmo tempo: vale a última gravação da lista (mesma
  regra das outras configurações); no pior caso some um registro de contato.
- Pacientes sem celular nem e-mail aparecem com o atalho para completar o cadastro.
