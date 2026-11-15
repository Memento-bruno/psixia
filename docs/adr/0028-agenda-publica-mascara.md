# 0028. Agenda pública "máscara": horários livres, pedido pelo WhatsApp e reserva sozinho depois

- Situação: **proposta** (rascunho para o Bruno decidir os 9 pontos do fim)
- Data: 2026-11-15
- Pedido do Bruno: 15/11, "agenda pública da psicóloga (agenda máscara) com reserva pelo WhatsApp"
- Lê junto: 0001, 0016, 0018, 0020, 0024, 0026, 0027

## Contexto

Cada psicóloga quer um link para a bio do Instagram. Quem abre vê só horários livres e blocos
"indisponível", toca num horário, preenche a ficha essencial e cai no WhatsApp dela com a mensagem
pronta. Quem já teve o primeiro horário confirmado pode depois entrar com Google ou Microsoft e
reservar sozinho, com o app dela fechado.

Até hoje o servidor do Psixia não guarda nada de agenda nem de paciente (0001). Este recurso obriga o
servidor a guardar, pela primeira vez, três coisas sobre o consultório: a grade de horários livres, os
pedidos cifrados até o app buscar, e um código embaralhado por paciente liberado. Este ADR diz por que
cada uma é segura e o que acontece se vazar.

## Decisão (proposta)

### 1. Onde mora: um Worker separado, `psixia-agenda`

- A página pública e a API dela ficam num **Worker próprio**, com endereço próprio
  (`psixia-agenda.<conta>.workers.dev/<apelido>` enquanto não há domínio; depois
  `agenda.<domínio>/<apelido>`, com o endereço antigo redirecionando para sempre).
- Motivo principal: **outra origem**. Uma falha na página pública não chega ao banco cifrado do app
  (OPFS), nem ao service worker, nem ao `localStorage` da psicóloga. É o passo que o 0026 deixou
  anotado como "vale considerar". Também tira o nome antigo do endereço que vai para o Instagram.
- O app fala com esse Worker por `fetch` (CORS só para a origem do app; a CSP do app ganha esse
  endereço em `connect-src`). A página pública não carrega nada do app.

### 2. O que o servidor guarda (e o que nunca guarda)

Um Durable Object com SQLite **por agenda**, com o nome do apelido (`ana-souza`). Ele guarda:

| Guarda | Para quê | Se vazar |
| --- | --- | --- |
| Cabeçalho público: foto, nome, "Psicóloga/Psicólogo", CRP, apresentação, cor | montar a página | já é público |
| WhatsApp de agendamento e o modelo da mensagem | entregar só depois da ficha | o número dela (que ela já divulga a pacientes) |
| Regras públicas: duração, antecedência, dias à frente, modo da máscara | montar a grade | já é público |
| **A máscara**: grade com 2 estados (livre / indisponível) só do futuro dentro do prazo | a página | o que qualquer visitante já vê |
| Links: id curto, ligado ou desligado | desligar um link sem derrubar os outros | nada (o nome do link, "Instagram", fica só no app) |
| Chave pública X25519 da agenda (para selar a ficha) e chave pública Ed25519 (para conferir quem publica) | cifrar e autenticar | nada: são públicas |
| Pedidos e reservas **cifrados** para a chave da agenda, até o app buscar (no máximo 30 dias) | não perder a ficha com o app fechado | ilegível: a chave privada só existe no banco cifrado dela |
| Código embaralhado do paciente liberado (HMAC) e os horários que ele travou | reserva automática (item 4.8) | ver "Modelo de ameaças" |
| Até quando vale a licença (copiado da licença assinada) | página só no ar com licença | nada novo |

**Nunca** vai ao servidor, nem cifrado: título, paciente, tipo, cor, local, link, id de evento ou de
qual agenda veio; o começo e o fim reais de qualquer compromisso; nenhuma permissão do Google ou da
Microsoft da psicóloga.

### 3. A máscara é calculada no aparelho

`packages/core/src/mascara.ts` (puro, testável):

1. Monta a **grade de horários oferecidos** a partir dos períodos **normais da semana** (não das
   exceções do dia): começo do período, passo = duração + intervalo, até caber. Período que passa da
   meia-noite gera horários no dia seguinte, com a data certa.
2. Para cada horário da grade, **indisponível** se: cai numa folga, férias, feriado ou pausa; cruza
   uma sessão do Psixia (presença a marcar ou marcada; falta justificada libera, como hoje em
   `app/agenda.ts`); cruza um compromisso ocupado das outras agendas (`app/agendaExterna.ts`); fica
   antes da antecedência mínima. O resto é **livre**.
3. Como a grade vem dos períodos normais, um dia de folga fica igual a um dia lotado, uma pausa igual
   a uma sessão, e um compromisso de 20 min igual a um de 3 h. Ninguém deduz duração nem tipo.
4. Sai só: `{ inicio: data/hora do 1º dia, passoMin, dias: [ [minutoDoDia, estado], ... ] }` até o
   prazo escolhido (no máximo 60 dias). No modo "só livres" vão só os livres.
5. Fuso: tudo calculado em `America/Sao_Paulo` com as regras do navegador (`Intl`), então um eventual
   horário de verão volta sozinho. A página mostra no fuso de Brasília e avisa quando o do visitante é
   outro.

**Publicação:** o app guarda o resumo (hash) da última máscara enviada; só publica se mudou, ao abrir o
app, 15 s depois de mudar uma sessão, e ao ler as outras agendas (mesmos gatilhos do 0024, sem relógio
fixo). Cada publicação é assinada com a chave Ed25519 da agenda (privada no banco cifrado, sincroniza
entre os aparelhos dela). Sem assinatura válida, o servidor recusa.

**Contra quem fica olhando a página:** o servidor só deixa a mudança **aparecer na hora cheia
seguinte**. Quem recarrega a página o dia todo vê os horários sumirem em blocos de hora em hora, sem
saber o minuto em que a agenda mudou. A trava da reserva automática vale na hora (dois pedidos, um
ganha), mas também só aparece para os outros na hora cheia; quem tocar num horário já travado vê "este
horário acabou de ser ocupado".

**Limite conhecido:** compromisso criado fora do Psixia com o app fechado só entra na máscara quando o
app abrir. No 1º horário a psicóloga confirma na conversa; na reserva automática o app marca a sessão
como **conflito** e avisa.

### 4. Pedido de horário (primeiro horário)

1. A página mostra só cabeçalho e grade. O WhatsApp não está na página nem na resposta do servidor.
2. Toca no horário → aviso "Você vai pedir este horário pelo WhatsApp. Ele só fica reservado depois
   que a psicóloga confirmar." → **ficha essencial** (a mesma do cadastro rápido, PR #163): nome,
   CPF, e-mail, celular, com `nomeValido`, `cpfValido`, `emailSeguro`, `telefoneValido` e
   `normalizarCelular` de `@psixia/core`. Para menor de 18 anos: os quatro campos são do responsável
   (ver decisão 7).
3. Consentimento obrigatório (com nome e CRP dela como responsável pelos dados e o prazo de guarda) e
   caixa separada e opcional de contato futuro.
4. O Cloudflare Turnstile (grátis) é carregado **só nesse momento**, não ao abrir a página. Junto:
   campo-isca, tamanho máximo (8 KB), limite por endereço e bloqueio de envio repetido (o mesmo
   pacote ou o mesmo CPF+horário na mesma hora).
5. A ficha é **selada no navegador** (`crypto_box_seal`, a peça do 0026) com a chave pública da
   agenda. Dentro: ficha, consentimentos, horário, id do link, id aleatório do envio, hora. Fora, em
   claro, só o id do link (para conferir se está ligado). O horário vai só dentro: o servidor não
   precisa dele no 1º pedido, porque nada é travado.
6. O servidor confere Turnstile, limite e link ligado, guarda o pacote cifrado e só então devolve o
   número do WhatsApp. A página monta `wa.me` com o modelo dela: "Olá! Sou a Maria Silva. Gostaria de
   reservar o horário de terça-feira, 24/11, às 9h." Nunca CPF, e-mail ou valor.
7. O horário continua livre até ela criar a sessão.

### 5. Onde a ficha fica até o app buscar (item 4.6)

Recomendação: **guarda temporária cifrada no próprio Worker** (opção A), para Google e Microsoft
igual. O app busca ao abrir e ao abrir a tela "Pedidos de horário", decifra, confere contra a agenda
guardada no banco (0026, item 6), grava na tabela nova e manda o servidor apagar. Dali em diante a
ficha vive no banco cifrado dela e vai para o Drive/OneDrive dela pela sincronização normal. Pacote
não buscado em 30 dias some sozinho (alarme do Durable Object).

Alternativas avaliadas:

| | A. Guarda temporária cifrada (recomendada) | B. `drive.file` no servidor | C. Pacote dentro do link do WhatsApp |
| --- | --- | --- | --- |
| Servidor lê a ficha? | Não (sem chave) | Não (sem chave) | Não |
| Servidor guarda permissão da conta dela? | **Não** | Sim: renovação `drive.file` cifrada | Não |
| Microsoft | Igual ao Google | Precisa de um 2º app registrado na Microsoft, com a pasta de app dele (a do Psixia não pode ir ao servidor) | Igual |
| Com o app fechado | Fica guardado até 30 dias | Vai direto para o Drive | Depende de a pessoa mandar a mensagem e a psicóloga colar |
| Google em modo de teste | Sem efeito | Renovação vence a cada 7 dias e só usuários de teste: só funciona depois da verificação do Google | Sem efeito |
| Pedidos ao Google por ficha | 0 | 2 (renovar + gravar) | 0 |
| Se o servidor e o segredo vazarem | Pacotes ilegíveis | Pacotes ilegíveis **e** quem roubou pode criar, trocar e apagar arquivos do Psixia no Drive de 3.000 psicólogas (arquivo-isca, apagar pedidos) | Nada no servidor |
| Experiência | Simples | Simples, com tela "autorizar o Drive" e aviso quando a permissão cair | Mensagem enorme e estranha no WhatsApp; perde a ficha se a pessoa apagar o texto |

`drive.file` de fato não alcança a pasta do app (`drive.appdata`) nem a agenda; daria para provar em
teste. Mas troca um pacote ilegível guardado conosco por uma permissão de escrita guardada conosco,
para chegar ao mesmo lugar (a ficha acaba no Drive dela pela sincronização). Se o Bruno preferir B, a
fase 5 inclui o teste que prova as duas coisas pedidas (não lê a agenda, não lê a pasta do app) e A
fica como reserva quando a gravação falhar.

### 6. Reserva automática depois do 1º horário (item 4.8)

1. **Login só para identificar**, separado do login da psicóloga, na página pública: Google e
   Microsoft com `openid email profile`, `state` + `nonce` + PKCE, o Worker troca o código e confere
   o `id_token` (assinatura pelas chaves públicas do provedor, `iss`, `aud`, `exp`, `nonce`). Sessão
   de 30 min em cookie `HttpOnly; Secure; SameSite=Lax` assinado, só com
   `{agenda, código, validade}`. Nada de agenda, Drive ou contatos do paciente.
   **App de login próprio** no Google (projeto separado, só identidade, pode ir para produção só com a
   verificação da marca) e na Microsoft (registro separado). Assim o paciente não esbarra no modo de
   teste nem nas permissões sensíveis do app da psicóloga.
2. **Código embaralhado:** `código = HMAC-SHA256(chave derivada de SERVIDOR_SEGREDO, sal da agenda ‖
   provedor ‖ iss ‖ sub)`. Usa o `sub` (fixo), não o e-mail. O sal é por agenda: a mesma pessoa tem
   códigos diferentes em agendas diferentes.
3. O 1º pedido feito com login leva o código **dentro** do pacote selado (o servidor o calcula na
   hora e devolve ao navegador para selar). Nome e e-mail da conta preenchem a ficha; CPF e celular a
   pessoa digita uma vez e o navegador **dela** guarda (no `localStorage` da página pública, nunca no
   servidor) para os próximos pedidos.
4. **Liberar:** quando a regra da decisão 9 se cumpre, o app publica "liberar código X" assinado com a
   chave da agenda. O app guarda no paciente a ligação (código) para revogar depois. Quem fez o 1º
   pedido sem login recebe da psicóloga um link pessoal de uso único para ligar a conta.
5. **Travar:** no Durable Object da agenda (uma fila só, então dois pedidos ao mesmo horário: um
   ganha). Confere: código liberado, reserva automática ligada, horário livre na máscara e não travado,
   antecedência, limite de reservas futuras do código. Trava, guarda o pacote selado da reserva
   (ficha mínima: código + horário + id do envio) e responde "Horário reservado".
6. O app, ao abrir, cria a sessão daquele paciente (cópia na agenda dela, Meet se online, como já
   faz) e confirma ao servidor. Se o horário estiver ocupado por algo que a máscara não sabia, a sessão
   entra como **conflito** com mensagem pronta para o paciente.
7. **Cancelar/remarcar pelo paciente** até o prazo dela (padrão 24 h); depois, a página manda falar
   pelo WhatsApp (o número aparece só para quem está logado e liberado). Cancelamento vira um pacote
   selado também.
8. **Revogar** (alta, inativo, escolha dela): o app publica "revogar código X"; vale no próximo
   pedido, sem esperar nada.
9. Tela do paciente: "Horário reservado", política de cancelamento, "Adicionar ao Google Agenda"
   (link de modelo do Google, sem permissão) e arquivo `.ics`; lista só dos horários que **ele**
   travou pela página (o servidor não sabe das sessões marcadas pela psicóloga).
10. **Aviso para a psicóloga:** Web Push (grátis, funciona no app instalado no Android, Windows e
    iPhone 16.4+): "Um horário foi reservado para ter., 24/11, 9h. Abra o Psixia." Sem nome. O
    conteúdo do push vai cifrado para o navegador dela (padrão do Web Push).

### 7. Licença

A cada publicação o app manda a licença assinada (0027); o servidor confere e anota até quando vale.
Ver decisão 5 para o que acontece ao vencer.

## Conta dos pedidos para 3.000 psicólogas

Estimativa por psicóloga por dia, puxada para cima:

| O quê | Por psicóloga | 3.000 | Worker | Durable Object |
| --- | --- | --- | --- | --- |
| Visitas à página (HTML com a máscara embutida; JS e CSS são arquivos estáticos, não contam) | 20 | 60.000 | 60.000 | 60.000 |
| Robôs e prévias do Instagram/WhatsApp (+20%) | 4 | 12.000 | 12.000 | 12.000 |
| Publicar a máscara (só quando muda) | 5 | 15.000 | 15.000 | 15.000 |
| App busca pedidos e confirma | 3 | 9.000 | 9.000 | 9.000 |
| Pedidos com ficha (Turnstile é chamada de saída, não conta) | 2 | 6.000 | 6.000 | 6.000 |
| Login do paciente + reservar/cancelar | 4 | 12.000 | 12.000 | 12.000 |
| **Agenda pública, total** | **38** | | **114.000** | **114.000** |
| O que o app já usa hoje (0024) | | | ~30.000 | ~5.000 |
| **Total** | | | **~144.000** | **~119.000** |

- **Plano gratuito:** 100.000 pedidos por dia no Worker e 100.000 no Durable Object (somando todos os
  Workers da conta). **Não cabe** com 3.000 psicólogas nessa média. Cabe com até ~1.800 a 20 visitas
  por dia, ou ~2.700 a 10 visitas por dia. Passou do limite, a página mostra "Agenda indisponível
  agora, tente mais tarde" até a meia-noite UTC.
- **Workers Paid (US$ 5/mês, que o Bruno aceitou pagar em 02/11):** 10 milhões de pedidos ao Worker
  por mês (~330 mil por dia) e 1 milhão ao Durable Object; o que passa custa US$ 0,15 por milhão.
  ~3,6 milhões/mês no Durable Object ≈ US$ 0,40 a mais. Total estimado: **~US$ 5,50 por mês** para
  3.000 psicólogas. O tempo ativo dos Durable Objects fica para medir na fase 3.
- **Google e Microsoft:** opção A não faz nenhuma chamada nova à conta dela. O login do paciente faz
  1 troca de código por login (as chaves públicas ficam guardadas em memória). Opção B somaria ~12.000
  chamadas ao Drive por dia, longe do limite.
- **Turnstile:** grátis e sem limite de verificações.

## Modelo de ameaças

| Se vazar | O que a pessoa consegue |
| --- | --- |
| **O banco do servidor** (Durable Objects) | Máscaras (já públicas), cabeçalhos (públicos), números de WhatsApp de agendamento, pacotes **ilegíveis**, e por agenda a lista de códigos HMAC e os horários que cada código travou. Sem o segredo, os códigos não dizem quem é ninguém. **Novo:** fica sabendo que "alguém" é paciente liberado daquela psicóloga e quando ele reservou pela página. |
| **O servidor e o `SERVIDOR_SEGREDO`** | Tudo acima, e quem já conhece o `sub` de uma conta Google/Microsoft de alguém pode testar se essa pessoa é paciente de uma psicóloga. Não abre ficha nenhuma. Pode forjar sessões de login e reservar horários (dano: horários travados à toa; a psicóloga vê e cancela). Mitigação: trocar o segredo invalida todos os códigos (pacientes ligam a conta de novo). |
| **O link da agenda** | Nada além do que a página mostra. Desligar o link derruba só ele. |
| **A conta Google da psicóloga** | Igual a hoje (0018). Nada novo: o servidor não guarda permissão dela. (Na opção B, a permissão `drive.file` guardada não alcança a conta mesmo assim.) |
| **A conta Google/Microsoft do paciente** | Quem a roubar pode reservar e cancelar horários dele naquela agenda e ver os horários que ele travou. Não vê nada da psicóloga nem de outros pacientes. |
| **A chave de publicação Ed25519** (só no banco cifrado dela) | Quem tem o banco dela já tem tudo; nada pior. |
| **Robôs** | Turnstile, campo-isca, limite por endereço, limite de pedidos novos por semana (dela), tamanho máximo. O número do WhatsApp só sai para quem passa por tudo isso. |
| **Página pública com falha (XSS)** | Origem separada (item 1): não alcança o app. Nada é inserido como HTML; CSP sem script de fora além do Turnstile. |
| **Registros do Worker** | Nunca registram corpo de pedido, cookie, `id_token`, CPF, e-mail, nome nem o caminho com códigos. Teste confere. |

## Os 9 pontos que o Bruno decide

1. Servidor guardar a permissão `drive.file`? **Recomendo não**: opção A (guarda temporária cifrada).
2. Conta Microsoft: **com A, igual ao Google.** Com B, um 2º app registrado na Microsoft.
3. Gravação falhou, segue para o WhatsApp? **Sim**, se o pacote ficou guardado em algum lugar. Se nem
   o servidor guardou, a página pede para tentar de novo (o número vem do servidor).
4. Padrão da máscara: **"livres e bloqueios"**, como ele quer; "só livres" opcional.
5. Licença: **página só com licença ativa (o teste conta).** Vencida: a página continua com o
   cabeçalho e "Agendamento on-line indisponível no momento", sem horários e sem pedidos novos; o app
   ainda busca os pedidos já feitos (abrir é grátis, como no 0027).
6. Endereço: **Worker separado `psixia-agenda` no workers.dev agora**, com redirecionamento para sempre
   quando houver domínio. Não divulgar em massa antes do domínio.
7. Ficha V1 = **card "Essencial" do cadastro rápido** (`telas/FormPaciente.tsx`, regras `exigirCpf` e
   `exigirContato` em `banco/pacientes.ts`). Os 4 campos bastam; para menor, **mais 2**: nome do menor
   e data de nascimento dele, e os 4 campos ficam sendo do responsável.
8. Código HMAC no servidor: **sim**; **2** reservas futuras por paciente; cancelar sozinho até **24 h**
   antes.
9. Liberação: **depois que a 1ª sessão acontece** (presença marcada como compareceu), com botão
   "Liberar agora" no paciente para quem ela já conhece.

## Consequências

- Primeira vez que o servidor guarda algo do consultório. Os termos e o aviso de privacidade precisam
  dizer o quê (fase 8, com colchetes para o advogado), e `app/conformidade.ts` ganha a operação nova.
- Mais um Worker para manter; o login do paciente precisa de um projeto do Google e um registro na
  Microsoft novos, que o Bruno cria (5 min cada, com guia).
- O que fica só com imitação nos testes: Google e Microsoft (login do paciente, opção B), Turnstile
  (chave de teste oficial do Cloudflare) e Web Push.
