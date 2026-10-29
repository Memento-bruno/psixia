# 0020. Sessão online: link do Meet pelo Google Agenda, avisos controlados pela psicóloga

- Situação: aceita
- Data: 2026-10-29
- Código: `apps/web/src/nuvem/calendario.ts`, `apps/web/src/app/agendaExterna.ts`,
  `apps/web/src/telas/SessaoOnline.tsx`, `apps/web/src/app/avisoSessao.ts`,
  `apps/web/src/app/mensagens.ts`, `packages/db/drizzle/0005_sessao_online.sql`

## Contexto

O Bruno pediu (2026-10-29) que a psicóloga agende uma sessão e o paciente receba aviso por
WhatsApp e e-mail com o link do Google Meet. Logo depois: "precisa ser controlado pelo psicólogo,
talvez ele não queira que isso aconteça". Nenhum serviço pago (a API do WhatsApp Business é paga).

## Decisão

- A sessão ganha `online`, `link_reuniao` e `convite_email` (migração 6, sincroniza).
- O link do Meet vem do próprio evento que o app já mantém na agenda "Psixia" do Google
  (`conferenceData.createRequest`, `conferenceDataVersion=1`). O link volta para a sessão na
  rodada da agenda. Um link colado à mão (Zoom, sala fixa) é respeitado e o Google não cria outro.
- E-mail: só se a psicóloga marcar "Enviar convite por e-mail" (desmarcado por padrão). O paciente
  entra como convidado do evento e o Google envia o convite da conta dela (`sendUpdates=all`), e
  avisa também mudança de horário e cancelamento. Sem convite marcado, nada é enviado.
- WhatsApp: nunca automático. O botão "Avisar pelo WhatsApp" abre `wa.me` com a mensagem pronta;
  ela revisa e envia. Há também "Copiar mensagem" e, sem convite do Google, "Escrever e-mail"
  (`mailto:`).
- Só pelo Google: com Google e Outlook ligados, o paciente não recebe convite em dobro. O Outlook
  segue só com a cópia "Sessão online".

## Consequências

- Precisa do Google Agenda ligado com "Copiar as sessões"; sem ele, a tela explica e aceita link
  colado à mão.
- O e-mail do paciente vai para o Google quando há convite (é a própria conta da psicóloga). O
  título do evento continua sem o nome do paciente.
- A permissão `calendar.app.created` cobre convidados e Meet nos eventos da agenda "Psixia"; falta
  confirmar no Google real (o teste usa uma imitação da API).
