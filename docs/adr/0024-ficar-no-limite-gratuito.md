# 0024. Falar menos com as nuvens para ficar no limite gratuito

- Situação: aceita
- Data: 2026-11-01

## Contexto

O Bruno pediu (01/11) para limitar o que o app troca com o Cloudflare, o Google e a Microsoft,
para continuar no gratuito com 2.000 a 3.000 psicólogos, sem estragar o uso. O app falava com as
contas em horários fixos, mesmo sem nada mudar:

| O quê | Antes | Limite gratuito |
| --- | --- | --- |
| Sincronização dos dados (Drive/OneDrive) | a cada 1 min, até com o app escondido (~4 chamadas por rodada) | Drive: ~12.000 chamadas por minuto no projeto inteiro |
| Cópia das sessões para a agenda "Psixia" | a cada 10 min (+ quando as sessões mudam) | Google Agenda: 1.000.000 por dia no projeto |
| Compromissos das outras agendas | a cada 1 min com a Agenda aberta (1 chamada por agenda da conta) e a cada clique de volta na janela | idem |
| Renovar o acesso do Google (Worker) | 1 por hora para a conta e outro para a agenda | Workers: 100.000 pedidos por dia |
| Recado do login no iPhone (Durable Object) | a cada 2 s por até 10 min | 100.000 pedidos por dia |

Com 3.000 psicólogos, a agenda passava de 3 milhões de chamadas por dia, e no horário de pico a
sincronização encostava no limite por minuto do Drive.

## Decisão

- **Sincronização**: ao abrir, 15 s depois de gravar algo (várias gravações seguidas vão juntas; no
  máximo 1 minuto de espera), ao voltar para o app (se a última foi há mais de 30 s), ao sair do
  app com algo por enviar, quando a internet volta e, só com o app na tela, a cada 5 minutos. O
  banco avisa a tela quando um pedido gravou algo que vai para a nuvem (`gravou` no retorno).
- **Cópia para a agenda**: só quando as sessões que vão para a agenda mudam ou ao abrir a Agenda
  (no máximo uma conferência a cada 10 min). O aparelho guarda um resumo (hash, sem nome) do que
  já foi para cada conta (`localStorage psixia.agenda.ultima.<conta>`); igual, nem fala com a conta.
  O botão "Sincronizar agora" e as mudanças na configuração continuam falando na hora.
- **Compromissos das outras agendas**: ao abrir a tela e ao voltar para o app, se a última leitura
  tem mais de 1 minuto; parada na tela, de novo a cada 15 min. No Google, a resposta vem só com os
  campos usados (`fields`), bem menor.
- **Acesso**: a agenda usa o acesso da conta que já está na aba antes de renovar outro (um pedido
  ao Worker por hora, não dois).
- **Recado do login**: a cada 2 s no primeiro meio minuto, depois a cada 5 s. A pergunta "a ponte
  guarda recados?" é respondida sem acordar um Durable Object.
- **Limite de pedidos no Worker** (item 10 da revisão de segurança): o workers.dev não tem as
  regras de limite do painel (valem só com domínio próprio), então o limite fica no Worker, pelo
  Workers Rate Limiting, grátis: `/api/google/token` 20 por minuto por endereço, o resto de `/api/`
  60 por minuto. Passou disso, 429 com "espere um minuto"; o app trata como "tente depois" e não
  esquece a renovação.

## Consequências

- Estimativa por psicólogo por dia (PC aberto 8 h, celular aberto ~10 vezes): agenda de ~1.000
  para ~200 chamadas (3.000 psicólogos ≈ 600 mil, abaixo de 1 milhão); Drive no pico de ~12.000
  para ~2.400 por minuto; Worker ≈ 30 mil pedidos por dia.
- Uma mudança feita no celular aparece no PC ao voltar para ele, ou em até 5 min com o PC na tela
  (era 1 min). Um compromisso novo no Google aparece ao abrir a Agenda ou voltar para o app.
- Um evento apagado à mão na agenda "Psixia" volta na próxima conferência (ao abrir a Agenda),
  não mais em até 10 min.
- O limite do Worker ainda conta como pedido ao Worker; contra um ataque grande, só um domínio
  próprio com regra no painel. Próximo passo possível: guardar a lista de agendas da conta por
  30 min (uma chamada a menos por leitura).
