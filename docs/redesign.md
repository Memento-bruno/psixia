# Redesign do Psixia

Pedido do Bruno em 2026-10-23, com 4 imagens de referência. Desenho combinado: https://claude.ai/artifact/QGD3oYpWg1fScydYoLdAcg (dados inventados).

## O que foi combinado (uma pergunta por vez, 2026-10-23)

1. Visual: o do desenho (fundo claro, cards brancos arredondados, seções no topo, números com variação). Cor da clínica e modo escuro continuam.
2. Gráfico de receita: barras com o **faturado** (sessões feitas e faltas cobradas) e, dentro, a parte **paga** em cor forte.
3. Paciente "saiu": ativo sem sessão há **60 dias, ou 3 vezes o ritmo dele**, o que vier antes; inativo e alta também contam.
4. A tela Hoje vira **Agenda** (dia, semana, mês), sincronizando com Google Agenda e Outlook (o evento leva só "Sessão" e as iniciais).
5. Ordem: **1) painel completo** no visual atual; 2) visual novo, menu no topo, barra de pacientes, cards, Configurações; 3) Financeiro; 4) Agenda.

Também pedido: comparações mês × mês, trimestre × trimestre, semestre × semestre e ano × ano acumulado até o mesmo dia, nos cards e nos gráficos.

## Etapa 1: painel

Contas em `apps/web/src/app/analises.ts` (com testes); tela em `telas/Painel.tsx` e `telas/GraficosPainel.tsx`.

- **Filtro**: ano; mês, trimestre ou semestre; paciente; comparar com o período anterior ou com o mesmo período do ano anterior. Se hoje cai dentro do período, os dois lados param no mesmo dia (ex.: 1/1 a 23/10 de 2026 contra 1/1 a 23/10 de 2025). Taxas (presença, inadimplência) variam em pontos percentuais.
- **Números** (18, cada um entra ou sai do painel): recebido, a receber, faturado, sessões, valor médio pago, presença, pacientes ativos, previsão do ano, novos, saídas, em risco de abandono, faltas, sessões por paciente, inadimplência, tempo médio em terapia, aniversários do mês, pacientes, atendidos.
- **Previsão** (receita, ticket médio, presença), até dezembro do ano de hoje:
  - médio: média dos últimos 6 meses completos; com 2 anos completos de histórico, corrigida pelo peso de cada mês do ano (dezembro e janeiro costumam ser mais fracos);
  - melhor e pior: o médio vezes os erros que esse mesmo método teria cometido nos meses passados (os 20% melhores e os 20% piores, dos últimos 24). A faixa é a oscilação real do consultório;
  - o mês corrente da receita soma o já faturado com a previsão dos dias que faltam;
  - precisa de 3 meses de histórico.
- **Risco de abandono**: para ativos com pelo menos 3 vindas. Ritmo = mediana dos intervalos entre as últimas vindas (7 a 60 dias). Sinais: dias sem vir acima de 1,5× / 2× o ritmo; frequência dos últimos 60 dias pela metade dos 60 anteriores; 2 faltas seguidas ou 3 nas últimas 6; 3 sessões em aberto ou dívida com mais de 45 dias. Cada sinal soma pontos: alto (5+), médio (3–4), baixo. Quem passou do limite aparece como "parou de vir", com a sugestão de marcar inativo ou alta.
- **Outros**: Atenção (aniversários em 15 dias e quem deve), entradas e saídas por mês, dias e horários (com faltas), faixa etária, maiores pacientes, nuvem de palavras nova (maiores no centro, tons da cor da clínica, ou ranking).
- **Adicionar e remover**: botão Adicionar com a descrição de cada item; em Arrumar, o X tira do painel. A arrumação guardada recebe os widgets novos no lugar deles no padrão.
- **Volume**: `apps/web/scripts/gerar-banco-volume.ts` gera um consultório inventado (750 pacientes, ~4.400 sessões em 3 anos). No Chromium de teste, o painel abre em 0,3 s e cada troca de filtro leva 0,1 s, no computador e no celular simulado.

## Etapa 2: visual e navegação (PR #48)

Menu em pílulas no alto (computador) e barra embaixo com o Início no meio (celular); gaveta de pacientes à esquerda, aberta em qualquer tela (Ctrl+K); Início (painel) é a tela inicial; pacientes em cartões no computador; "Mais" virou Configurações (`/mais` redireciona).

## Etapa 3: Financeiro (PR #49)

Números do ano numa linha comparados com o ano anterior até o mesmo dia; receita mês a mês contra o ano anterior; há quanto tempo o a receber está em aberto; quem deve (desde quando); quem mais faturou; tabela mês a mês. Cada caixa exporta a sua planilha. Peças comuns com o painel em `telas/Blocos.tsx`.

## Etapa 4: Agenda (PR #50 e seguinte)

"Hoje" virou Agenda (`/hoje` redireciona): dia (presença num toque e o que ficou sem marcar), semana (grade de horários; tocar num horário vazio abre a sessão nova com dia e hora) e mês. Cópia para o Google Agenda e o Outlook: ver ADR 0016.

## Ajustes depois do primeiro teste (23/10, noite)

- **Pior cenário com racional** (antes podia dar zero: meses parados no histórico puxavam a oscilação para 0). Agora é a carteira de hoje: só os pacientes em atendimento (ativos, com vinda nos últimos 60 dias e sem ter parado), no ritmo e no valor dos últimos 3 meses completos e do mês de hoje, nenhum paciente novo, e a cada mês sai a parte que saiu num mês ruim do último ano (pior que 8 em cada 10 meses). Nunca passa do médio nem da agenda cheia. `carteiraAtual` em `app/capacidade.ts`.
- **Comparar em botões** (como na proposta): Não, Mês, Trimestre, Semestre, Ano (até hoje). O botão escolhe o tamanho do período e liga a comparação; com mês, trimestre ou semestre aparece "período anterior" ou "mesmo período do ano anterior".
- **Gráficos com o ano inteiro**: com um mês, trimestre ou semestre escolhido, os gráficos mensais e o de entradas e saídas continuam com os 12 meses, com o período em destaque e os outros apagados. Tocar num mês do gráfico passa o filtro para ele.
- **Ranking de palavras** com a mesma altura da nuvem (rola por dentro), para não esticar o cartão nem os vizinhos.
- **Atalhos no alto** de todas as telas: Novo paciente e Nova sessão (escolhe o paciente; no celular, numa barra fina no alto).
- **Adicionar e Arrumar** viraram ícones na linha dos filtros; o painel não filtra mais por paciente.
- **Compromissos do Google e do Outlook na Agenda**: os das outras agendas da conta aparecem listrados no dia, na semana e no mês (só leitura, não ficam guardados). Ver ADR 0016.
- **Rótulo de dados** nos gráficos (R$ 1,7 mil, 85%), **CPF único** no cadastro e **logo da clínica à direita** do logo fixo do Psixia (PR #55).

## Ficha do paciente nova (23/10, noite)

No alto, o paciente (iniciais, nome, código, situação, idade, desde quando vem, alertas) com Nova sessão, WhatsApp, Cobrar e Editar; uma faixa de números (sessões e presença, última, próxima, a receber, valor) em que cada um leva à aba certa. Ao lado das abas, sempre à vista: o registro da última sessão e o plano terapêutico; contato e documentos embaixo. Abas com ícone (Sessões, Financeiro, Anamnese, Histórico, Dados). Sessões mês a mês, as marcadas para frente no alto, com presença, pagamento e o começo do registro. No celular, a ordem é: paciente, números, lembretes, abas, contato. IA no registro e na ficha: ver ADR 0017 (a 0021 foi substituída em 01/11).

## Ficha = mesa de trabalho (24/10)

O Bruno pediu para repensar a ficha pela história de uma consulta: abrir o paciente, relembrar o caso, ver como vem evoluindo, registrar a sessão e anotar de forma prática. O desenho aprovado (canvas "Psixia: ficha do paciente") virou:

- **Topo**: iniciais, nome, código, situação e idade; etiquetas (devendo ou em dia, aniversário, alertas) e WhatsApp, Cobrar e Editar, todos com a mesma altura. Uma faixa com os dados principais, sem repetir o que aparece mais abaixo: celular, e-mail, dia e hora de costume, emergência, profissão e desde quando vem; e "Ver cadastro completo".
- **Seções com ícone**: Atendimento (abre primeiro), Sessões, Financeiro, Anamnese, Histórico, Outros (se houver formulários próprios), Documentos e Cadastro.
- **Atendimento**, numa grade de 3 colunas: último registro, plano terapêutico e risco de abandono (a mesma regra do Início) lado a lado e da mesma altura; a **nova sessão** em duas colunas, com data, hora, valor, presença, pagamento, o texto da evolução, a IA (organizar, corrigir) e, antes do texto, o botão "Resumir as últimas sessões com IA", que só gera quando a psicóloga toca (últimas 4, 8 ou 12); **como vem evoluindo** ao lado (presença, frequência, sessões no total, maior sequência sem faltar, faltas nos últimos 3 meses, pagamentos em dia, as últimas 12 sessões em cores e os temas que se repetem nos registros); e a **linha do tempo** na largura toda, na horizontal, da mais recente para a mais antiga.
- **Destacar**: abre as anotações numa janelinha que fica por cima da chamada de vídeo (Document Picture-in-Picture, Chrome do computador). O que se escreve lá é o mesmo texto da ficha. O Chrome não deixa essa janela ficar transparente. O Bruno não quis o caminho de compartilhar a tela da chamada como fundo (24/10 02:41), então a janelinha ficou pequena (340×230) e discreta, com só o nome, a presença, "Registrar" e as anotações, para tapar o mínimo do vídeo (escolha do Bruno, 24/10 02:47); a transparência de verdade fica para o app de computador.
- Sem "próxima sessão": a agenda não tem todas as sessões futuras. No lugar, "costuma vir" (o dia e a hora da maioria das últimas 8 sessões).
- A nova sessão usa o mesmo rascunho e as mesmas regras da tela da sessão (`useCamposSessao`); depois de registrar, o formulário volta ao começo com o horário e o valor da sessão registrada. A tela da sessão continua para editar uma sessão e para as vindas da Agenda.
- No celular, a mesma ordem empilhada; as seções rolam de lado.

## Abas da ficha (25/10)

Desenho no mesmo canvas da ficha (https://claude.ai/artifact/16Q2DcnPpZLDpPaeLXmvLw). Aprovadas por partes:

- **Anamnese e Histórico** (aprovadas 20:40): abrem lendo, como prontuário, só com o que foi
  respondido. Cada parte tem "Editar" e "Salvar esta parte"; "Editar tudo" abre todas com uma
  barra de salvar fixa. Formulário vazio ou com rascunho a recuperar já abre todo para preencher.
  À esquerda (no computador), as partes com barra de progresso, "Relatório em PDF" e
  "Personalizar formulário" (vai ao editor daquele formulário). No Histórico, os alertas
  preenchidos aparecem num cartão no topo.
- **Ícones no lugar de emojis**: os alertas do app antigo (💊, ♿, ❤️‍🩹) continuam gravados como
  estão no banco, mas a tela mostra ícones (remédio, acessibilidade, coração); alertas criados
  pela psicóloga usam um sino. Itens de Configurações ganharam ícones.
- Em desenho: Sessões (lista à esquerda, sessão aberta à direita), Financeiro (rótulos e eixos
  pontilhados), Documentos e Cadastro (blocos na ordem em que se conhece a pessoa).

### Abas Sessões, Financeiro, Documentos e Cadastro (25/10)

- **Sessões:** lista à esquerda (busca, filtros Todas/Sem registro/Faltas, meses no alto) e a sessão
  aberta à direita, editável no lugar, com ‹ › e ↑ ↓. No celular a sessão abre no lugar da lista.
- **Financeiro:** quatro números (recebido no ano, a receber com cobrança no WhatsApp, valor da
  sessão com "Mudar", presença no ano), gráfico de 12 meses com rótulos e eixos pontilhados,
  filtros, planilha, barra de seleção e tabela editável com recibo por linha.
- **Documentos:** cartões para emitir (recibo, declaração, relatório, modelos próprios, novo
  modelo) e a lista dos emitidos com "Baixar de novo", que refaz o PDF com o texto guardado.
- **Cadastro:** seis blocos numerados na ordem em que se conhece a pessoa, cada um com Editar
  próprio, e a barra de ações (alta, inativo, planilha, lixeira).

## Banco de dados (31/10)

Configurações › **Banco de dados** junta tudo o que mexe no banco: backup e restauração, importar
do PsiEasy antigo, planilhas, o **banco de exemplo** e **apagar o banco atual**.

- **Banco de exemplo:** 100 pacientes inventados (`packages/legacy-fixtures/src/exemplo.ts`), no
  formato do `minhaclinica.db`, com sessões até o dia de hoje, anamneses e históricos. Do banco real
  vieram só proporções (quantos têm e-mail, sessões por paciente, preenchimento de cada campo da
  anamnese); nenhum nome, texto ou valor. E-mails em example.com e celulares com DDD que não existe no Brasil (20, 23, 25…), um número para cada paciente; nomes, CPFs e e-mails conferidos contra os 749 pacientes do banco real (nenhum paciente real com dois nomes iguais aos de um do exemplo). O app
  monta o banco no worker e o importa pelo mesmo migrador (com conferência). Para ter o arquivo:
  `npx tsx scripts/gerar-banco-exemplo.ts [AAAA-MM-DD] [saída]` em `apps/web`.
- **Apagar o banco atual:** apaga de vez pacientes, sessões, prontuário, documentos emitidos, a
  lixeira, o registro das importações e o histórico de alterações da sincronização; ficam as
  configurações. Oferece o backup antes, pede a caixa marcada e a palavra APAGAR. Como ao
  restaurar um backup, o consultório recomeça numa chave nova e a cópia da nuvem é trocada pela
  vazia; os outros aparelhos ficam vazios na próxima sincronização.
