# 0007. Visual "Clínico", claro e escuro, e o design system

- Situação: aceita
- Data: 2026-10-21
- Código: `packages/ui`, `apps/web`

## Contexto

O app antigo usava o tema do Qt, emojis como ícones e cores fixas espalhadas pelo código (mapa do
legado §10). O PsiEasy 2 precisa de uma cara própria, igual no celular e no computador, que a
clínica possa personalizar depois (plano §7.1, Fase 5).

## Decisão

- Três direções foram desenhadas (Sereno, Clínico, Noturno) e o Bruno escolheu, em 2026-10-21,
  o **Clínico com modo escuro**: fundo branco ou quase preto, azul como cor de ação, só a fonte
  Inter, linhas compactas, cantos de 8 px, filtro de situação em segmentos e uma faixa de números
  (Hoje, A receber, Aniversário) no topo da lista.
- Tema **claro, escuro ou automático** (segue o aparelho), escolhido em "Mais".
- Tudo é **token** em `packages/ui/src/tokens.css` (`--primaria`, `--perigo`…), ligado às classes
  do **Tailwind v4**. Os componentes nunca usam uma cor direto.
- Ícones da biblioteca **Lucide** (SVG, iguais em todo aparelho); a fonte Inter vai dentro do app,
  para funcionar offline.
- No celular, navegação embaixo; a partir de 768 px, barra lateral.
- Alertas sempre com **texto** (Aniv., Med., R$ 150), não só cor.

## Por quê

- Mais informação por tela ajuda quem atende muitos pacientes por dia; o azul continua o app antigo.
- Tokens tornam o tema da clínica (Fase 5) uma troca de variáveis, sem mexer nos componentes.
- Contraste conferido para WCAG 2.2 AA nos dois temas.

## Consequências

- Os desenhos estão no canvas "PsiEasy 2: direções visuais" (link no `LEIA-ME.md` do projeto).
- Telas novas usam só os componentes de `packages/ui`; um componente novo entra lá primeiro.
