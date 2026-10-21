# Fase 3: segurança e sincronização

A Fase 3 liga o computador ao celular pela nuvem do psicólogo (Google Drive ou OneDrive), sempre
cifrado. Ela termina quando dois aparelhos editando sem internet se acertam sozinhos depois, tanto no
teste automático quanto no uso real.

## Situação

| Entrega | Onde | Situação |
|---|---|---|
| Motor da sincronização: captura por gatilhos, registro campo a campo com HLC, texto clínico com as duas versões num conflito, pacotes e retratos cifrados, aparelho novo pelo retrato | `packages/sync`, [ADR 0009](adr/0009-motor-da-sincronizacao.md) | ✅ com nuvem simulada |
| Simulação de 2 e 3 aparelhos offline; pacote adulterado ou trocado de lugar recusado | `packages/sync/tests` | ✅ |
| No app: Mais › Sincronização (ligar, situação, aparelhos, sincronizar agora, desligar), login do Google/Microsoft numa janela (`/app/entrar/`), sincronização a cada minuto e ao voltar a internet, tela de textos em conflito, aparelho novo entra pelo consultório na primeira tela | `apps/web/src/telas/Sincronizacao.tsx`, `apps/web/src/app/sincronia.tsx`, `apps/web/src/nuvem/conta.ts` | ✅ testado com nuvem simulada (PC + celular); falta o endereço `/app/entrar/` cadastrado no Google e na Microsoft |
| Kit de recuperação (24 palavras e QR em PDF, obrigatório ao criar a senha), "Esqueci a senha" na tela de bloqueio, Mais › Segurança (kit e troca de senha), senha nova chegando aos outros aparelhos, aparelho novo entrando pelo kit | `packages/crypto/src/kit.ts`, `apps/web/src/telas/Kit.tsx`, [ADR 0010](adr/0010-kit-de-recuperacao-e-senha-do-consultorio.md) | ✅ testado com nuvem simulada |
| Digital, rosto ou Windows Hello: ligar em Mais › Segurança, botão na tela de bloqueio; aparelho sem PRF fica só com a senha | `apps/web/src/app/passkey.ts`, `apps/web/src/telas/Biometria.tsx`, [ADR 0005](adr/0005-passkey-com-prf.md) | ✅ com autenticador virtual (PC e celular) |
| Desligar um aparelho perdido: chave nova do consultório selada para quem fica, cofre e retrato novos, o que o perdido mandar depois é ignorado, kit precisa ser refeito | `Sincronizador.desligarAparelho`, `packages/sync/tests/desligar.test.ts`, Mais › Sincronização | ✅ testado com nuvem simulada |
| Chave mestra do suporte (decisão do Bruno): cópia da chave dos dados selada para a chave do suporte, pedido de recuperação sem dados de pacientes na tela de bloqueio e na restauração de backup, resposta com senha provisória, ferramenta `/app/mestra/` para gerar a chave e responder, opção de desligar em Mais › Segurança | `packages/crypto/src/mestra.ts`, `apps/web/src/telas/Suporte.tsx`, [ADR 0011](adr/0011-chave-mestra-do-suporte.md) | ✅ com chave de teste (PC e celular); falta o Bruno gerar a chave de verdade |
| Atalho do QR para parear | | Fica para depois: entrar pela conta da nuvem com a senha já pareia, e ler um QR exigiria a câmera e um leitor que o iPhone não tem no navegador |
| Teste real: PC e celular editando sem internet | Bruno e a psicóloga | A fazer |

## Volume (2026-10-21)

Banco antigo inventado com 750 pacientes e cerca de 2.500 sessões, importado no app:

| Passo | Tempo |
|---|---|
| Ligar a sincronização no PC (senha, retrato de ~2 MB cifrado e enviado) | 5,9 s, uma vez |
| Celular (Pixel 7 simulado, processador 4x mais lento) entra no consultório | 9,2 s, uma vez |
| Rodada normal de sincronização, celular e PC | 0,2 s |

## Como rodar

```bash
pnpm --filter @psieasy/sync test   # inclui 100 cenários aleatórios com três aparelhos
```

## Login da nuvem

O login abre numa janela (o app não recarrega e não pede a senha de novo). A janela volta para
`/app/entrar/`, troca o código pelo acesso (Microsoft) e devolve o acesso à aba do app por um
`BroadcastChannel` (o isolamento COOP do site impede usar `window.opener`). Onde a janela não abre
(app instalado no iPhone), há "Entrar nesta janela": a página vai ao login e volta, e o app pede a
senha do PsiEasy de novo. O acesso vale cerca de 1 hora (Microsoft renova sozinho por 24 horas) e
fica só na aba. Quando vence, a tela da sincronização mostra "Entrar de novo".

O endereço `https://psieasy-provas.brunofelixf.workers.dev/app/entrar/` precisa estar cadastrado no
cliente OAuth do Google e no registro do Entra (aplicativo de página única).
