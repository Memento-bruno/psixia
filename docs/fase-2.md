# Fase 2: núcleo local

A Fase 2 entrega um app que a psicóloga usa num dia inteiro de trabalho, em um aparelho só (PC ou
celular), ainda sem sincronização. Ela termina quando esse dia acontece de verdade.

**✅ Concluída em 2026-10-21.** O Bruno usou o app com o banco real e confirmou: "Os recursos do
aplicativo estão funcionando, pode continuar o desenvolvimento". A Fase 3 segue em outra conversa.

## Situação

| Entrega | Onde | Situação |
|---|---|---|
| Direção visual escolhida com o Bruno e a psicóloga | canvas "PsiEasy 2: direções visuais", [ADR 0007](adr/0007-visual-clinico-e-design-system.md) | ✅ Clínico, claro e escuro (2026-10-21) |
| Regras de negócio num pacote só: dinheiro, por extenso, datas, busca, CPF, celular, Recebido / A receber / Inadimplente, cobrança | `packages/core` | ✅ |
| Design system (cores, fontes, componentes, claro e escuro) | `packages/ui` | ✅ primeira versão |
| App: navegação (Hoje, Pacientes, Financeiro, Mais) e tema | `apps/web` | ✅ |
| Banco cifrado, migrador na primeira abertura, senha, bloqueio | `packages/crypto`, `apps/web/src/banco`, [ADR 0008](adr/0008-senha-cofre-e-banco-no-app.md) | ✅ |
| Ficha do paciente, cadastro e edição, sessões, financeiro do paciente (pagar em lote, cobrar no WhatsApp), lixeira | `apps/web` | ✅ |
| App publicado em `/app/` no site das provas (dados inventados) | `scripts/montar-site-provas.mjs` | ✅ |
| Recibo e declaração em PDF, offline, numerados e guardados em `documentos_emitidos`; dados profissionais, logo e assinatura | `apps/web/src/documentos`, `apps/web/src/telas/Profissional.tsx` | ✅ |
| Backup cifrado em arquivo (`.psieasy`): fazer, restaurar por cima e restaurar num aparelho novo | `packages/crypto/src/backup.ts`, `apps/web/src/telas/Backup.tsx` | ✅ |
| Dia de trabalho: Hoje com presença num toque e lista do que ficou sem marcar; rascunho da sessão guardado no banco cifrado enquanto digita; Mais > Lixeira com Restaurar | `apps/web/src/telas/Hoje.tsx`, `apps/web/src/banco/rascunhos.ts`, `apps/web/src/telas/Lixeira.tsx` | ✅ |
| Ficha como no app antigo: topo com situação, alertas (💊 ♿ ❤️‍🩹 🎂), celular, datas, registro da última sessão e plano terapêutico; anamnese e histórico médico/psicológico editáveis, com rascunho | `apps/web/src/telas/Ficha.tsx`, `apps/web/src/telas/Prontuario.tsx`, `apps/web/src/banco/formularios.ts` | ✅ |
| Computador: lista de pacientes fixa à esquerda (busca e filtro guardados) e a ficha ao lado, como no app antigo | `apps/web/src/rotas.tsx`, `apps/web/src/telas/Pacientes.tsx` | ✅ |
| Financeiro como no app antigo: tabela do paciente com valor, presença e pagamento editados na linha, pagar/recibo/declaração/lixeira de várias sessões; financeiro geral do ano mês a mês e quem deve | `apps/web/src/telas/FinanceiroPaciente.tsx`, `apps/web/src/telas/Financeiro.tsx` | ✅ |
| Painel (a Home do antigo): 10 números com as contas certas, gráficos do ano (recebido, sessões e presença por mês, um eixo cada) e palavras mais frequentes das evoluções, sem as palavras comuns | `apps/web/src/telas/Painel.tsx`, `apps/web/src/telas/Graficos.tsx`, `apps/web/src/banco/palavras.ts` | ✅ |
| Configurações do antigo: Mais > Planilhas (exportar pacientes, sessões, anamnese e histórico para o Excel; cadastrar pacientes de uma planilha com o motivo de cada linha recusada), Mais > Palavras ignoradas, dados profissionais completos (CNPJ, nascimento, endereço, CEP) com CNPJ e contato no PDF; sessões do paciente em planilha na aba Dados | `apps/web/src/telas/Planilhas.tsx`, `apps/web/src/banco/exportar.ts`, `apps/web/src/banco/planilhaPacientes.ts`, `apps/web/src/telas/Palavras.tsx` | ✅ |
| Conferido no tamanho real (750 pacientes, 1.946 sessões inventados), no computador e no celular com processador 4x mais lento: Painel na largura certa, busca sem travar, tudo abaixo de 1 s (a importação desse tamanho leva ~20 s, uma vez) | PR #25 | ✅ |

## O que ficou para depois

- **Faltas são cobradas?** Pergunta ainda sem resposta do Bruno. Hoje `cobrarFalta` vale `true`
  (falta comum entra em "A receber"; falta justificada nunca). Se a resposta for "não", basta mudar o
  padrão em `packages/core`.
- Importar um banco do tamanho do real leva ~20 s; dá para acelerar se incomodar num aparelho novo.
- Cores da clínica personalizáveis ficaram para a Fase 5 (decisão do plano).
- Nuvem de palavras por paciente, na ficha, não foi feita.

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
- Sessão nova começa com presença e pagamento em branco (o antigo começava em "Faltou").
- Recibo e declaração não usam "inscrito" no masculino fixo, usam a duração real da sessão (não 50
  minutos fixos), trazem o valor por extenso e não deixam buraco quando falta o CPF.

## Backup

O arquivo `.psieasy` leva o banco inteiro cifrado com a chave dos dados (XChaCha20-Poly1305) e o
cofre que embrulha essa chave com a senha. Sem a senha ele é inútil; com a senha de quando foi
feito, abre em qualquer aparelho (a primeira tela oferece "Restaure um backup"). O cabeçalho
(versão, data, cofre) entra como dado associado: qualquer byte alterado faz o backup recusar abrir.

A restauração primeiro confere o banco do backup e ensaia a cópia num arquivo à parte; só depois
troca o banco do aparelho. A cópia anexa o banco do backup sem cifra na mesma conexão e recria
tabelas, linhas, índices e a versão do esquema numa transação (a API de backup do SQLite recusa
copiar entre um banco cifrado e outro sem cifra). O app lembra a data do último backup e avisa
depois de 7 dias.

## PDF sem afrouxar a segurança

O compilador Typst roda no navegador (prova 3). O código de ligação dele cria algumas funções
minúsculas a partir de texto, o que a CSP do app proíbe (sem `'unsafe-eval'`). Em vez de liberar
isso para o app inteiro, `documentos/pdf.ts` entrega essas poucas funções prontas e deixa qualquer
outro texto bloqueado; as fontes são carregadas direto, sem o carregador da biblioteca (que também
usa `new Function` e tentaria buscar fontes num CDN). O teste do site gera um recibo sob os
cabeçalhos reais do Cloudflare para garantir isso. O `.wasm` vai compactado (`.wasm.gz`, ~11 MB)
porque o Cloudflare não aceita arquivos acima de 25 MB.
