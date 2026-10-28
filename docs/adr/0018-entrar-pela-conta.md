# 0018. Entrar pela conta Google ou Microsoft, sem senha e sem kit

- Situação: aceita
- Data: 2026-10-28
- Substitui: a senha de 0008 (para abrir o app) e 0010 (senha do consultório e kit de 24 palavras)
- Código: `packages/sync/src/sincronizador.ts`, `apps/web/src/banco/worker.ts`,
  `apps/web/src/nuvem/conta.ts`, `apps/web/src/telas/Conta.tsx`, `apps/web/src/telas/Entrada.tsx`,
  `servidor/ponte.ts`

## Contexto

No iPhone da esposa do Bruno o navegador não guardava a senha, o login da agenda era bloqueado
como janela e, feito "nesta janela", voltava para a tela de cadastro (o Safari separa o que fica
no navegador do que fica no app da tela inicial). As 24 palavras do kit ainda apareciam. O Bruno
pediu para entrar direto com o Google ou o Outlook, que já ligam a agenda.

## Decisão

Escolha do Bruno (28/10, opção "Entrar com Google ou Outlook"):

- Entrar no Psixia é entrar na conta Google ou Microsoft. Um login só pede o Drive/OneDrive (pasta
  do app) e a agenda; a agenda já fica ligada.
- A chave do consultório fica num cofre na pasta do app da conta (`conta` no cofre, versão sem
  senha nem kit). Quem consegue entrar na conta abre os dados. Por isso o app pede para ligar a
  verificação em duas etapas da conta.
- No aparelho, o cofre local guarda a chave embrulhada por um segredo que só a conta destrava
  (o cofre da nuvem). No dia a dia: digital, rosto ou Windows Hello (passkey com PRF, 0005), que
  também abre sem internet. Sem digital, cada abertura pede a conta.
- Login sem janela (Safari, iPhone na tela inicial): o login volta para o site, que deixa o código
  num recado de uma leitura só, por 10 minutos, num Durable Object do Worker (`/api/recado`),
  com a chave do pedido (`state`). O app, ao voltar, busca o recado. O código sozinho não vale nada
  sem o verificador PKCE, que nunca sai do aparelho.
- Aparelho perdido: "Desligar aparelho" marca o aparelho na nuvem; se ele entrar de novo, apaga os
  dados dele e volta para a primeira tela. A chave não é trocada.
- Backup: protegido pela conta (abre com a chave do consultório guardada na conta). Backups
  antigos com senha continuam abrindo com a senha.
- Quem já usava senha: na primeira abertura depois da mudança digita a senha uma última vez e
  entra pela conta da sincronização; o consultório inteiro passa para a conta, sem perder nada.
  Um aparelho novo numa conta com consultório antigo pede a senha antiga uma vez.

## Consequências

- Some a senha a lembrar e o kit a guardar; o risco passa a ser a conta Google/Microsoft. A
  verificação em duas etapas da conta passa a ser essencial.
- Sem internet e sem digital o app não abre. Os três aparelhos de teste têm digital com PRF.
- O Google em modo de teste dá acesso por 7 dias: depois disso o app pede o login de novo. Cada
  pessoa precisa estar na lista de usuários de teste do projeto no Google.
- A chave mestra (0011) continua rejeitada.
