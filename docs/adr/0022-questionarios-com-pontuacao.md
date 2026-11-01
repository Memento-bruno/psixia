# 0022. Questionários com pontuação (escalas e inventários)

- Situação: aceita
- Data: 2026-11-01
- Código: `packages/core/src/questionarios.ts`, `apps/web/src/banco/questionarios.ts`,
  `apps/web/src/telas/Questionarios.tsx`, `apps/web/src/telas/QuestionariosPaciente.tsx`,
  migração `0006_questionarios`

## Contexto

O Bruno pediu (31/10) que a psicóloga consiga reproduzir instrumentos como o Inventário de
Ansiedade de Beck: criar o questionário em Configurações e na ficha do paciente, aplicar, e o app
calcular sozinho o resultado pelas regras que ela definir. O nome na tela é "Questionários".

## Decisão

- **Tabelas próprias**, fora do motor de formulários: `questionarios` (nome, sigla, estrutura em
  JSON, versão, origem) e `aplicacoes_questionario` (paciente, data, foto da estrutura, respostas,
  pontuação, faixa, observações). O formulário guarda uma resposta por paciente; o questionário
  precisa de várias, datadas, para ver a evolução.
- **Estrutura em JSON**: instrução, respostas com pontos (do questionário ou próprias da pergunta),
  perguntas (com pontuação invertida e alerta a partir de N pontos), cálculo (soma ou média) e
  faixas de resultado (de, até, nome, interpretação, cor). É pequena e muda inteira no editor.
- **Foto na aplicação**: cada aplicação guarda a estrutura da hora. Mudar o questionário depois não
  muda nenhum resultado antigo; corrigir uma aplicação usa a foto dela.
- **Cálculo em `@psieasy/core`** (puro, testado), usado pela tela (resultado ao vivo), pelo banco
  (pontuação e faixa gravadas) e pelo PDF (mesmo molde do relatório de formulário).
- **Só as ferramentas** (pedido do Bruno, 01/11): nenhum instrumento real vem no app. Vem um único
  exemplo fictício ("Escala Fictícia de Estresse do Dia a Dia", 8 perguntas de 0 a 3, uma invertida,
  uma com alerta, quatro faixas), escrito para o Psixia no formato comum das escalas de frequência e
  sem validade clínica. Instrumentos como o BAI têm direitos autorais e testes psicológicos são
  regulados pelo CFP (SATEPSI): a psicóloga monta ou importa o que tem direito de usar.
- **Importar de um PDF**: o arquivo é lido no aparelho (pdf.js) e nunca sai dele; regras acham as
  perguntas numeradas, as respostas com pontos e as faixas, e a IA do aparelho pode ajudar se já
  estiver pronta. O app não reconhece nem completa nenhum teste real: o que faltar, ela preenche.
- Sincroniza como o resto; `observacoes` da aplicação é texto clínico (conflito mostra as duas).

## Consequências

- Dois aparelhos que editam o mesmo questionário sem internet: vale a estrutura salva por último
  (a estrutura é um campo só). As aplicações nunca se perdem.
- Apagar o banco atual leva as aplicações (são dados de paciente) e mantém os questionários.
