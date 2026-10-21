# Fase 2: núcleo local

A Fase 2 entrega um app que a psicóloga usa num dia inteiro de trabalho, em um aparelho só (PC ou
celular), ainda sem sincronização. Ela termina quando esse dia acontece de verdade.

## Situação

| Entrega | Onde | Situação |
|---|---|---|
| Direção visual escolhida com o Bruno e a psicóloga | canvas "PsiEasy 2: direções visuais", [ADR 0007](adr/0007-visual-clinico-e-design-system.md) | ✅ Clínico, claro e escuro (2026-10-21) |
| Regras de negócio num pacote só: dinheiro, por extenso, datas, busca, CPF, celular, Recebido / A receber / Inadimplente, cobrança | `packages/core` | ✅ |
| Design system (cores, fontes, componentes, claro e escuro) | `packages/ui` | ✅ primeira versão |
| App: navegação (Hoje, Pacientes, Financeiro, Mais) e tema | `apps/web` | ✅ |
| Banco cifrado, migrador na primeira abertura, senha, bloqueio | `packages/crypto`, `apps/web/src/banco`, [ADR 0008](adr/0008-senha-cofre-e-banco-no-app.md) | ✅ |
| Pacientes, sessões, financeiro do paciente, recibo e declaração, backup cifrado | `apps/web` | ○ |

## Como rodar

```bash
pnpm --filter @psieasy/web dev       # abre o app em http://localhost:5173
pnpm --filter @psieasy/web test:e2e  # testes de tela no computador e no celular
```

## Regras de dinheiro (`packages/core/src/financeiro.ts`)

Uma definição só, usada em toda tela e todo relatório (no app antigo cada tela fazia a conta de um
jeito, mapa do legado §9.4):

| Sessão | Situação |
|---|---|
| Paga (qualquer presença) | **Recebido** |
| Presente, não paga | **A receber** |
| Falta, não paga | **A receber** se a clínica cobra falta (padrão, porque 159 de 160 faltas do banco real estão pagas); senão, não cobrada |
| Falta justificada, não paga | Não cobrada |
| Presença ainda não marcada | A marcar (não é dívida) |

**Inadimplente** = paciente com pelo menos uma sessão "a receber".

## O que o app antigo errava e aqui já está certo

- Buscar "P000123" acha o paciente (problema 54), e "jose" acha "José".
- Celular com DDD 55 sem o código do país vira `+55 55…` (o app antigo gerava o link errado).
- Valores com vírgula ("150,00") e com ponto ("150.50") são lidos do mesmo jeito.
- Aniversário só aparece com data de nascimento confirmada (nunca mais 67 bolos em 1º de janeiro).
