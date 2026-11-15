# 0029. Área do paciente: entrar com Google ou Microsoft, ver as psicólogas e guardar os documentos

- Situação: **proposta**. Aceito pelo Bruno em 2026-11-15: documentos no Drive/OneDrive do paciente
  **e** no da psicóloga, com a cópia dela chegando sozinha. Esperando o ok nas decisões 2 a 5
  (recibos num 2º passo, convite pela ficha, licença, link antigo continua).
- Data: 2026-11-15
- Pedido do Bruno: 15/11, "uma tela para o paciente que está vinculada à psicóloga [...] e que esses
  documentos fiquem guardados ali no acesso dele". Condição: nada pago, o mais gratuito possível.
- Lê junto: 0001, 0018, 0024, 0026 (envelope cifrado), 0028 (agenda pública e login do paciente)

## Contexto

Hoje a psicóloga manda pelo WhatsApp um link de pedido (cadastro, anamnese, questionário, termo,
tarefa, diário; ADR 0026). O paciente responde e devolve outro link ou um arquivo. Funciona sem
servidor, mas o paciente não guarda nada e precisa mandar a resposta de volta à mão.

O Bruno quer uma área do paciente: ele entra com Google ou Microsoft, vê as psicólogas com quem se
trata (se for uma só, vai direto), preenche o que cada uma pediu, e tudo o que ele preencheu fica
guardado no acesso dele. Um paciente pode estar com várias psicólogas.

Três regras limitam o desenho: nenhum servidor nosso lê dado clínico (0001), nada pago (0024 e
decisão de 15/11) e a conta do paciente ligada a uma psicóloga nunca impede ligar a outra (0028).

## Decisão proposta

### 1. Onde mora

Na mesma origem da agenda pública (`psixia-agenda`, ADR 0028): página `/paciente`. Outra origem que o
app, então uma falha nela não chega ao banco da psicóloga. Usa o **mesmo login do paciente** que a
agenda está construindo (app de login próprio no Google e na Microsoft).

### 2. Os documentos ficam no Drive ou OneDrive do próprio paciente

O login do paciente pede, só na área do paciente, uma permissão a mais:

- Google: `drive.file` (só os arquivos que o próprio Psixia criou) e `drive.appdata` (pasta escondida
  do app). As duas são **não sensíveis** na lista do Google, então o app de login do paciente vai para
  produção só com a verificação da marca, sem auditoria paga.
- Microsoft: `Files.ReadWrite.AppFolder` (só a pasta do app no OneDrive dele).

No Drive dele ficam:

- **Pasta "Psixia" visível**, uma subpasta por psicóloga, com o PDF de cada documento que ele
  preencheu (e, se o Bruno quiser, os recibos e declarações que ela mandar). Ele abre esses PDFs sem o
  Psixia, para sempre, mesmo se parar a terapia ou se a psicóloga sair do Psixia.
- **Pasta escondida do app**: a chave do paciente (par X25519) e a lista das psicólogas ligadas.

O nosso servidor nunca guarda a lista "esta conta é paciente desta psicóloga". Cada agenda só conhece
os próprios códigos embaralhados (HMAC com sal por agenda, ADR 0028), e a lista que junta as
psicólogas mora no Drive do paciente.

### 3. O servidor só leva envelopes fechados (caixa de passagem)

- **Psicóloga → paciente:** o app sela o pedido para a **chave pública do paciente** e deixa na caixa
  da agenda, no código daquele paciente. Vai junto com a chamada "publicar e buscar" que o app já faz
  (no máximo 1 por hora), sem pedido novo ao servidor.
- **Paciente → psicóloga:** o navegador do paciente sela a resposta para a chave do pedido (a mesma
  caixa selada do 0026) e deixa na caixa. O app busca na próxima chamada, abre, confere contra o
  pedido guardado e manda apagar.
- Envelope não buscado em 30 dias some sozinho (alarme do Durable Object, igual à ficha da agenda).
- O servidor nunca tem chave nenhuma: vê só "há 2 envelopes para o código X".
- **Tetos (combinado com a agenda em 15/11):** tamanho máximo por envelope e quantidade máxima de
  envelopes esperando por código; nenhuma chamada nova nem consulta periódica do app.
- A volta do login calcula o código de cada apelido na hora (1 pedido ao Durable Object por agenda)
  e aceita **no máximo 10 agendas por login**. A sessão do login vira uma lista curta
  `{apelido, código}`. O código é o "código do paciente na agenda" do 0028.

### 4. Fluxo do paciente

1. Abre `/paciente` (ou o link que a psicóloga mandou) e entra com Google ou Microsoft.
2. Na primeira vez, o navegador cria a chave dele e guarda na pasta escondida do Drive. Em outro
   aparelho, só lê de lá.
3. Lê a lista de psicólogas do Drive. Uma só: vai direto. Mais de uma: escolhe.
4. Vê "Para preencher" (pedidos abertos) e "Meus documentos" (o que já preencheu, os PDFs do Drive).
5. Preenche na mesma tela do `/responder` de hoje (mesmos campos, rubrica, diário). Ao enviar: o
   envelope vai para a caixa e o PDF vai para a pasta dele.
6. **Chega sozinho na psicóloga (Bruno, 15/11: "no drive do paciente e no drive da psicóloga").**
   Ninguém manda nada pelo WhatsApp. O app dela busca a caixa ao abrir, a cada hora com ele aberto
   (na chamada "publicar e buscar" que já existe) e ao abrir a tela de respostas. A resposta entra no
   banco cifrado dela e vai para o Drive/OneDrive dela pela sincronização normal. Com o app fechado,
   o envelope espera fechado na caixa (até 30 dias), e um Web Push (grátis, o mesmo da agenda) avisa:
   "Um paciente enviou um documento. Abra o Psixia." Sem nome.

### 5. Como o paciente se liga a uma psicóloga

- **Convite:** na ficha do paciente, "Convidar para a área do paciente" gera um link de uso único
  (mandado pelo WhatsApp ou e-mail, como hoje). Ao abrir e entrar, o navegador do paciente manda a
  chave pública dele, selada para a psicóloga; o app grava no paciente certo.
- **Pela agenda:** quem pediu horário com login na agenda pública já fica ligado (mesmo código).
- O link antigo do 0026 (sem login) continua para quem não tem conta Google ou Microsoft.

### 6. Licença

Pedidos novos só com a licença da psicóloga ativa (o teste grátis conta), como na agenda. O que o
paciente já guardou é dele e continua no Drive dele de qualquer jeito.

## Custo (plano gratuito)

- Drive, OneDrive e o login: chamadas do navegador do paciente direto para o Google e a Microsoft,
  sem custo e fora do nosso Worker.
- Worker: entrar = 1 pedido (a volta do login já devolve os envelopes de todas as psicólogas da lista
  dele), enviar cada resposta = 1 pedido. Do lado da psicóloga, zero pedido novo (vai na chamada
  horária da agenda).
- Estimativa: ~2 pedidos por psicóloga por dia, ~6.000 com 3.000 psicólogas. Somado à conta do 0028
  (~90.000), fica perto dos 100.000 diários. Hoje há uma usuária, então sobra muito; o monitor da
  administração avisa antes de apertar.
- Guardado no servidor: só envelopes de passagem (poucos KB, apagados ao buscar).

## Modelo de ameaças (resumo)

| Se vazar | O que a pessoa consegue |
| --- | --- |
| O banco do servidor | Envelopes ilegíveis e quantos há por código. Nenhuma lista paciente ↔ psicólogas. |
| O servidor e o segredo | Testar se uma conta conhecida é paciente de uma psicóloga (igual ao 0028). Não abre envelope. |
| A conta Google/Microsoft do paciente | Lê os documentos dele (são dele) e responde em nome dele. Nada da psicóloga nem de outros. Mesmo modelo que o Bruno aceitou para a psicóloga (0018). |
| O paciente apagar a pasta escondida | Perde a chave; envelopes velhos não abrem; entra de novo e a psicóloga reenvia. Os PDFs visíveis ficam. |

## Decisões para o Bruno

1. **Onde ficam:** Drive/OneDrive do paciente (PDF legível) e, pela sincronização, no da psicóloga.
   **Aceito em 15/11.**
2. O que ele vê: primeiro o que preenche e as cópias; num 2º passo, recibos e declarações que ela
   mandar (selados para a chave dele, como PDF na pasta dele).
3. Ligação: "Convidar para a área do paciente" na ficha (link de uso único) e automática pela
   reserva com login na agenda.
4. Licença: pedidos novos só com licença ativa (o teste conta); o que ele guardou continua dele.
5. O link sem login do 0026 continua para quem não tem conta Google ou Microsoft.

## Fases (um PR cada)

1. Este ADR.
2. Envelope selado para a chave do paciente (`@psixia/crypto`) e convite pela ficha.
3. PDF do documento preenchido e cliente do Drive/OneDrive do paciente (imitados nos testes).
4. Página `/paciente` (entrar, escolher a psicóloga, preencher, "Meus documentos"), sobre o login do
   paciente da agenda (0028, fase 7).
5. Caixa de passagem no Durable Object da agenda e busca automática no "publicar e buscar".
6. Aviso para a psicóloga (Web Push), ajuda, privacidade e termos.

## Alternativas avaliadas

| | A. Drive/OneDrive do paciente (recomendada) | B. Nosso servidor, cifrado com PIN do paciente | C. Só no navegador do paciente |
| --- | --- | --- | --- |
| Servidor lê? | Não | Não | Não |
| Custo | Zero (espaço é do paciente) | Espaço cresce para sempre no nosso Durable Object | Zero |
| Troca de celular | Continua | Continua, se lembrar o PIN | Perde tudo |
| Esqueceu a senha | Não existe senha nova | Perde tudo | — |
| Se a psicóloga sair do Psixia | Os PDFs continuam com ele | Somem quando apagarmos | Somem ao limpar o navegador |
