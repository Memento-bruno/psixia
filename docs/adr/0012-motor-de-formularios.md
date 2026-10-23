# 0012. Motor de formulários: estrutura no banco, versões em foto e alertas por campo

- Situação: aceita
- Data: 2026-10-23
- Código: `apps/web/src/banco/formularios.ts`, `apps/web/src/banco/modelos.ts`,
  `apps/web/src/telas/Prontuario.tsx`, `packages/db/src/schema.ts` (`versoes_formulario`)

## Contexto

A Fase 4 deixa a psicóloga montar a anamnese, o histórico e formulários novos do jeito dela (plano
§6). As tabelas `modelos_formulario`, `secoes_formulario`, `campos_formulario`,
`respostas_formulario` e `valores_resposta` existem desde a Fase 1; faltava decidir como guardar
cada tipo de resposta, como uma resposta antiga continua saindo "como foi preenchida" depois de o
formulário mudar, e como os alertas da lista deixam de ser só os três do app antigo.

## Decisão

- **Cada tipo de campo na sua coluna:** texto (texto curto, longo, escolha única, detalhe do
  sim/não), `valor_bool` (sim/não), `valor_numero` (número e escala), `valor_data` (data) e
  `valor_json` (múltipla escolha e lista de medicamentos). As opções do tipo (escolhas, limites da
  escala) ficam em `campos_formulario.opcoes`.
- **Trocar o tipo** de uma pergunta que já tem resposta só vale dentro do mesmo grupo de coluna
  (texto curto ↔ longo ↔ escolha única; sim/não ↔ sim/não com detalhe; número ↔ escala). Para outro
  tipo, arquiva-se a pergunta e cria-se outra: nenhuma resposta fica numa coluna que ninguém lê.
- **Nada com resposta é apagado.** Arquivar (campo ou seção) tira do formulário; as respostas
  aparecem à parte em "Campos arquivados com resposta" e voltam ao restaurar. Excluir de vez só a
  pergunta nova e sem resposta. Perguntas do app antigo (`chave_legado`) nunca são excluídas, porque
  o migrador precisa achá-las para uma importação refeita.
- **Versões em foto:** a primeira mudança de estrutura depois de alguém responder grava a estrutura
  daquela versão em `versoes_formulario` (seções e campos em JSON) e passa o modelo para a versão
  seguinte. Mudanças seguidas sem resposta nova ficam na mesma versão. Salvar a resposta de novo é
  preencher com o formulário de agora: ela passa para a versão atual. O relatório usa a foto da
  versão da resposta.
- **Ordem** em índice fracionário (`fractional-indexing`): mover um item só muda esse item. Se dois
  aparelhos offline deram a mesma chave a dois itens, mover entre eles renumera só aquela lista.
- **Alertas por campo:** qualquer campo com `alerta` vira etiqueta na lista e na ficha quando está
  marcado "sim" (sim/não) ou preenchido (os outros tipos). Os três do app antigo guardam o ícone
  (💊 ♿ ❤️‍🩹) e aparecem como antes ("Med.", "PcD", "Crôn."). Conta só a resposta mais recente de
  cada paciente em cada formulário.
- **Campos sensíveis** aparecem borrados até um toque, também entre os arquivados.

## Por quê

- Uma coluna por tipo mantém consultas simples (alerta, painel) e evita converter texto em número
  na hora de contar.
- A foto por versão é pequena (alguns KB por versão, não por paciente) e não depende de nenhum
  campo antigo continuar igual. A alternativa, guardar a estrutura junto de cada resposta, custaria
  ~1 MB a mais com 750 pacientes.
- `versoes_formulario` sincroniza pela chave natural `(modelo_id, versao)`: dois aparelhos que
  congelaram a mesma versão offline viram uma linha só (teste `modelos.sync.test.ts`).

## Consequências

- Dois aparelhos que mudam o formulário offline abrem, cada um, a mesma "versão 2"; as mudanças se
  juntam campo a campo. A foto da versão 1 é a mesma nos dois, porque ambos partiram dela.
- A resposta é uma por paciente e formulário (como no app antigo). Guardar várias respostas datadas
  (reavaliações) fica para depois, se a psicóloga pedir.
