# 0014. Cor da clínica gerada de uma cor só, com leitura garantida

- Situação: aceita
- Data: 2026-10-23
- Código: `packages/core/src/cor.ts`, `packages/ui/src/tema.ts`, `apps/web/src/banco/identidade.ts`,
  `apps/web/src/telas/Identidade.tsx`, `apps/web/src/documentos/*.typ`

## Contexto

O plano pede a identidade da clínica no app e nos documentos (Fase 5). O app antigo só tinha claro e
escuro, com cores fixas (mapa do legado §10). O design system já foi feito para isso: os componentes
só usam variáveis (`--primaria`, `--primaria-forte`, `--sobre-primaria`, `--foco`), então trocar a
cor é trocar quatro variáveis em dois temas.

O risco é a psicóloga escolher uma cor que não dá para ler: amarelo claro em fundo branco, azul
escuro em fundo escuro.

## Decisão

- A psicóloga escolhe **uma cor** (sugestões, seletor livre ou "Usar a cor do logo"). O app gera o
  resto.
- A conta é feita em **OKLCH**: muda só a claridade, sem mudar o tom. Cada tom é conferido pela conta
  de contraste da WCAG 2.2 (4,5:1) contra os fundos do tema; se não passa, o app escurece (claro) ou
  clareia (escuro) até passar, e a tela avisa. Texto em cima da cor (botões) é branco ou um escuro do
  mesmo tom, o que der mais leitura.
- A cor fica em `configuracoes` (`identidade`), então **sincroniza**. Uma cópia dos tons fica no
  `localStorage` só para a tela de senha já abrir com a cor (é uma cor, não é dado de paciente).
- Nos documentos, a cor vai dentro da "foto" do documento (`dados.cor`): reimprimir sai igual, e
  documentos antigos, sem cor, saem com o azul de sempre.
- A cor do logo é a mais marcante entre as cores vivas da imagem (sem transparente, branco, preto e
  cinza), lida num quadradinho de 64 px.

## Por quê

Um teste de propriedade sorteia 400 cores e confere que todas viram tons com 4,5:1 nos dois temas e
nos botões. Assim nenhuma escolha deixa o app ilegível, e não é preciso explicar contraste para
ninguém.

## Consequências

- Só a cor primária muda; perigo, aviso e sucesso continuam fixos (vermelho, amarelo e verde têm
  significado).
- O logo aparece na barra lateral do computador; no celular não há espaço.
