# 0029. Área do paciente: entrar com Google ou Microsoft, ver as psicólogas e guardar os documentos

- Situação: **aceita** (Bruno, 2026-11-15: documentos no Drive/OneDrive do paciente **e** no da
  psicóloga, com a cópia dela chegando sozinha; o paciente vê o cadastro e só o que a psicóloga
  liberar, em fases do tratamento; diário de humor; ligação pelo convite e por abrir a agenda dela).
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
  No OneDrive, a permissão `Files.ReadWrite.AppFolder` só alcança a pasta do app, que aparece como
  "Aplicativos/Psixia": o cofre e as pastas das psicólogas ficam lá, visíveis.

O PDF é feito no navegador do paciente por um gerador pequeno, só de texto, com as fontes que todo
leitor já tem (`@psixia/area-paciente`, `pdf.ts`): o compilador Typst do app tem ~28 MB, pesado demais
para o celular dele.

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

### 4. O que o paciente vê (Bruno, 15/11)

Em cada psicóloga, só três coisas, nesta ordem:

1. **Meu cadastro**, sempre: ele vê e atualiza os dados dele. A mudança chega sozinha à psicóloga
   como rascunho e só entra na ficha quando ela aceitar campo a campo (mesma regra do 0026).
2. **O que ela liberou.** Nada aparece sozinho: no cartão "Área do paciente" da ficha ela libera,
   no ritmo do tratamento, cada item (anamnese, questionário, termo, tarefa). Liberar = o app sela o
   pedido (o mesmo `PedidoLink` do 0026) para a chave pública do paciente e deixa na caixa. Ela
   pode recolher um item ainda não respondido.
3. **Diário de humor**, se ela liberar: fica aberto direto; cada registro chega sozinho a ela, até
   ela fechar. (Pedido `diario` do 0026, sem vencimento enquanto aberto.)

Mais "Meus documentos": os PDFs que ele já mandou, lidos da pasta dele no Drive.

### 5. Fluxo do paciente

1. Abre `/paciente` (ou o link do convite, ou a agenda pública dela) e entra com Google ou Microsoft.
2. Na primeira vez, o navegador cria a chave dele e guarda na pasta escondida do Drive. Em outro
   aparelho, só lê de lá.
3. Lê a lista de psicólogas do Drive. Uma só: vai direto. Mais de uma: escolhe.
4. Preenche na mesma tela do `/responder` de hoje (mesmos campos, rubrica, diário). Ao enviar: o
   envelope vai para a caixa e o PDF vai para a pasta dele.
5. **Chega sozinho na psicóloga** ("no drive do paciente e no drive da psicóloga"). Ninguém manda
   nada pelo WhatsApp. O app dela busca a caixa ao abrir, a cada hora com ele aberto (na chamada
   "publicar e buscar" que já existe) e ao abrir a tela de respostas. A resposta entra no banco
   cifrado dela e vai para o Drive/OneDrive dela pela sincronização normal. Com o app fechado, o
   envelope espera fechado na caixa (até 30 dias), e um Web Push (grátis, o mesmo da agenda) avisa:
   "Um paciente enviou um documento. Abra o Psixia." Sem nome.

### 6. Como o paciente se liga a uma psicóloga (Bruno, 15/11)

- **Pela agenda:** quem abre a agenda pública de uma psicóloga e entra com Google ou Microsoft
  ganha ela na lista (no Drive dele). Cada agenda aberta soma mais uma: ele vai juntando as
  psicólogas com quem pode se consultar. Enquanto ela não aceitar o paciente, ele vê só "Meu
  cadastro" e "Pedir horário"; a chave pública dele vai selada dentro do 1º pedido de horário, e
  quando ela transforma o pedido em sessão o paciente fica ligado.
- **Convite:** na ficha, "Convidar para a área do paciente" gera um link de uso único (WhatsApp ou
  e-mail, como hoje), para quem ela já atende. Ao abrir e entrar, a chave dele volta selada para ela
  pela caixa.
- O link sem login do 0026 continua para quem não tem conta Google ou Microsoft.

### 7. Licença

Nenhuma conferência de licença na área do paciente. O Bruno (15/11) está pensando em deixar o app
todo gratuito, mantido por doações, e decide a licença depois. O que o paciente guardou é dele e
continua no Drive dele de qualquer jeito.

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

## Decisões do Bruno (15/11)

1. Documentos no Drive/OneDrive do paciente (PDF legível) e, chegando sozinhos, no banco e no
   Drive dela.
2. O paciente vê o cadastro dele (e atualiza) e só o que ela liberar, em fases; diário de humor.
   Recibos e declarações para o paciente ficam para depois.
3. Ligação por abrir a agenda dela com login e pelo convite de uso único na ficha.
4. Licença: nenhuma conferência por enquanto (o Bruno pensa em app gratuito com doações).
5. O link sem login do 0026 continua.

## Fases (um PR cada)

1. Este ADR.
2. Envelope selado para a chave do paciente (`@psixia/crypto`) e o documento preenchido em texto
   (`@psixia/core`), base do PDF.
3. Cartão "Área do paciente" na ficha: liberar, recolher, convidar; chave do paciente no banco.
4. PDF e cliente do Drive/OneDrive do paciente (imitados nos testes).
5. Página `/paciente` (entrar, escolher a psicóloga, preencher, "Meus documentos"), sobre o login do
   paciente da agenda (0028, fase 7).
6. Caixa de passagem no Durable Object da agenda e busca automática no "publicar e buscar".
7. Aviso para a psicóloga (Web Push), ajuda, privacidade e termos.

## Alternativas avaliadas

| | A. Drive/OneDrive do paciente (recomendada) | B. Nosso servidor, cifrado com PIN do paciente | C. Só no navegador do paciente |
| --- | --- | --- | --- |
| Servidor lê? | Não | Não | Não |
| Custo | Zero (espaço é do paciente) | Espaço cresce para sempre no nosso Durable Object | Zero |
| Troca de celular | Continua | Continua, se lembrar o PIN | Perde tudo |
| Esqueceu a senha | Não existe senha nova | Perde tudo | — |
| Se a psicóloga sair do Psixia | Os PDFs continuam com ele | Somem quando apagarmos | Somem ao limpar o navegador |
