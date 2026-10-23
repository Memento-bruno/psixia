# Fase 0: provas técnicas

Seis protótipos descartáveis provam que as peças mais arriscadas do PsiEasy 2 funcionam antes de
construir telas. A fase termina quando cada prova deu "funciona" ou teve o plano B registrado num ADR.
Todas usam **dados inventados**; nenhum dado real entra no repositório.

## Situação

| Prova | Onde | No computador (Chromium) | Em aparelho de verdade | ADR |
|---|---|---|---|---|
| 1. Banco cifrado no celular | `spikes/sqlite-opfs` | ✅ passou | ✅ Chrome no Windows (Bruno, 2026-10-20: lista em 6,5 ms, reabriu depois de fechar); ✅ Samsung S26 Ultra (Android); ✅ iPhone 11 (Safari); repetida e aprovada em todos em 2026-10-20. A repetição no iPhone depois de dias sem abrir saiu da Fase 0 a pedido do Bruno; o risco de o Safari apagar os dados fica coberto pelo app instalado na tela inicial e pela cópia cifrada na nuvem | [0002](adr/0002-banco-cifrado-no-navegador.md) |
| 2. Ida e volta pelo Drive e OneDrive (**aprovada**) | `spikes/nuvem-drive` | ✅ passou contra o Google e a Microsoft simulados (login, gravar, listar, ler, apagar) | ✅ OneDrive no Chrome do PC (Bruno, 2026-10-20: 10 pacotes ida e volta, gravar ~1,1 s e ler ~0,3 s por pacote); ✅ OneDrive no Samsung S26 Ultra (2026-10-21), com o PC e o celular gravando na mesma pasta; ✅ Google Drive no PC e no Samsung S26 Ultra (2026-10-21; o celular leu os pacotes do PC; gravar ~1,9 s e ler ~1,1 s por pacote no celular; ID do cliente `488077956480-vskubo6djb9gi6ek5lcpsmoht99gv0oc.apps.googleusercontent.com`, já gravado na página) | — |
| 3. PDF no celular | `spikes/typst-pdf` | ✅ passou | ✅ Chrome no Windows (Bruno, 2026-10-20: recibo e declaração certos); ✅ Samsung S26 Ultra; ✅ iPhone 11 | [0003](adr/0003-pdf-com-typst.md) |
| 4. Destravar com digital ou rosto | `spikes/passkey-prf` | ✅ passou (autenticador simulado) | ✅ Samsung S26 Ultra; ✅ iPhone 11; ✅ Windows Hello | [0005](adr/0005-passkey-com-prf.md) |
| 5. MSIX e atualização na Store (**adiada**) | ainda não escrita | — | Adiada pelo Bruno (2026-10-23): o app só vai para a Store quando houver uma V1, nem para teste antes disso. A prova roda junto com essa publicação | — |
| 6. Biblioteca de sincronização | `spikes/sync` | ✅ passou: camada própria; Evolu descartado | não precisa | [0004](adr/0004-sincronizacao-propria.md) |

## Como rodar

```bash
pnpm install
pnpm lint          # formatação e lint (Biome)
pnpm typecheck     # TypeScript
pnpm test          # testes de unidade e de propriedade (provas 2 e 6)
pnpm test:e2e      # provas 1, 2, 3 e 4 no Chromium, perfis computador e celular
pnpm test:site     # monta o site das provas e confere com os cabeçalhos de segurança
```

Para abrir uma prova no navegador durante o desenvolvimento: `pnpm --filter ./spikes/sqlite-opfs dev`.

## O que depende do Bruno

### 1. Publicar as páginas de teste (Cloudflare, grátis)

As provas 1 a 4 precisam de um endereço HTTPS para abrir no celular. O Cloudflare hoje cria
**Workers** (antes eram "Pages"); o repositório já tem o `wrangler.jsonc` que diz ao Cloudflare o que
publicar: só os arquivos da pasta `site/`, sem código rodando no servidor.

1. Conta em <https://dash.cloudflare.com/sign-up>, com verificação em duas etapas ligada.
2. **Workers & Pages → Create → Import a repository**, escolher `Memento-bruno/psieasy`.
3. Configurar:
   - Project name: `psieasy-provas` (tem de ser igual ao `name` do `wrangler.jsonc`)
   - Build command: `pnpm install --frozen-lockfile && pnpm build:provas`
   - Deploy command: `npx wrangler deploy`
   - Non-production branch deploy command: `npx wrangler versions upload`
   - Em *Advanced → Build variables*: `NODE_VERSION` = `22` e `PNPM_VERSION` = `10.28.0`
4. O endereço fica `https://psieasy-provas.<sua-conta>.workers.dev` (aparece no topo do Worker).
   O do Bruno é <https://psieasy-provas.brunofelixf.workers.dev>.

O primeiro build da `main` só funciona depois que o PR da Fase 0 for juntado: antes disso a `main`
só tem o README e falha com `No package.json found`. E as prévias de outras branches falham com
"This Worker does not exist" até o primeiro build da `main` dar certo, porque a prévia é uma versão
de um Worker que ainda não existe.

O site só tem dados inventados e pede aos buscadores para não indexar (`noindex`).

### 2. Testar nos aparelhos

Em cada aparelho (iPhone, Android e o PC com Windows), abrir o endereço do passo anterior:

- **Prova 1:** tocar em "Etapa 1". Fechar o navegador de verdade (tirar da lista de apps abertos),
  abrir de novo e tocar em "Etapa 2". Mandar print das duas telas.
- **Prova 2:** depois do passo 3 abaixo. Tocar em "Entrar e testar o Google Drive", entrar com a
  conta Google e aceitar. A página volta sozinha e mostra o resultado. Fazer o mesmo no outro
  aparelho e depois tocar de novo no primeiro: tem de aparecer "Leu e decifrou … pacotes de outros
  aparelhos". Repetir tudo com o OneDrive. No fim, em "Configuração", apagar os pacotes de teste.
- **Prova 3:** com internet, tocar em "Preparar". Pôr em modo avião, gerar recibo e declaração e
  abrir os PDFs. Mandar print dos tempos e dizer se o PDF abriu certo.
- **Prova 4:** tocar em "Criar a chave de acesso" (o aparelho pede digital, rosto ou PIN), depois em
  "Destravar". Mandar print. No Windows, usar o Edge ou o Chrome com o Windows Hello.

Dizer também o modelo e a versão do sistema de cada aparelho (Ajustes → Sobre).

### 3. Contas para a prova 2 (Drive e OneDrive)

**Google Cloud** (<https://console.cloud.google.com>):

1. Criar um projeto chamado `PsiEasy`.
2. *APIs e serviços → Biblioteca*: ativar a **Google Drive API**.
3. *Google Auth Platform* (antiga "Tela de consentimento OAuth"):
   - Branding: nome `PsiEasy`, e-mail de suporte do Bruno.
   - Público-alvo: **Externo**, em modo **Teste**; em "Usuários de teste", adicionar o e-mail do
     Bruno e o da psicóloga.
   - Acesso a dados: adicionar só o escopo `.../auth/drive.appdata` (a pasta oculta do app; o app
     não vê os outros arquivos do Drive).
4. *Clientes → Criar cliente → Aplicativo da Web*, nome `PsiEasy PWA`.
   - Em "Origens JavaScript autorizadas": `https://psieasy-provas.brunofelixf.workers.dev` e
     `http://localhost:5173`.
   - Em "URIs de redirecionamento autorizados": `https://psieasy-provas.brunofelixf.workers.dev/prova-2/`
     e `http://localhost:5173/` (com a barra no fim, exatamente assim).
5. Mandar só o **ID do cliente** (termina em `.apps.googleusercontent.com`). Não precisa mandar a
   chave secreta: o app no navegador não usa.

**Microsoft Entra** (feito pelo Bruno em 2026-10-20; ID do aplicativo `977b9d38-27c7-4a94-95bf-40ed054935f4`,
já gravado na página da prova 2). Conta pessoal (Outlook/Hotmail) não tem diretório próprio: antes é
preciso criar a conta gratuita do Azure em <https://azure.microsoft.com/free> (pede cartão só para
confirmar, não cobra); sem isso o portal dá AADSTS50020. Depois, em <https://portal.azure.com>:

1. *Identidade → Aplicativos → Registros de aplicativo → Novo registro*.
2. Nome `PsiEasy`; tipos de conta: **contas em qualquer diretório organizacional e contas pessoais
   da Microsoft** (com "Somente minha organização" o login dá AADSTS50194).
3. URI de redirecionamento: plataforma **Aplicativo de página única (SPA)**, com
   `https://psieasy-provas.brunofelixf.workers.dev/prova-2/`. Depois de criar, em *Autenticação*,
   acrescentar também `http://localhost:5173/`. Sem esse endereço, ou com ele em "Web", a Microsoft
   responde `invalid_request ... redirect_uri`.
4. *Permissões de API → Adicionar → Microsoft Graph → Permissões delegadas*: `Files.ReadWrite.AppFolder`.
5. Mandar o **ID do aplicativo (cliente)**.

Para testar antes de o Claude pôr os IDs na página, dá para colá-los em "Configuração", na própria
prova 2. Os dois IDs são públicos: aparecem no endereço da tela de login. A chave secreta do Google
não é usada e não deve ser mandada.

Atenção: o "ID do cliente" começa com números. O valor que começa com `GOCSPX` é a chave secreta,
que o app não usa e que não deve ser colada nem mandada a ninguém (com ela o Google responde
`401 invalid_client`).

Enquanto o app do Google estiver em modo **Teste**, só os e-mails cadastrados como usuários de teste
conseguem entrar, e o Google mostra o aviso "o Google não verificou este app". Para a prova basta
tocar em "Continuar". A verificação do Google entra no plano antes da psicóloga usar o app.

Os nomes dos menus mudam com frequência nos dois painéis; se algum não bater, mandar um print que
o Claude ajusta o passo a passo.

### 4. Prova 5 (Store)

Adiada pelo Bruno em 2026-10-23: o app não vai para a Microsoft Store, nem para teste, antes de uma V1.
A prova (instalar a versão antiga, atualizar pela Store e conferir que os dados continuam) roda
junto com essa primeira publicação, com o passo a passo do Partner Center. Com isso a Fase 0 está
encerrada.
