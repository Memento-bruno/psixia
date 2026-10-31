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

## Atualização de 30/10: mais campanhas e envio em massa

Pedidos do Bruno: mais alternativas de campanha, e-mail em massa e WhatsApp em massa.

- **Campanhas novas**: *Faltou e não remarcou* (falta nos últimos 30 dias, nada marcado), *Não
  voltou depois do início* (1 a 3 vindas, a última entre 10 dias e 6 meses), *Inativos há mais
  tempo* (2 a 5 anos), *Aniversário de terapia* (1 ano ou mais da primeira sessão), *Boas festas*
  e *Aviso de férias* (todos os ativos), e *Perto do tempo médio* (pedido do Bruno: aumentar o
  tempo médio em terapia): ativos entre 75% e 110% do tempo médio de quem já saiu, com um convite
  para rever o caminho e os objetivos; a tela mostra esse tempo médio, o número a subir. Os cartões ficam agrupados por objetivo. As sugeridas novas
  aparecem também para quem já tinha editado a lista; as apagadas ficam em `campanhas.removidas` e
  voltam por um botão. Um contato de outra campanha nos últimos 14 dias aparece no motivo.
- **E-mail em massa** pela conta da psicóloga: Gmail API (`gmail.send`, só enviar) ou Microsoft
  Graph (`Mail.Send`), com uma permissão à parte, pedida no primeiro envio. Um e-mail por paciente,
  com o nome dele, depois de ela conferir a lista e confirmar; até 100 por envio, com pausa entre
  eles. Grátis (limite do Gmail gratuito: cerca de 500 por dia). No Google Cloud, a Gmail API
  precisa estar ativada no projeto.
- **WhatsApp em massa** vira uma fila: o app abre o `wa.me` de um paciente por vez, com o texto
  pronto, e ela envia e passa ao próximo. Envio automático só existe pela API oficial da Meta
  (paga por mensagem, CNPJ verificado, textos aprovados) ou por programas não oficiais, que levam
  ao banimento do número.

## Atualização de 30/10: e-mail com visual

Pedido do Bruno: "adicionar uma imagem com hyperlink e outras possibilidades para enviar um e-mail
marketing mesmo".

- Cada campanha pode ter um **e-mail com visual** (`Campanha.visual`): blocos de título, texto,
  imagem (com link opcional), botão com link, divisor e espaço, na ordem que ela quiser, mais a cor
  (padrão: a cor da clínica) e o logo da clínica no alto. O texto simples continua sendo o do
  WhatsApp e a versão em texto do e-mail.
- O HTML é de tabelas com estilo na própria tag (o que Gmail e Outlook mostram igual). Texto sempre
  escapado; só links `https`, `http`, `mailto` e `tel`. Assinatura (nome e CRP) e a frase para pedir
  para não receber (LGPD) entram sozinhas no fim.
- **Imagens dentro do e-mail** (anexos em linha, `cid:`), reduzidas no próprio aparelho (JPEG até
  1200 px e 450 KB; até 4 por e-mail). Nada fica hospedado: sem servidor e sem custo, e ficam
  guardadas com a campanha na nuvem dela, cifradas como o resto.
- Prévia ao vivo num `iframe` com `sandbox` vazio. Com visual, o botão E-mail de um paciente também
  sai pela conta (o `mailto:` só leva texto).
- Descartado: editor arrastar-e-soltar e serviços de e-mail marketing (Mailchimp, Brevo etc.),
  pagos ou com dados de pacientes fora da conta dela.

## Lembrete da sessão de amanhã (30/10)

Pedido do Bruno: avisar os pacientes de que a sessão deles é amanhã.

- Campanha sugerida "Lembrete da sessão de amanhã", num grupo novo, **Lembretes**. Entra quem tem
  sessão marcada para amanhã, ainda sem presença (as reservadas pelo "Agendar nova sessão" também),
  em qualquer status menos alta, na ordem do horário.
- O texto ganha `{data}`, `{horario}` e `{link}`: o link da chamada só na sessão online; na
  presencial, a linha do `{link}` some.
- Mesmo envio das outras: WhatsApp um por vez (ou a fila), e-mail pela conta dela. Nada automático.
- Pausa de 1 dia: avisado hoje sai da lista; volta amanhã se tiver outra sessão no dia seguinte.
- Resultado = veio à sessão lembrada (presença marcada). O lembrete é aviso de agenda: não aparece
  como "contatado por outra campanha" nas campanhas de relacionamento.
- Quem pediu para não receber mensagens continua de fora também aqui.

## Atualização de 30/10: público escolhido pela psicóloga

Pedido do Bruno: "quero que seja possível criar novas campanhas e o próprio psicólogo escolher o
público".

- Novo público `personalizado` ("Escolhido por você"), padrão de toda campanha nova. Filtros que se
  somam: situação (ativos, inativos ou os dois), tipo de paciente, convênio ou plataforma, dias
  desde a última sessão, idade, sessões feitas, faltas nos últimos 90 dias, aniversário nos próximos
  N dias e "só quem não tem sessão marcada". Ela também inclui pacientes pelo nome, tira um a um, ou
  usa só os escolhidos à mão.
- A contagem e a lista de quem entra mudam enquanto ela mexe. Alta nunca entra, nem escolhida à mão.
- Fica em `Campanha.filtro`, com o grupo da campanha em `Campanha.objetivo`; o filtro é refeito a
  cada abertura, então quem passa a se encaixar entra sozinho.

## Atualização de 31/10: WhatsApp automático pela API da Meta (opcional)

Pedido do Bruno: enviar pelo WhatsApp sem confirmar cada mensagem, com as duas opções lado a lado e
o custo na tela para a psicóloga decidir se paga.

- A **fila grátis** continua (um toque por paciente). O **automático** é opcional: a psicóloga liga a
  própria conta do WhatsApp Business (identificação do número e token permanente), e a Meta cobra no
  cartão dela. O Psixia não cobra nada nem passa pagamento.
- A Meta só entrega fora da janela de 24 h modelos aprovados. Cada campanha guarda o nome do modelo
  (`Campanha.modeloMeta`); o editor mostra o texto pronto para cadastrar, com `{nome}` etc. virando
  `{{1}}`..., e o app preenche as lacunas no envio.
- Antes de enviar aparece a estimativa: mensagens × preço da categoria (marketing ou utilidade, o
  lembrete de sessão), editáveis porque a Meta muda a tabela. Ela marca "Entendo que a Meta vai
  cobrar" e confirma uma vez para o lote.
- O envio vai do aparelho direto para `graph.facebook.com` (sem servidor nosso). A conta fica em
  `campanhas.whatsappApi`, cifrada e sincronizada como o resto.
- Descartado: robôs pelo WhatsApp Web (grátis, mas contra as regras do WhatsApp e com risco de
  bloqueio do número do consultório).
