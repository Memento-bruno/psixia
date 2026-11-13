# 0027. Licença com teste grátis, Mercado Pago, administração e código do autenticador

- Situação: aceita
- Data: 2026-11-13
- Código: `servidor/licencas.ts`, `servidor/rotasLicenca.ts`, `servidor/admin.ts`,
  `servidor/totp.ts`, `apps/web/src/app/licenca.ts`, `apps/web/src/app/licencaAssinada.ts`,
  `apps/web/src/telas/Licenca.tsx`, `apps/web/src/telas/DoisFatores.tsx`

## Contexto

Proposta A do checklist de lançamento, aprovada pelo Bruno em 13/11, com o preço novo: teste grátis
para todos (2 meses), depois só com pagamento adiantado: 1 ano R$ 100, 2 anos R$ 150, 3 anos R$ 200.
Ele pediu também uma página de administração invisível (fora dos buscadores, com senha e código do
Google Authenticator) para mudar o tempo do teste e liberar licenças grátis, e o código do
autenticador como camada opcional para todas as psicólogas (Google Authenticator para conta Google,
Microsoft Authenticator para Outlook), pedido só no primeiro login do dia.

## Decisão

- Um Durable Object com SQLite (`Licencas`, um só) guarda e-mail, primeiro/último acesso, até quando
  vale a licença paga ou grátis, as compras e, de quem ligar, o segredo do autenticador cifrado
  (AES-GCM com chave derivada de `SERVIDOR_SEGREDO`). Não é D1 porque o token do Cloudflare desta
  conta não tem permissão de D1, e o Durable Object com SQLite cabe no plano gratuito.
- Quem é a pessoa: o Worker lê o e-mail com o acesso que ela já deu ao Psixia, sem permissão nova
  (Google: id da agenda principal ou "sobre" do Drive; Microsoft: dono da agenda ou do OneDrive).
- O teste conta do primeiro acesso; os dias vêm da administração e valem para todos. Comprar soma os
  anos a partir do fim atual (ninguém perde dias). Estorno tira os anos.
- Licença assinada (ECDSA P-256; privada só no Worker, `LICENCA_CHAVE`; pública no app), conferida
  sem internet e guardada no navegador. Licença vencida barra só `criarPaciente`, `criarSessao`,
  `criarPacote` e `importarPlanilhaPacientes` (em `banco/cliente.ts`, antes do banco); abrir, editar,
  imprimir e exportar continuam. Sem licença nenhuma (servidor fora do ar, testes), nada é barrado.
- Mercado Pago Checkout Pro: o Worker cria a preferência (`external_reference` = id da compra) e o
  aviso (`/api/pagamento/aviso`, assinatura `x-signature` conferida) só serve de gatilho: o pagamento
  é sempre relido na API deles. Ao abrir, o app também confere compras sem resposta (aviso perdido).
- Administração em `/api/admin/<ADMIN_CAMINHO>/`: endereço errado responde 404 como qualquer outro;
  `X-Robots-Tag: noindex`, CSP sem nada externo, `Referrer-Policy: no-referrer`. Entra com
  `ADMIN_SENHA` + código TOTP (cadastrado no 1º acesso, com 8 códigos de reserva); 5 erros travam 15
  min; sessão de 2 h em cookie HttpOnly/SameSite=Strict assinado (trocar a senha derruba). Celular
  perdido sem reserva: `ADMIN_2FA_NOVO=1` permite cadastrar de novo.
- Código do autenticador da psicóloga: pedido ao abrir pela conta (aparelho novo ou bloqueio sem
  digital), uma vez por dia por aparelho; digital/rosto abrem direto. O servidor confere (passo de 30
  s, sem repetir código, 5 erros = 15 min, 8 códigos de reserva).

## Por quê

- Licença offline e assinada: se o servidor sair do ar, quem pagou não perde nada.
- Reler o pagamento na API impede que um aviso forjado libere licença.
- O autenticador é uma trava do app, não da criptografia: a chave dos dados continua na pasta do app
  da conta (ADR 0018, risco aceito pelo Bruno). Barra quem abre o Psixia com a conta dela (sessão do
  Google esquecida aberta, computador emprestado), não quem programe contra a conta por fora.

## Consequências

- Segredos no Cloudflare: `LICENCA_CHAVE` e `SERVIDOR_SEGREDO` (postos pelo Claude, nunca vistos);
  `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `ADMIN_CAMINHO`, `ADMIN_SENHA` (postos pelo Bruno).
  `MP_TESTE` = "1" em `wrangler.jsonc` até as credenciais de produção.
- Trocar `LICENCA_CHAVE` exige trocar a chave pública do app junto (as licenças guardadas deixam de
  valer até o app pedir uma nova, o que acontece sozinho ao abrir).
- Ao mudar de domínio: trocar a URL do aviso no Mercado Pago.
