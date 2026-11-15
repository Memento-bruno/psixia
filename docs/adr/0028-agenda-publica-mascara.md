# 0028. Agenda pública "máscara": horários livres, pedido pelo WhatsApp e reserva sozinho depois

- Situação: **aceita** (Bruno aprovou as 9 recomendações em 2026-11-15, com duas condições: tudo no
  plano **gratuito** do Cloudflare, sem nenhum serviço pago novo; e a conta do paciente ligada a uma
  psicóloga nunca impede de ligar a outra)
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

## Decisão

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

**Publicação:** o app guarda o resumo (hash) da última máscara enviada e só publica se mudou. Confere
ao abrir o app, depois de mudar uma sessão e depois de ler as outras agendas (mesmos gatilhos do 0024,
sem relógio fixo), mas fala com o servidor **no máximo uma vez por hora por aparelho**: a mudança só
aparece na hora cheia de qualquer jeito. Transformar um pedido em sessão publica na hora. Cada publicação é assinada com a chave Ed25519 da agenda (privada no banco cifrado, sincroniza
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

Escolha do Bruno (15/11): **guarda temporária cifrada no próprio Worker** (opção A), para Google e Microsoft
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
   **Uma conta, várias psicólogas (pedido do Bruno, 15/11):** a ligação é por agenda, nunca por
   conta. Não existe no servidor nenhuma lista "esta conta pertence à psicóloga X": cada agenda só
   conhece os próprios códigos, e o mesmo paciente tem um código diferente em cada agenda (o sal muda).
   Ter vínculo, liberação, reserva, limite ou revogação numa agenda não muda nada em outra. O paciente
   pode pedir horário, ser liberado e reservar com quantas psicólogas quiser. Teste: a mesma conta
   liberada na agenda A, revogada na B e nova na C; cada uma responde só pelo que é dela.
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

Em suspenso (decisão 5). Quando ligada, cada publicação leva a licença assinada (0027) e o servidor
anota até quando vale.

## Conta dos pedidos para 3.000 psicólogas (plano gratuito)

O Bruno decidiu (15/11) ficar no plano gratuito. Os limites dele valem para **a conta inteira do
Cloudflare** (os dois Workers somados): 100.000 pedidos ao Worker por dia, 100.000 ao Durable Object,
100.000 linhas gravadas e 5 milhões lidas no SQLite dos Durable Objects, 5 GB guardados, 10 ms de
processador por pedido. Turnstile, Workers Rate Limiting e Web Push são grátis.

### Como o desenho economiza

1. **Uma visita = um pedido.** O Worker devolve o HTML já com a prévia (título, descrição, foto) e a
   máscara dentro; JS, CSS e fontes são arquivos estáticos, que não contam. Navegar entre semanas não
   pede nada (a máscara inteira, até 60 dias, tem ~300 bytes).
2. **A máscara fica na memória do Worker até a hora cheia.** Como a mudança só aparece na hora cheia
   (contra quem fica olhando), o Worker pode guardar a máscara já lida até lá; só a primeira visita de
   cada hora em cada instância acorda o Durable Object.
3. **O app fala com o servidor da agenda numa chamada só** ("publicar e buscar"): manda a máscara se
   mudou e recebe os pedidos novos na mesma resposta. No máximo uma vez por hora por aparelho, mais ao
   abrir a tela "Pedidos de horário" (no máximo a cada 10 min) e ao transformar em sessão.
4. **O login do paciente começa no navegador** (o link do Google/Microsoft é montado na página); só
   a volta do login passa pelo Worker.
5. **Contadores em memória**, gravados no SQLite a cada 50 eventos ou na hora cheia, não a cada visita.

### A conta (estimativa realista: 10 visitas por psicóloga por dia)

| O quê | Por psicóloga | Worker (3.000) | Durable Object (3.000) |
| --- | --- | --- | --- |
| Visitas e prévias (com robôs) | 12 | 36.000 | ~8.000 (só a 1ª de cada hora) |
| Publicar e buscar pedidos | 4 | 12.000 | 12.000 |
| Pedidos com ficha | 2 | 6.000 | 6.000 |
| Login do paciente + reservar/cancelar | 2 | 6.000 | 6.000 |
| **Agenda pública** | | **60.000** | **32.000** |
| O que o app já usa hoje (0024) | | ~30.000 | ~5.000 |
| **Total da conta** | | **~90.000 de 100.000** | **~37.000 de 100.000** |

- **Cabe, mas apertado no Worker.** O Durable Object e o SQLite sobram. A média de 20 visitas por dia
  (a conta do rascunho) não caberia; por isso as travas abaixo.
- **Travas para uma psicóloga muito procurada não derrubar as outras:** limite por endereço (Workers
  Rate Limiting: 30 visitas e 5 fichas por minuto) e **teto por agenda: 300 visitas por dia**.
  Passou do teto, a página dela mostra "Muita procura hoje. Tente de novo amanhã." sem acordar o
  Durable Object (o pedido ainda conta, mas é o mais barato possível).
- **O que acontece no limite da conta:** o Cloudflare recusa os pedidos que passam pelo Worker até
  00:00 UTC (21h em Brasília). A página pública mostra o erro do Cloudflare; o app continua abrindo e
  funcionando (os arquivos estáticos não têm limite e os dados estão no aparelho); o que falha é
  renovar o acesso do Google pela ponte (o app já trata como "tente depois") e a agenda pública.
- **Monitor (página de administração, em outra conversa):** o Worker da agenda conta por dia visitas,
  recusas por teto e por limite, publicações, fichas, logins, reservas e cancelamentos, e quantas
  agendas existem. Responde em `/api/agenda/uso` só para a sessão da administração (mesmo cookie do
  0027). Os pedidos totais da conta vêm da API de análise do Cloudflare. O Bruno decide pelo monitor
  quando mudar de plano.
- **Google e Microsoft:** nenhuma chamada nova à conta da psicóloga (opção A). O login do paciente
  faz 1 troca de código por login; as chaves públicas do Google e da Microsoft ficam em memória.
  Ambos grátis, sem cota diária que chegue perto.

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

## As 9 decisões (Bruno, 15/11: "tudo aprovado", sem pagar nada novo)

1. Servidor **não** guarda a permissão `drive.file`: guarda temporária cifrada (opção A). Quando a
   psicóloga abre o app, a ficha vai para o banco dela e dali para o Drive/OneDrive pela
   sincronização.
2. Conta Microsoft: igual ao Google.
3. Gravação falhou: segue para o WhatsApp se o pacote ficou guardado; se nem o servidor guardou, a
   página pede para tentar de novo.
4. Padrão da máscara: "livres e bloqueios"; "só livres" opcional.
5. Página só com licença ativa (o teste conta). **Em suspenso (15/11):** o Bruno pensa em deixar o
   app gratuito com doações. A conferência da licença fica atrás de uma chave (`exigirLicenca`,
   desligada); a página não depende de licença até ele decidir.
6. Worker separado `psixia-agenda` no workers.dev agora; redirecionamento para sempre quando houver
   domínio. Não divulgar em massa antes do domínio.
7. Ficha V1 = card "Essencial" do cadastro rápido (`telas/FormPaciente.tsx`, `exigirCpf` e
   `exigirContato` em `banco/pacientes.ts`). Para menor: os 4 campos são do responsável, mais nome e
   data de nascimento do menor.
8. Código HMAC no servidor; 2 reservas futuras por paciente (em cada agenda); cancelar sozinho até
   24 h antes. Configuráveis pela psicóloga.
9. Liberação depois que a 1ª sessão acontece (presença "compareceu"), com "Liberar agora" no paciente.

## Como ficou nas fases 4 a 6 (15/11)

- **Página** (`servidor/agenda/pagina.ts`): HTML pronto no servidor (prévia no WhatsApp e no
  Instagram sem script), `noindex`, CSP com o hash do estilo, rodapé com 188 (CVV) e 192 (SAMU) e o
  aviso de privacidade da agenda (`publico/_/privacidade.html`, estático, sem script). CSS e JS vão
  dentro do Worker como texto (`entrada.ts`; o envio de "static assets" não passa no ambiente de
  publicação), com cache de 5 min no navegador: 2 pedidos a mais por visita, longe do limite
  gratuito. A resposta fica na memória do isolate até
  a próxima hora cheia (no máximo 10 min); teto de 300 visitas por dia por agenda ("muita procura").
- **Ficha** (`packages/core/src/fichaPedido.ts`, `servidor/agenda/cliente/ficha.ts`): o código com a
  libsodium só carrega ao tocar num horário. O envio repetido é barrado pelo id aleatório do envio
  (o servidor não vê CPF nem horário para comparar). Limites: 5 fichas por minuto por endereço e um
  teto semanal por agenda (padrão 10, o "pedidos novos por semana" dela). O Turnstile já está no
  código, mas só liga quando houver a chave do widget no Worker (`TURNSTILE_CHAVE` e o segredo
  `TURNSTILE_SEGREDO`); até lá valem a isca e os limites.
- **Prazo de guarda** de quem não vira paciente: 6 meses por padrão, 3, 6 ou 12 na agenda pública. O
  prazo vai no texto do consentimento e fica gravado em cada pedido (vale o que a pessoa aceitou);
  a tela avisa 14 dias antes de apagar e o apagamento zera nome, CPF, e-mail e celular.
- **Busca**: o app busca no máximo a cada 10 minutos por aparelho (ao abrir e na tela "Pedidos de
  horário"), confere de novo e manda apagar no servidor o que já guardou.
- **Situações** do pedido: novo, em conversa (ao tocar em "Responder pelo WhatsApp"), virou paciente,
  não converteu e arquivado.
- Ainda não: público de campanha com quem aceitou contato futuro (fica para depois da fase 7).

## Como ficou na fase 7 (15/11): login do paciente e reserva automática

- **Login** (`servidor/agenda/login.ts`): OpenID Connect com `state`, `nonce` e PKCE S256, escopos só
  `openid email profile`. O `id_token` (RS256) é conferido com a chave pública do provedor (cache de
  1 h), mais `aud`, `iss` (na Microsoft, pelo `tid`), `exp`, `iat` e `nonce`. Usa os mesmos clientes
  do Psixia (decisão do Bruno, 15/11; os IDs vão em `LOGIN_GOOGLE_ID`/`LOGIN_MS_ID` no wrangler), com
  um segredo próprio para este Worker (`LOGIN_GOOGLE_SEGREDO`, `LOGIN_MS_SEGREDO`). Sem o segredo, o
  botão daquele provedor não aparece e a agenda segue só com a ficha. O do Google só entra quando o
  projeto sair do modo de teste (antes disso, só testadores conseguiriam entrar). O `nonce` do
  próprio fluxo impede usar um `id_token` emitido para o app da psicóloga.
- **Código da conta**: HMAC-SHA256(`SERVIDOR_SEGREDO`, apelido ‖ provedor ‖ iss ‖ sub). O "sal" é o
  apelido: o mesmo paciente tem um código diferente em cada agenda, então uma psicóloga não descobre
  que ele também é paciente de outra, e ser paciente de uma nunca impede entrar na de outra. Nome e
  e-mail voltam só no fragmento `#entrou=` (não chegam a servidor nenhum) e ficam no
  `sessionStorage` da aba, para preencher a ficha. O cookie de sessão é HMAC, `HttpOnly`, `Secure`,
  `SameSite=Lax`, 30 min, um por agenda.
- **Ligar a conta ao paciente**: a ficha enviada logado leva o código, que o Worker põe pelo cookie
  (o navegador não escolhe). "Cadastrar e agendar" liga a conta ao paciente no banco dela. CPF e
  celular nunca ficam no servidor nem são usados para ligar.
- **Liberação**: automática depois da 1ª sessão com presença (paciente ativo), ou "Liberar agora" na
  ficha (Cadastro). Alta, inativo ou "Revogar" revogam. O app avisa o servidor na própria busca
  assinada (`liberar`/`revogar`), sem pedido extra.
- **Reserva** (ação `reservar` do Durable Object, que é um só por agenda, então a trava é atômica):
  só conta liberada, reserva ligada, horário livre na máscara, dentro da antecedência; no máximo N
  futuras por conta (padrão 2) e 30 por dia por agenda (plano gratuito). O horário reservado já sai
  como "indisponível" para todo mundo na hora. O pacote selado (horário) é conferido pelo app contra
  o que o servidor diz; adulterado não vira sessão.
- **No app** (`banco/reservaAgenda.ts`): a reserva vira sessão com o id da reserva (dois aparelhos
  não duplicam). Se cruzar com outra sessão ou compromisso das outras agendas, entra como conflito
  em "Reservas pela página", com mensagem pronta para combinar outro horário. Cancelamento do
  paciente (até `cancelarHoras` antes, padrão 24 h) manda a sessão para a lixeira só se nada
  aconteceu nela.
- **Página**: "Já é paciente? Entrar com Google/Microsoft"; logado, "Você entrou como…", a regra, e
  "Seus horários" com Cancelar. Depois de reservar: "Horário reservado", link do Google Agenda e .ics
  (gerados no navegador).
- **Aviso à psicóloga**: por enquanto, na próxima busca do app (ao abrir e na tela de pedidos). Web
  Push fica para depois: precisa de chaves VAPID e de o app pedir permissão de notificação.

## Consequências

- Primeira vez que o servidor guarda algo do consultório. Os termos e o aviso de privacidade precisam
  dizer o quê (fase 8, com colchetes para o advogado), e `app/conformidade.ts` ganha a operação nova.
- Mais um Worker para manter (grátis); o login do paciente precisa de um projeto do Google e um
  registro na Microsoft novos, também grátis, que o Bruno cria (5 min cada, com guia).
- Com 3.000 psicólogas a conta fica perto do limite gratuito: o monitor da administração avisa antes.
- O que fica só com imitação nos testes: Google e Microsoft (login do paciente, opção B), Turnstile
  (chave de teste oficial do Cloudflare) e Web Push.
