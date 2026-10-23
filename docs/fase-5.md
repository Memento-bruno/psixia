# Fase 5: identidade e painéis

Objetivo (plano de construção): dar a cara da clínica ao app e aos documentos e trazer os painéis
dinâmicos. Pronto quando o painel e as exportações cobrem tudo o que o app antigo fazia (§6.2 e §7.4
do mapa do legado), com os números batendo.

## Situação

| Parte | Situação |
|---|---|
| Cor e logo da clínica no app e nos documentos | Feito (ADR 0014) |
| Painel com widgets que se arrastam e filtros valendo para todos | Feito |
| Editor de modelos de documento | A fazer |
| Exportações com aviso de texto clínico, números batendo com o antigo | A fazer |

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
