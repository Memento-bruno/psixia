# 0004. Sincronização própria (HLC + registro de alterações), não Evolu

- Situação: aceita
- Data: 2026-10-20
- Prova: `spikes/sync` (prova 6)

## Contexto

Dois ou mais aparelhos (PC, celular, tablet) editam offline e depois se acertam pela pasta oculta do
app no Drive/OneDrive do psicólogo (ADR 0001). A regra que não muda: **texto clínico nunca some** num
conflito. O plano perguntava se uma biblioteca pronta, o **Evolu**, servia.

## O que foi visto no Evolu (`@evolu/common` 8.23.2, lido no código-fonte do pacote)

- Sincroniza **cliente ↔ servidor de retransmissão (relay)** por WebSocket; o único transporte
  existente é `WebSocket` (`local-first/Shared.ts`, `SyncTransport = WebSocketSyncTransport`). O
  protocolo (reconciliação por intervalos) precisa de um servidor ativo do outro lado, coisa que uma
  pasta do Drive não é. Usar o Evolu exigiria manter um relay, o que volta à opção C do plano.
- Conflito no mesmo campo: **o último que escreveu vence**, por coluna (`local-first/Db.ts`,
  "A value column and `isDeleted` take the latest change (last-writer-wins)"). A versão perdedora fica
  só no histórico interno. Para evolução de sessão, isso é perda silenciosa na tela.

## Decisão

Camada própria, pequena e muito testada, como o plano já previa:

1. **Relógio lógico híbrido (HLC)** em cada aparelho: carimbo = hora + contador + aparelho. Quem viu
   uma alteração e editou depois sempre tem carimbo maior, mesmo com o relógio do celular errado.
2. **Registro de alterações campo a campo** (tabela, linha, coluna, valor, carimbo).
3. Campos comuns (telefone, valor, situação): **o último que escreveu vence**.
4. **Texto clínico** (evolução, anamnese, histórico): cada alteração anota quais versões o autor
   estava vendo. Se dois aparelhos escreveram sem ver um ao outro, as **duas versões ficam** e a tela
   mostra o conflito; a psicóloga escreve a versão final e o conflito some em todos os aparelhos.
5. **Transporte:** cada aparelho só escreve na própria subpasta (`alteracoes/<aparelho>/<nº>.bin`) e lê
   a dos outros. Ninguém sobrescreve arquivo alheio, então não há disputa de escrita na nuvem.
6. **Cifra:** cada pacote vai com XChaCha20-Poly1305 (libsodium) e a chave dos dados. O nome do
   arquivo entra como dado associado, então trocar pacotes de lugar também é detectado.

## Por quê (o que a prova mostrou)

`spikes/sync/tests/sync.test.ts`, 7 testes:

- PC e celular editam o mesmo paciente offline: campos diferentes se juntam; a evolução fica com as
  duas versões e o aviso de conflito; depois da versão final, o conflito some nos dois.
- Edição em sequência (um viu a do outro) não vira conflito.
- Celular com o relógio 2 horas atrasado: quem editou depois de ver continua vencendo.
- Nenhum texto aparece nos arquivos da nuvem; pacote adulterado, renomeado ou de outra chave é recusado.
- **Teste de propriedade (fast-check, 500 cenários aleatórios)**: três aparelhos com relógios
  desencontrados, edições, envios e recebimentos em qualquer ordem. Em todos: os três terminam
  **idênticos**, e toda versão de texto clínico continua visível ou foi substituída por alguém que a
  tinha na tela.

## Consequências

- O código da sincronização é nosso: mais responsabilidade, mas pequeno (~290 linhas na prova) e
  testável à exaustão. A revisão independente do código de cifra e sync continua na Fase 6.
- Muitos arquivos pequenos na nuvem com o tempo: a Fase 3 inclui compactação (um aparelho grava um
  retrato cifrado do banco e os pacotes antigos podem ser apagados).
- Exclusão de paciente vira uma alteração da coluna `excluido_em`, sincronizada como as outras.
- Relógio muito adiantado (dias) num aparelho faria as edições dele vencerem; a Fase 3 avisa quando
  o carimbo recebido estiver muito à frente da hora local.
