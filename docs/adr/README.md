# Registros de decisão (ADRs)

Um arquivo curto por decisão importante: o que foi decidido, por quê, e o que fica de fora.
Daqui a dois anos, qualquer pessoa (inclusive o Bruno) entende por que o PsiEasy 2 é como é.

| Nº | Decisão | Situação |
|---|---|---|
| [0001](0001-dados-no-aparelho-e-nuvem-do-psicologo.md) | Dados no aparelho, cópia cifrada na nuvem do próprio psicólogo | Aceita (2026-10-20) |
| [0002](0002-banco-cifrado-no-navegador.md) | Banco no navegador: SQLite3 Multiple Ciphers sobre o OPFS (`opfs-sahpool`) | Aceita; passou no Android e no iPhone |
| [0003](0003-pdf-com-typst.md) | Recibo e declaração em PDF com Typst dentro do navegador | Aceita; passou no Android e no iPhone |
| [0004](0004-sincronizacao-propria.md) | Sincronização própria (HLC + registro de alterações), não Evolu | Aceita |
| [0005](0005-passkey-com-prf.md) | Digital, rosto ou Windows Hello pela passkey com PRF, sempre com a senha de reserva | Aceita; passou no Android, no iPhone e no Windows Hello |
| [0006](0006-banco-novo-e-migrador.md) | Banco do PsiEasy 2 (Drizzle, migrações numeradas) e migrador do banco antigo com relatório de conferência | Aceita com bancos inventados; falta o banco real |
| [0007](0007-visual-clinico-e-design-system.md) | Visual "Clínico" com claro e escuro, tokens no Tailwind v4, ícones Lucide, navegação embaixo no celular e lateral no computador | Aceita (escolha do Bruno em 2026-10-21) |
| [0008](0008-senha-cofre-e-banco-no-app.md) | Senha com Argon2id embrulhando a chave aleatória do banco (envelope), cofre separado, banco cifrado no OPFS dentro de um Web Worker, bloqueio após 10 min | Aceita |
| [0009](0009-motor-da-sincronizacao.md) | Sincronização: gatilhos do SQLite capturam cada campo, chave do consultório embrulhada pela senha, arquivos gravados uma vez na nuvem, aparelho novo começa pelo retrato | Aceita |
| [0010](0010-kit-de-recuperacao-e-senha-do-consultorio.md) | Kit de recuperação de 24 palavras (BIP39) que abre o aparelho e a nuvem; senha e kit trocados viram um cofre novo selado na nuvem e chegam aos outros aparelhos | Substituída por 0018 (2026-10-28) |
| [0011](0011-chave-mestra-do-suporte.md) | Chave mestra do suporte para recuperar dados sem senha e sem kit: feita e retirada a pedido do Bruno | Rejeitada |
| [0012](0012-motor-de-formularios.md) | Motor de formulários: cada tipo de resposta na sua coluna, nada com resposta é apagado, versões em foto, alertas e campos sensíveis por campo | Aceita (2026-10-23) |
| [0013](0013-nome-psixia.md) | O app passa a se chamar Psixia: muda só o nome visível, identificadores internos ficam | Aceita |
| [0014](0014-cor-da-clinica.md) | Cor da clínica: uma cor vira a paleta dos dois temas e dos documentos, com contraste garantido | Aceita |
| [0015](0015-modelos-de-documento.md) | Modelos de documento: texto livre com campos entre chaves, versão guardada em cada documento | Aceita |
| [0016](0016-agenda-google-outlook.md) | Agenda copiada para o Google Agenda e o Outlook, numa agenda só do Psixia, sem dado clínico | Aceita |
| [0018](0018-entrar-pela-conta.md) | Entrar pela conta Google ou Microsoft: chave na pasta do app da conta, sem senha nem kit; digital no dia a dia | Aceita (escolha do Bruno em 2026-10-28) |
| [0020](0020-sessao-online-meet-e-avisos.md) | Sessão online: link do Meet pelo evento do Google Agenda; convite por e-mail só se marcado; WhatsApp só pelo botão (wa.me), nunca automático | Aceita (pedido do Bruno em 2026-10-29) |
| [0021](0021-ia-em-qualquer-navegador.md) | IA da sessão em qualquer navegador: a embutida do Chrome/Edge; nos outros, modelo aberto (Gemma) baixado uma vez e rodando no aparelho pela WebGPU | Substituída em 2026-11-01: só a IA do Chrome/Edge (risco do programa baixado) |
| [0022](0022-questionarios-com-pontuacao.md) | Questionários com pontuação (escalas e inventários): tabelas próprias, foto da estrutura em cada aplicação, cálculo em `@psixia/core`; só um exemplo fictício vem no app; importar de PDF no aparelho | Aceita (pedido do Bruno em 2026-10-31) |
| [0026](0026-envelope-cifrado-paciente-responde-de-casa.md) | Envelope cifrado: o paciente responde de casa por uma página estática; pedido e resposta só no fragmento do link; chave X25519 por pedido, uso único e validade; nada em servidor | Aceita (pedido do Bruno em 2026-11-06) |
| [0027](0027-licenca-mercado-pago-e-autenticador.md) | Licença: teste grátis (dias pela administração), planos de 1, 2 e 3 anos pelo Mercado Pago, licença assinada conferida sem internet, administração escondida com senha e TOTP, código do autenticador opcional no 1º login do dia | Aceita (pedido do Bruno em 2026-11-13) |
| [0028](0028-agenda-publica-mascara.md) | Agenda pública "máscara": só livre ou indisponível sai do aparelho; ficha selada no navegador e guardada cifrada no Worker até o app buscar; WhatsApp com mensagem pronta; reserva automática por código HMAC por agenda depois da 1ª sessão; Worker separado, plano gratuito | Aceita (pedido do Bruno em 2026-11-15) |
| [0029](0029-area-do-paciente.md) | Área do paciente: entra com Google ou Microsoft, escolhe a psicóloga, preenche os pedidos; documentos em PDF no Drive/OneDrive dele e, pela caixa de passagem selada, no banco e no Drive dela, sem o servidor ler; plano gratuito | Aceita (pedido do Bruno em 2026-11-15) |
| [0030](0030-nome-solaf-e-volta.md) | Solaf por um dia (PR #202) e a volta para Psixia: migrações de ida e volta ficam, agenda e pasta "Solaf" voltam a "Psixia", arquivos `.solaf` continuam abrindo | Aceita (Bruno, 2026-11-17) |
| [0031](0031-conexoes-que-duram.md) | Google Drive, Google Agenda e Outlook sem "entre de novo": o Google pede "consent" quando o aparelho não tem renovação, a agenda guarda a renovação já no login, e a ponte da Microsoft no Worker dá a renovação de 90 dias que recomeça a cada uso | Aceita (Bruno, 2026-11-26) |

## Modelo

```md
# NNNN. Título curto

- Situação: proposta | aceita | substituída por NNNN
- Data: AAAA-MM-DD

## Contexto
O problema e as restrições.

## Decisão
O que foi escolhido.

## Por quê
As razões, com a evidência (teste, medição, link).

## Consequências
O que fica mais fácil, o que fica mais difícil, o que ainda falta provar.
```
