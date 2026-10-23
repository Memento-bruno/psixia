# Fase 6: transição e publicação

Objetivo (plano de construção): levar os usuários do PsiEasy antigo para o Psixia pela própria
Store, sem perder dados. Pronto quando a versão `2.0.0.0` está publicada como atualização de
`BrunoFelix.PsiEasy` e a conferência fecha em cada máquina dos usuários do beta.

Em 2026-10-23 o Bruno decidiu que nada vai para a Microsoft Store antes da V1, nem para teste, e
que o projeto não paga serviços. Por isso a fase foi dividida: o que é grátis e não publica nada é
feito agora; domínio, revisão jurídica, verificação do Google, beta e publicação na Store ficam para
quando o Bruno declarar a V1.

## Situação

| Parte do plano | Situação |
|---|---|
| Revisão do código de criptografia e sincronização | Primeira revisão feita, 5 correções (`docs/seguranca/revisao-1.md`). A revisão **independente** fica para antes da V1 |
| Canal de suporte | Mais › Ajuda e suporte, com informações para o suporte sem dado de paciente |
| Migração na primeira abertura, arquivo antigo intacto | O app já importa o `minhaclinica.db` (Fase 1 e 2) sem mexer no arquivo; a primeira tela agora avisa quem vem do PsiEasy antigo |
| Site com política de privacidade e termos | Rascunho em `/sobre/` (`apps/sobre`), com os trechos a preencher entre colchetes, para o advogado revisar |
| Versão 1.0.7 do app antigo (aviso e backup reforçado) | Preparada e testada com banco inventado, **não publicada**: pasta do projeto `psieasy-legado/versao-1.0.7/` |
| Domínio próprio e HTTPS | Para a V1 (o Bruno escolhe e registra) |
| Verificação do app no Google e publicação do registro na Microsoft | Para a V1 (precisa do domínio e da política publicada) |
| Beta num grupo fechado da Store e publicação para todos | Para a V1 (decisão de 2026-10-23) |

## Ajuda e suporte (Mais › Ajuda e suporte)

- Dúvidas comuns: trazer os dados do PsiEasy antigo, senha esquecida, aparelho perdido, onde ficam
  os dados, backup e como instalar no computador, no Android e no iPhone.
- "Falar com o suporte": o app junta versão, navegador, se está instalado, tamanho da tela,
  quantidade de pacientes e sessões, situação da sincronização e espaço usado. Nunca nome, CPF,
  texto clínico, nome do aparelho ou e-mail (teste de tela confere que nenhum nome de paciente
  aparece). Botões para copiar e para abrir um e-mail já preenchido.
- O e-mail do suporte fica em `apps/web/src/app/suporte.ts` (`EMAIL_SUPORTE`). Hoje é
  `psieasy@outlook.com`, a conta do registro na Microsoft; muda num lugar só quando houver domínio.

## Site (`/sobre/`)

- Página do Psixia, política de privacidade e termos de uso, em HTML simples, sem script, com a
  mesma CSP do resto do site e marcados para não aparecer em buscadores (`noindex`).
- A política descreve o que o app realmente faz: dados cifrados no aparelho, a psicóloga como
  controladora (LGPD), sincronização só na pasta do app (`drive.appdata` e
  `Files.ReadWrite.AppFolder`), a declaração de Uso Limitado que o Google exige na verificação,
  Cloudflare como hospedagem, nenhum cookie ou análise de uso.
- Tudo o que depende de decisão ou de advogado está entre colchetes: responsável, CPF ou CNPJ,
  prazos, preço, licença do código, foro.

## Versão 1.0.7 do PsiEasy antigo

Ver `psieasy-legado/versao-1.0.7/LEIA-ME.md` na pasta do projeto: aviso "O PsiEasy vai virar
Psixia" na abertura e backup reforçado (cópia pelo próprio SQLite, conferência de integridade e de
linhas por tabela, recibo com SHA-256). Só vai para a Store junto com a V1.

## O que falta para a V1 (com o Bruno)

1. Escolher e registrar o domínio; trocar endereço, nomes dos logins do Google e da Microsoft e o
   repositório todos juntos (decisão do nome, ADR 0013).
2. Preencher os colchetes da política e dos termos e levar a um advogado.
3. Publicar a política no domínio e pedir a verificação do app no Google.
4. Revisão independente da criptografia e da sincronização (roteiro em
   `docs/seguranca/revisao-1.md`); abrir o código ajuda (decisão 5 do plano).
5. App de Windows (Tauri) com pacote MSIX e a prova 5, junto com a publicação da 1.0.7 e da 2.0.0.0.
