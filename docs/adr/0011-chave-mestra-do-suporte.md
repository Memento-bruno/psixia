# 0011. Chave mestra do suporte (retirada)

- Situação: rejeitada
- Data: 2026-10-21 (feita), 2026-10-23 (retirada)

## Contexto

Em 2026-10-21 o Bruno pediu uma chave mestra para recuperar os dados de quem perdesse a senha e o
kit. Ela entrou no PR #32: a chave dos dados de cada consultório era selada para uma chave pública do
suporte, com uma ferramenta `/app/mestra/` para responder pedidos de recuperação. A chave de verdade
nunca chegou a ser gerada, então nenhum aparelho guardou cópia.

## Decisão

Em 2026-10-23 o Bruno desistiu ("não quero mais chave mestra"). Todo o código saiu do app.
Vale de novo o que diz o ADR 0010: sem a senha e sem o kit de recuperação, ninguém abre os dados,
nem o suporte do PsiEasy.

## Consequências

- O kit de recuperação continua sendo a única saída para uma senha esquecida.
- O suporte não guarda nenhuma chave capaz de abrir dados de consultórios.
