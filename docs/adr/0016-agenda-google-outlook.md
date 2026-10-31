# 0016. Agenda copiada para o Google Agenda e o Outlook, numa agenda só do Psixia

- Situação: aceita
- Data: 2026-10-23
- Código: `apps/web/src/nuvem/calendario.ts`, `apps/web/src/app/agendaExterna.ts`,
  `apps/web/src/banco/agendaExterna.ts`, `apps/web/src/telas/AgendaExterna.tsx`,
  `apps/web/src/nuvem/conta.ts`

## Contexto

O Bruno pediu a Agenda integrada ao Google e ao Outlook (redesign, 2026-10-23). As sessões são os
compromissos (a tabela `agenda_eventos` do app antigo nunca foi usada). A agenda de fora não é
cifrada e é lida por outros apps (celular, relógio, assistentes), então não pode levar dado clínico.
Não temos servidor: tudo roda no navegador, com o login de cada provedor.

## Decisão

- O app cria na conta da psicóloga uma agenda própria, **"Psixia"**, e só mexe nela. Google: escopo
  `calendar.app.created` (só agendas que o app criou, nada das outras). Microsoft:
  `Calendars.ReadWrite` (o Graph não tem escopo mais estreito).
- O acesso da agenda é **separado** do acesso da nuvem dos dados (`Finalidade` em `conta.ts`): dá
  para ter os dados no Drive e a agenda no Outlook, ou só um. Fica só na aba (sessionStorage).
- Um evento por **sessão com horário**, do último mês até seis meses à frente. Título "Sessão ·
  iniciais" (padrão) ou só "Sessão"; nada de nome, evolução ou valor. O evento sai como privado.
- **Comparar e corrigir**, não guardar ids: cada evento leva o id da sessão numa propriedade escondida
  (Google: `extendedProperties.private`; Outlook: `singleValueExtendedProperties`). A cada rodada o
  app lista a janela, compara (`planejar`) e cria, muda ou apaga. Dois aparelhos ao mesmo tempo não
  duplicam: cópias repetidas somem na rodada seguinte. Eventos criados à mão na agenda "Psixia" ficam.
- A escolha (provedor, id da agenda "Psixia", título) fica em `configuracoes` e **sincroniza**:
  o celular não cria outra agenda.
- Roda sozinho 4 s depois de as sessões mudarem e a cada 10 min, se houver acesso na aba.

## Por quê

- Agenda própria: desligar ou apagar não toca nos compromissos pessoais; o escopo do Google é o
  mínimo possível.
- Comparar a janela inteira é idempotente e se conserta sozinho (sessão apagada, mudada de dia, ou
  rodada interrompida).
- Testado contra uma imitação da API do Google Calendar (`tests/agenda-externa.spec.ts`) e com
  testes de unidade do plano (`calendario.test.ts`, `eventos.test.ts`).

## Consequências

- Precisa da **Google Calendar API ativada** no projeto do Google Cloud. Na publicação (V1), o
  escopo de agenda entra na verificação do Google.
- O acesso do Google dura 1 hora (fluxo sem servidor): depois disso a Agenda mostra "Entre de novo
  para atualizar". O da Microsoft se renova por 24 horas.
- Atualização de 23/10 (pedido do Bruno): os compromissos das outras agendas da conta também
  aparecem na Agenda do Psixia (dia, semana e mês), listrados, para saber quando não dá para marcar
  sessão. Só leitura e só na memória da aba (nada vai para o banco, cache de 5 min). Pula a agenda
  "Psixia", os eventos recusados e os marcados como livres. Escopo do Google ganhou
  `calendar.readonly` (quem já tinha entrado precisa entrar de novo uma vez); a Microsoft já lia
  com `Calendars.ReadWrite`. Dá para desligar em Configurações › Google Agenda e Outlook.
- O Outlook ainda não foi testado contra a API de verdade nem contra uma imitação.
- Atualização de 31/10 (pedido do Bruno): **cancelar**. A sessão agendada (presença a marcar) tem
  "Cancelar sessão" na tela da sessão e um botão na visão Dia da Agenda: pergunta antes, manda a
  sessão para a lixeira (o horário fica livre) e a cópia automática apaga o evento da agenda
  "Psixia" (no Google, o paciente convidado recebe o cancelamento). Os compromissos das outras
  agendas abrem um detalhe com "Cancelar compromisso" (só esta vez, no repetido; os convidados
  recebem o aviso). Outlook: já dava com `Calendars.ReadWrite` (organizador com convidados usa
  `/cancel`). Google: o escopo ganhou `calendar.events`, **opcional** — quem ligou antes ou
  desmarcou a caixa continua com a agenda funcionando, e só ao cancelar um evento do Google o app
  pede para entrar de novo ("Dar a permissão no Google"). Agendas só de leitura (feriados,
  aniversários, compartilhadas) não mostram o botão.
