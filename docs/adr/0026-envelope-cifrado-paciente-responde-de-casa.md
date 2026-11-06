# 0026. Envelope cifrado: o paciente responde de casa, sem servidor

- Situação: aceita (pedido do Bruno em 2026-11-06, grupo E dos recursos gratuitos)
- Data: 2026-11-06
- Código: `packages/crypto/src/envelope.ts`, `packages/core/src/envelope.ts`,
  `apps/web/src/banco/envelope.ts`, `apps/web/src/responder/`, `apps/web/src/telas/EnvelopePaciente.tsx`,
  `apps/web/src/telas/ReceberRespostas.tsx`

## Contexto

A psicóloga quer que o paciente preencha coisas em casa: cadastro e anamnese antes da 1ª sessão,
questionários, termo assinado, tarefas entre sessões e um diário de humor. As regras do Psixia
(ADR 0001, 0024) impedem o caminho comum, que seria um formulário num servidor: nenhum servidor pode
ler dado clínico, nada pago, e o paciente não tem conta no Psixia.

## Decisão

1. **Uma página estática do próprio site, `/app/responder/`**, sem login e sem banco. Tudo o que ela
   precisa chega no **fragmento** do link (o que vem depois do `#`), que o navegador nunca manda ao
   servidor: o id do pedido, a validade, o primeiro nome do paciente, o nome da psicóloga, as
   perguntas e a **chave pública** do pedido. Vai comprimido (deflate) e em base64 URL.
2. **Um par de chaves X25519 por pedido** (`crypto_box_keypair` do libsodium, o mesmo do ADR 0009).
   A chave privada nasce no worker do banco e fica só no banco cifrado da psicóloga
   (`pedidos_paciente.chave_privada`), que sincroniza cifrado como todo o resto; a tela nunca a vê.
3. **A resposta é selada no navegador do paciente** com a caixa selada do libsodium
   (`crypto_box_seal`: chave efêmera + XSalsa20-Poly1305). Dentro do selo vão o id do pedido, um id
   aleatório do envio, a hora e as respostas. Fora, só `PSIXIA-R1.<pedido>.<selado em base64 URL>`.
   A página entrega isso de dois jeitos: um **link de volta** (`/app/#/receber/<resposta>`, de novo
   no fragmento) para mandar pelo WhatsApp ou e-mail, e um **arquivo `.psixia-resposta`**. Acima de
   7.000 caracteres (o WhatsApp não abre links tão grandes) fica só o arquivo.
4. **A psicóloga recebe** abrindo o link (o app instalado ou o navegador; se estiver bloqueado,
   entra e a resposta entra depois), colando a mensagem em *Pacientes › Receber respostas* ou
   abrindo o arquivo. O worker acha os envelopes no texto, abre com a chave do pedido e grava:
   - cadastro e anamnese: guardado como **rascunho**; nada entra na ficha até ela aceitar campo a
     campo (o cadastro passa pela mesma validação da tela de cadastro);
   - questionário: vira uma aplicação (`aplicacoes_questionario`), pontuada em `@psixia/core`, e
     entra no gráfico. O link leva **só os textos**: pontos, inversões e faixas ficam no app;
   - termo: confere o **SHA-256 do título e do texto** que o paciente leu contra o calculado na
     criação; se bater, registra o documento em `documentos_emitidos` com nome, CPF, data e hora,
     o hash e a rubrica (traços, não imagem), e a frase da assinatura eletrônica simples
     (Lei 14.063/2020) no fim do texto;
   - tarefa: guardada no pedido e mostrada no cartão da próxima sessão;
   - diário: um registro por dia em `diario_humor` (o mesmo dia de novo fica com o mais novo).
5. **Uso único e validade.** A primeira resposta válida apaga a chave privada do pedido; outra cópia
   ou outra resposta ao mesmo pedido é recusada como "já recebida". O diário é a exceção: aceita
   vários envios até vencer, cada envio (pelo id aleatório) uma vez só. A página não abre pedido
   vencido; o app recusa resposta feita depois do vencimento (10 min de folga para o relógio do
   celular) e, passados 30 dias do vencimento, apaga a chave privada (aí nada mais abre). Cancelar
   um pedido também apaga a chave.
6. **O app nunca confia no que veio de fora.** A resposta é conferida contra o pedido guardado no
   banco, não contra o link: pergunta que não estava no pedido sai, texto é cortado no limite,
   escolha que não existe vira vazio, escala fora da faixa vira vazio, rubrica fica dentro da área.
   O destino (paciente, questionário, modelo) vem sempre do pedido guardado.
7. **A página do paciente fica isolada do app**, embora seja do mesmo endereço: não abre o banco,
   não registra o service worker, não oferece instalar o app, e o service worker ignora qualquer
   mensagem vinda dela (a chave do F5 nunca fala com `/responder/`). O React escapa todo texto do
   link; nada é inserido como HTML. A CSP do app (`connect-src` só os da lista) vale para ela.
8. **Mandar o pedido** usa o caminho que o app já tem para avisos: `wa.me` com o texto pronto, e-mail
   (`mailto:`) ou copiar a mensagem. Nada é mandado sozinho.

## Por quê

- **Zero servidor e zero custo:** o site só entrega arquivos estáticos; o fragmento não aparece em
  log de servidor, nem no do Cloudflare. O paciente não precisa de conta.
- **Chave por pedido** em vez de uma chave fixa da psicóloga: um link que vaze só abre aquele pedido,
  e apagar a chave depois de usada fecha a porta para sempre.
- **Caixa selada** porque o paciente não tem chave nenhuma: só precisa da pública. É a mesma peça
  já revisada da sincronização (ADR 0009), sem algoritmo novo.
- Sem pontos no link do questionário: o paciente não "calcula" a resposta, e o resultado é do app.

## O que os testes provam

- `packages/crypto/tests/envelope.test.ts`: ida e volta; resposta não aparece no texto; cada envio
  sai diferente; um caractere trocado ou o link cortado é recusado; resposta de outro pedido não
  abre; id de fora trocado é recusado; texto colado com várias respostas; bomba de compressão
  recusada.
- `packages/core/tests/envelope.test.ts`: link do pedido conferido; resposta limpa contra o pedido
  (campos intrusos, limites, escala, índices do questionário, rubrica, diário).
- `apps/web/src/banco/envelope.test.ts`: chave privada fora do link; uso único (mesma resposta e
  resposta nova); link adulterado não gasta o pedido; pedido vencido; chave apagada depois do prazo;
  cancelado; questionário pontuado; termo com hash certo e errado; diário com vários envios;
  cadastro e anamnese só entram ao aceitar.
- `apps/web/tests/envelope.spec.ts` (computador e celular): duas páginas, a da psicóloga e a do
  paciente em outro navegador. A página do paciente não faz nenhum pedido fora do site, nenhum
  pedido leva o fragmento ou a resposta, e o `localStorage` da psicóloga não guarda nada do pedido
  nem da resposta. Tarefa, cadastro, diário (com o app fechado ao abrir o link de volta) e termo
  com rubrica, de ponta a ponta.

## Consequências e limites

- **Quem tem o link do pedido pode responder por ele.** A caixa selada não diz quem selou: o link
  é a credencial. Ele vai pelo WhatsApp ou e-mail para o paciente; quem interceptar a conversa
  poderia responder antes, ou trocar a chave pública do link para ler a resposta. É o mesmo nível de
  confiança do canal por onde a psicóloga já fala com o paciente. Uso único e validade curta limitam
  o estrago; a psicóloga vê quando a resposta chegou.
- **O link de volta e o `wa.me` passam pelos servidores do WhatsApp** (o texto vai na URL do
  `wa.me`). Vai só o que já está cifrado, e o link do pedido não leva dado clínico (perguntas,
  primeiro nome e a chave pública).
- **O que o paciente digita fica na memória do navegador dele** até ele fechar a página; o diário
  fica no `localStorage` dele, de propósito, até enviar. A página é do mesmo endereço do app: num
  aparelho onde a psicóloga também use o Psixia, o diário de teste fica no `localStorage` desse
  endereço (`psixia.diario.<pedido>`), nunca dados do consultório.
- **Apagar a chave privada é melhor esforço** (como o item 8 da revisão de segurança): o registro de
  alterações da sincronização guarda o valor antigo (dentro do banco e da nuvem, sempre cifrado).
- **Assinatura eletrônica simples**, não qualificada: comprova quem digitou nome e CPF, quando, e o
  texto exato (hash). Para exigência de ICP-Brasil, continua o papel ou outro serviço.
- Página do mesmo endereço do app: uma falha de XSS nela teria o mesmo endereço do banco cifrado
  (OPFS). Por isso o isolamento do item 7; para a revisão independente, vale considerar servir a
  página de um subdomínio próprio quando o domínio definitivo existir.
