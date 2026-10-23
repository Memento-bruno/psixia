# 0015. Modelos de documento com campos entre chaves

- Situação: aceita
- Data: 2026-10-23
- Código: `apps/web/src/documentos/textos.ts`, `apps/web/src/banco/modelosDocumento.ts`,
  `apps/web/src/telas/ModelosDocumento.tsx`

## Contexto

O app antigo tinha o texto do recibo e da declaração fixo no código. A Fase 5 pede que a psicóloga
possa mudar esses textos e criar documentos novos (atestado, encaminhamento), com os dados do
paciente e das sessões entrando sozinhos.

## Decisão

- O texto é escrito normalmente, com **campos entre chaves**: `{paciente}`, `{valor_extenso}`. A
  tela tem um botão por campo, que insere no cursor, e uma prévia ao lado com um paciente inventado.
- Não há linguagem de modelo (sem "se", sem laços). Os campos que dependem do número de sessões já
  trazem a gramática pronta (`{as_sessoes}` vira "à sessão" ou "às 3 sessões").
- O texto padrão do Psixia é escrito com os mesmos campos e sai **letra por letra igual** ao que o
  app sempre gerou (teste em `textos.test.ts`). Sem personalização, vale o padrão.
- Campo com erro de digitação impede salvar e a tela diz qual é. No PDF, campo desconhecido fica como
  está, para não sumir texto.
- O modelo fica em `modelos_documento` (sincroniza). Cada mudança de texto sobe a versão; o documento
  emitido guarda a versão e a "foto" do texto já preenchido, então reimprimir sai como foi emitido.
- Recibo e declaração têm um modelo ativo cada; documentos novos são emitidos na ficha, aba Sessões,
  em "Outros documentos". Modelo novo não tem campos de sessão.

## Por quê

Chaves são fáceis de entender para quem não programa e não quebram o texto. Sem lógica no modelo,
não há como a psicóloga montar um modelo que dá erro na hora de emitir.

## Consequências

- Um campo novo exige mudança no app (lista `CAMPOS`), o que é bom: cada campo é testado.
- Modelos de documento antigos nunca mudam documentos já emitidos.
