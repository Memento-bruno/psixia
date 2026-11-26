# ADR 0031: Google Drive, Google Agenda e Outlook sem "entre de novo"

- Data: 2026-11-26
- Estado: Aceita. A parte do Google vale ao publicar; a da Microsoft liga quando o endereço
  `<app>/entrar/microsoft/` estiver cadastrado no Entra (`MICROSOFT_PONTE` = "1" no wrangler.jsonc).

## Contexto
O Bruno (26/11): "esse entre novamente para atualizar outlook e google drive não pode acontecer,
tem que guardar as credenciais". Os logs da ponte do Google (19/11 a 26/11) mostraram 83 trocas de
código do Drive e 2 da Agenda **sem** renovação, e nenhuma renovação recusada. Três causas:

1. **Google sem "consent"**: o Google só manda a renovação quando o login pede `prompt=consent`. O
   app pedia só no primeiro login. Reabrir o app pela conta, o botão "Entrar com Google" da
   Sincronização e o "Entrar no Google Agenda" (religar) voltavam sem renovação. Quando a renovação
   guardada se perdia (as de antes de 18/11 venceram em 7 dias, com o projeto do Google em teste),
   o app entrava num ciclo: login, 1 hora, "entre de novo".
2. **Agenda guardava a renovação tarde**: depois do login da agenda, a renovação só ia para o banco
   quando o acesso da aba vencia (1 hora). O bloqueio de 10 minutos apaga a memória da aba, e com
   ela a renovação.
3. **Microsoft de 24 horas**: o login feito só pelo navegador (endereço cadastrado como "aplicativo de
   página única") recebe uma renovação que vence 24 horas depois do login, sem como esticar.

## Decisão
- O login do Google pede "consent" sempre que **este aparelho** não tem uma renovação daquela conta
  que funcione. O aparelho guarda só uma marca (`psixia.renovacao.<conta>.<uso>` = 1), nunca a
  renovação, que continua só no banco cifrado. A marca sai quando o Google recusa a renovação.
- A agenda grava a renovação no banco logo depois do login.
- **Ponte da Microsoft** no Worker (`/api/microsoft/estado` e `/api/microsoft/token`), igual à do
  Google: o login volta em `<app>/entrar/microsoft/`, cadastrado no Entra como "aplicativos móveis e
  da área de trabalho" (cliente público, sem chave secreta), e o Worker troca o código e renova sem o
  cabeçalho Origin. A Microsoft dá a renovação de app comum: 90 dias, recomeçando a cada uso. Só
  aceita as permissões que o Psixia pede e endereços de volta do próprio site. Nada é guardado no
  Worker; os logs levam só o resultado (e o número AADSTS do erro), nunca tokens.
- A renovação da ponte fica no banco com a marca `ponte:` na frente (só a ponte a renova). As
  renovações antigas, do navegador, continuam renovando direto até vencer.

## Por quê
- Sem servidor que guarde segredo de ninguém: as renovações ficam no banco cifrado (ADR 0018), como
  antes. A ponte só repassa, como a do Google desde 26/10.
- Cliente público em vez de "Web com chave": a chave do Entra vence em no máximo 2 anos e
  quebraria todo mundo no dia; o cliente público não tem o que vencer.
- Plano gratuito do Cloudflare: uma renovação por hora por conta em uso, muito abaixo do limite.

## Consequências
- Ainda pede o login de novo quando a pessoa tira a permissão do Psixia na conta, troca a senha da
  conta Microsoft (ou a conta exige uma verificação nova), fica 90 dias sem abrir o app (Microsoft)
  ou 6 meses (Google), ou faz "Sair e limpar".
- Abrir o app depois do bloqueio continua pedindo a digital (ou a conta, onde não há digital): é a
  chave dos prontuários (ADR 0018), não a conexão.
- Falta o Bruno cadastrar o endereço no Entra (`publicar/microsoft-ponte.md` nos arquivos do
  projeto) e trocar `MICROSOFT_PONTE` para "1".
