# Revisão da criptografia e da sincronização (1ª, Fase 6)

Data: 2026-10-23. Feita pelo Claude, que também escreveu o código. **Não é a revisão
independente** que o plano pede antes da V1: é a preparação dela. Serve para duas coisas:
corrigir o que dá para corrigir já e deixar para quem revisar de fora um mapa do que olhar.

## O que foi lido

| Parte | Arquivos |
|---|---|
| Cofre de chaves, kit, digital, backup | `packages/crypto/src/*.ts` |
| Sincronização (relógio, registro, pacotes, nuvem, ciclo) | `packages/sync/src/*.ts` |
| Onde o app usa as chaves | `apps/web/src/banco/worker.ts`, `apps/web/src/app/passkey.ts`, `apps/web/src/nuvem/conta.ts` |
| Cabeçalhos do site (CSP e afins) | `scripts/montar-site-provas.mjs`, `apps/web/vite.config.ts` |

## Contra quem o app se protege

| Quem | O que consegue | O que o app garante |
|---|---|---|
| Quem pega o aparelho bloqueado | Copiar os arquivos do navegador | Banco cifrado (SQLite3MC, ChaCha20-Poly1305); a chave só sai do cofre com a senha (Argon2id, 64 MiB, 3 passadas), o kit ou a digital |
| Google, Microsoft ou quem invadir a conta da nuvem | Ler e mexer na pasta do app | Tudo cifrado com XChaCha20-Poly1305 e o caminho como dado associado; trocar, mexer ou mudar de lugar um arquivo faz a abertura falhar. O cofre vai aberto, mas selado com a chave da sincronização |
| O Bruno ou o Cloudflare | Mudar o site | **Não protegido**: quem publica o código pode publicar um código que leia a senha. É o limite de todo app web; o app de Windows (Tauri) e o código aberto reduzem esse risco |
| Aparelho perdido que foi desligado | Continuar gravando na nuvem | Chave nova para os outros aparelhos; o que ele gravar, com o nome dele ou de outro, é ignorado. Veja o item 5 abaixo |

## O que foi corrigido nesta revisão

1. **Senha conferida sempre ao desbloquear.** Com o banco já aberto na mesma aba, o pedido de
   desbloqueio respondia "aberto" sem conferir a senha (`banco ??= …`). Nenhuma tela chamava isso
   com o banco aberto, mas a regra agora vale no próprio worker. O mesmo para a digital.
2. **Parâmetros do Argon2id limitados.** O cofre que vem da nuvem diz quanta memória o Argon2id
   usa. Um cofre mexido com 4 GiB derrubaria o navegador antes de conferir a senha. Agora o app
   só aceita de 1 a 10 passadas e de 8 a 256 MiB.
3. **Contador do relógio híbrido.** O carimbo tem 6 dígitos de contador. Com um aparelho de
   relógio muito adiantado, o contador sobe a cada alteração e, passando de 999.999, o texto do
   carimbo sairia da ordem e uma alteração nova perderia para uma velha. Agora o carimbo anda 1 ms.
4. **Senha fácil de adivinhar recusada.** Quem copia a pasta da nuvem pode testar senhas no
   próprio computador, sem limite. O Argon2id deixa cada tentativa lenta, mas uma data de
   nascimento (8 números = cerca de 36 mil datas possíveis) cai em minutos. Senhas novas agora
   recusam: só números com menos de 12 dígitos, caracteres repetidos, sequências de teclado ou do
   alfabeto e as palavras mais tentadas ("senha", "psicologa", "psixia"…) com números em volta. A
   senha que já existe continua abrindo.
5. **Aparelho desligado não se passa mais por outro.** Todos os aparelhos usam a mesma chave da
   sincronização e o nome do arquivo diz de quem é o pacote. Antes, depois de desligar um aparelho,
   os outros continuavam aceitando pacotes da chave antiga, e quem estivesse com o aparelho perdido
   **e soubesse a senha** podia gravar com ela em nome de outro aparelho. Agora cada aparelho só
   aceita pacotes da chave em uso. Para nada se perder, quem troca de chave manda de novo, com a
   chave nova, tudo o que já tinha mandado, e volta a ler a nuvem do começo (só a chave nova); as
   repetidas são ignoradas. Fica uma janela pequena: um aparelho que ainda não sincronizou depois
   do desligamento aceita a chave antiga até a próxima rodada. Fechar essa janela exige assinatura
   por aparelho (Ed25519), proposta para a revisão independente.

Cada item tem teste (`packages/crypto/tests/cofre.test.ts`, `regras.test.ts`,
`packages/sync/tests/hlc.test.ts`, `packages/sync/tests/desligar.test.ts`,
`apps/web/tests/app.spec.ts`). O teste do item 5 grava um pacote forjado e confere que ele não
entra, e que a alteração verdadeira que estava no meio do caminho chega.

## O que ficou para antes da V1

6. **Quem invade a conta da nuvem pode travar a sincronização.** Um arquivo de cofre falso com data
   no futuro faz os aparelhos acharem que foram desligados e impede um aparelho novo de entrar. Não
   lê nem altera dado nenhum (não passa no selo nem na senha), mas para tudo até alguém apagar o
   arquivo. Hoje o aparelho não tem como distinguir esse arquivo falso de um desligamento de
   verdade; com a assinatura por aparelho (item 5), o cofre novo passa a ser assinado por um
   aparelho conhecido e o falso é ignorado com um aviso.
7. **A digital fica presa ao endereço do site.** A chave de acesso (passkey) vale para o domínio
   em que foi criada. Quando o endereço mudar para o domínio definitivo, cada aparelho liga a
   digital de novo (a senha continua valendo). Já registrado na decisão do nome (ADR 0013).
8. **Apagar chaves da memória é melhor esforço.** O JavaScript pode copiar bytes sem avisar; o app
   zera o que pode (`esquecer`). Normal para app web; registrado para o revisor.

## Roteiro para a revisão independente

Quem revisar de fora deve receber este arquivo, os ADRs 0002, 0004, 0005, 0008, 0009, 0010 e 0026
(envelope cifrado, desde 06/11) e o código acima. Perguntas que valem a revisão:

- O formato do cofre, do backup (`PSIEASY-BACKUP`) e dos pacotes resiste a troca, corte e
  reordenação de bytes? (Os testes cobrem os casos óbvios; falta olhar de quem ataca.)
- A rotação de chave ao desligar um aparelho fecha mesmo o acesso aos pacotes novos? Vale a pena
  a assinatura por aparelho para fechar a janela que sobra no item 5?
- O kit de recuperação (BIP39 em português, 256 bits, BLAKE2b com contexto) está bem derivado?
- A regra de conflito de texto clínico nunca perde uma versão, mesmo com relógios errados?
- O uso do SQLite3MC (cifra `chacha20`, chave por `PRAGMA hexkey`) está correto?
- Envelope cifrado (ADR 0026, `packages/crypto/src/envelope.ts`, `apps/web/src/banco/envelope.ts`,
  `apps/web/src/responder/`): a página do paciente no mesmo endereço do app está bem isolada? Vale
  autenticar o pedido (hoje o link é a credencial) ou servir a página de um subdomínio próprio?

Opções sem custo: abrir o código (pelo menos `packages/crypto` e `packages/sync`, decisão 5 do
plano) e pedir revisão em comunidades de segurança; com custo, uma auditoria contratada antes da
publicação na Store.
