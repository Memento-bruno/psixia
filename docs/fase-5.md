# Fase 5: identidade e painéis

Objetivo (plano de construção): dar a cara da clínica ao app e aos documentos e trazer os painéis
dinâmicos. Pronto quando o painel e as exportações cobrem tudo o que o app antigo fazia (§6.2 e §7.4
do mapa do legado), com os números batendo.

## Situação

| Parte | Situação |
|---|---|
| Cor e logo da clínica no app e nos documentos | Feito (ADR 0014) |
| Painel com widgets que se arrastam e filtros valendo para todos | Feito |
| Editor de modelos de documento | Feito (ADR 0015) |
| Exportações com aviso de texto clínico, números batendo com o antigo | Feito |

## Identidade da clínica (Mais › Identidade da clínica)

- Logo (o mesmo de Dados profissionais) e cor da clínica: dez sugestões, qualquer outra cor, ou
  "Usar a cor do logo".
- A cor vale no app inteiro, no claro e no escuro, e sincroniza com os outros aparelhos.
- Cor clara demais para ler é ajustada sozinha (e a tela avisa); ver ADR 0014.
- "Ver um recibo de exemplo" gera um recibo com paciente inventado, sem registrar nada.
- Recibo, declaração e relatório saem com a borda e o título na cor da clínica.

## Painel

- Filtro único no alto: ano (ou todos), mês (ou o ano todo) e paciente (ou todos). Vale para todos
  os widgets: cards, gráficos, "Quem está devendo" e palavras mais frequentes.
- O card e o gráfico de uma medida usam a mesma lista de sessões e a mesma conta
  (`apps/web/src/app/painel.ts`, teste que soma o gráfico e compara com o card).
- Com ano, os gráficos mostram os 12 meses (o mês escolhido em destaque); sem ano, um ponto por ano.
- "Arrumar": arrastar pela alça (mouse ou dedo), setas para quem não arrasta, esconder e mostrar,
  voltar ao padrão. A arrumação fica na tabela `paineis` e sincroniza.
- O painel mede a própria largura (container query): ao lado da lista de pacientes, no computador,
  os cards não ficam espremidos.

## Modelos de documento (Mais › Modelos de documento)

- Recibo e declaração com o texto da psicóloga; sem mudança, sai o texto de sempre.
- "Novo modelo" cria outros documentos (atestado, encaminhamento…), emitidos na ficha do paciente,
  aba Sessões, em "Outros documentos".
- Campos entre chaves entram sozinhos (botões "Campos"); prévia com paciente inventado e "Ver PDF de
  exemplo". Linha em branco no texto vira parágrafo no PDF. Ver ADR 0015.

## Planilhas

- Cada card do painel com lista por trás tem um botão de planilha (Pacientes, Pacientes ativos,
  Sessões, Recebido, A receber), com o mesmo filtro do painel: a planilha tem exatamente as linhas que
  o card contou (teste em `planilhas.test.ts`).
- Planilha que leva texto clínico (sessões com evolução e observações, prontuário) mostra um aviso
  antes de baixar. Nas sessões dá para baixar sem o texto clínico.
- Em Mais › Planilhas também dá para escolher o mês.

## Os números contra o app antigo (§6.2 e §7.4)

`apps/web/src/app/painel.legado.test.ts` monta um banco no formato do app antigo, faz as contas como o
`dashboard_principal.py` fazia e compara com o painel novo depois da migração. Batem: total de
pacientes, sessões no mês e no ano, total de sessões, presença, recebido no mês, no ano e no total,
sessões não pagas. As diferenças são correções, de propósito:

- O antigo lia "1.500,00" e "R$ 150,00" como zero; o novo lê o valor certo.
- "Ganhos totais" do antigo somava também as sessões não pagas (e o arquivo do card só tinha as
  pagas). No novo, "Recebido" e "A receber" são separados e o card bate com a planilha.
- "Pacientes ativos" do antigo só contava quem tinha exatamente "Ativo"; o novo entende "ativo",
  "ATIVO" etc., como o migrador.
- Sessão sem paciente no banco antigo vira o paciente "Paciente sem cadastro" na migração, então
  entra nas contas.

Cada card do antigo tem equivalente: "Sessões no mês" e "Ganhos do mês/ano" são os cards Sessões e
Recebido com o filtro de mês ou ano; "Valor médio" é "Valor médio pago".
