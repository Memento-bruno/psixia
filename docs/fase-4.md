# Fase 4: prontuário personalizável

A Fase 4 transforma a anamnese e o histórico em formulários que a psicóloga monta do jeito dela.
Ela termina quando o app tem tudo o que a anamnese e o histórico antigos tinham **e** a psicóloga fez
a primeira personalização sozinha.

## Situação

| Item do plano | Situação |
|---|---|
| Motor de formulários: modelos, seções e campos de texto, sim ou não, escolha, data, número e escala | ✓ Feito (também sim/não com detalhe, lista de medicamentos e bloco de instrução) |
| Modelos padrão iguais aos do app antigo, com as respostas importadas | ✓ Desde a Fase 1 (23 campos na anamnese, 6 sim/não e 8 textos no histórico) |
| Arquivar um campo: sai do formulário, as respostas antigas ficam | ✓ Feito (campos e seções; "Campos arquivados com resposta" na ficha) |
| Reordenar seções e campos arrastando, também no celular | ✓ Feito (Mais › Formulários; alça para arrastar com mouse ou dedo, e botões de subir/descer) |
| Cada resposta guarda a versão do modelo | ✓ Feito (foto da versão em `versoes_formulario`, ADR 0012) |
| Alertas da lista ligados aos campos que a psicóloga escolher | ✓ Feito (no editor, "Alerta na lista de pacientes" com o texto curto da etiqueta) |
| Campos sensíveis, escondidos na tela até um toque | ✓ Feito |
| Relatório da anamnese e do histórico em PDF, na ordem definida | ✓ Feito (na ficha, embaixo do formulário; sensíveis só se marcar) |
| Formulários novos (ex.: anamnese infantil, triagem) | ✓ Feito (aba "Outros" na ficha) |
| Primeira personalização feita pela psicóloga | Esperando a psicóloga |

## Regras

- Nada que tem resposta é apagado: arquivar tira do formulário, restaurar traz de volta.
- Excluir de vez só a pergunta nova e sem resposta. Perguntas do app antigo só se arquivam (o
  migrador precisa delas para refazer a importação).
- Pergunta com resposta só troca para um tipo parecido (texto curto ↔ longo ↔ escolha única;
  sim/não ↔ sim/não com detalhe; número ↔ escala).
- A primeira mudança depois de alguém responder abre uma versão nova; a anterior fica guardada como
  foto, e o relatório de uma resposta antiga sai com ela.
- Alerta: aparece quando o sim/não está em "sim" ou o campo está preenchido. Os três do app antigo
  continuam "Med.", "PcD" e "Crôn." na lista.
