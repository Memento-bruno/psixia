# Fase 0: provas técnicas

Seis protótipos descartáveis provam que as peças mais arriscadas do PsiEasy 2 funcionam antes de
construir telas. A fase termina quando cada prova deu "funciona" ou teve o plano B registrado num ADR.
Todas usam **dados inventados**; nenhum dado real entra no repositório.

## Situação

| Prova | Onde | No computador (Chromium) | Em aparelho de verdade | ADR |
|---|---|---|---|---|
| 1. Banco cifrado no celular | `spikes/sqlite-opfs` | ✅ passou | ✅ Chrome no Windows (Bruno, 2026-10-20: lista em 6,5 ms, reabriu depois de fechar); ✅ Samsung S26 Ultra (Android); ✅ iPhone 11 (Safari); ⏳ iPhone de novo depois de 2-3 dias sem abrir | [0002](adr/0002-banco-cifrado-no-navegador.md) |
| 2. Ida e volta pelo Drive e OneDrive | ainda não escrita | ⏳ espera as contas do Google e da Microsoft | ⏳ | — |
| 3. PDF no celular | `spikes/typst-pdf` | ✅ passou | ✅ Chrome no Windows (Bruno, 2026-10-20: recibo e declaração certos); ✅ Samsung S26 Ultra; ✅ iPhone 11 | [0003](adr/0003-pdf-com-typst.md) |
| 4. Destravar com digital ou rosto | `spikes/passkey-prf` | ✅ passou (autenticador simulado) | ✅ Samsung S26 Ultra; ✅ iPhone 11; ⏳ Windows Hello | [0005](adr/0005-passkey-com-prf.md) |
| 5. MSIX e atualização na Store | ainda não escrita | — | ⏳ Bruno: grupo fechado no Partner Center | — |
| 6. Biblioteca de sincronização | `spikes/sync` | ✅ passou: camada própria; Evolu descartado | não precisa | [0004](adr/0004-sincronizacao-propria.md) |

## Como rodar

```bash
pnpm install
pnpm lint          # formatação e lint (Biome)
pnpm typecheck     # TypeScript
pnpm test          # testes de unidade e de propriedade (prova 6)
pnpm test:e2e      # provas 1, 3 e 4 no Chromium, perfis computador e celular
pnpm test:site     # monta o site das provas e confere com os cabeçalhos de segurança
```

Para abrir uma prova no navegador durante o desenvolvimento: `pnpm --filter ./spikes/sqlite-opfs dev`.

## O que depende do Bruno

### 1. Publicar as páginas de teste (Cloudflare, grátis)

As provas 1, 3 e 4 precisam de um endereço HTTPS para abrir no celular. O Cloudflare hoje cria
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

O primeiro build da `main` só funciona depois que o PR da Fase 0 for juntado: antes disso a `main`
só tem o README e falha com `No package.json found`. E as prévias de outras branches falham com
"This Worker does not exist" até o primeiro build da `main` dar certo, porque a prévia é uma versão
de um Worker que ainda não existe.

O site só tem dados inventados e pede aos buscadores para não indexar (`noindex`).

### 2. Testar nos aparelhos

Em cada aparelho (iPhone, Android e o PC com Windows), abrir o endereço do passo anterior:

- **Prova 1:** tocar em "Etapa 1". Fechar o navegador de verdade (tirar da lista de apps abertos),
  abrir de novo e tocar em "Etapa 2". Mandar print das duas telas. No iPhone, repetir a Etapa 2
  depois de 2 ou 3 dias sem abrir.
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
4. *Clientes → Criar cliente → Aplicativo da Web*, nome `PsiEasy PWA`. Em "Origens JavaScript
   autorizadas", pôr o endereço do Cloudflare do passo 1 e `http://localhost:5173`.
5. Mandar só o **ID do cliente** (termina em `.apps.googleusercontent.com`). Não precisa mandar a
   chave secreta: o app no navegador não usa.

**Microsoft Entra** (<https://entra.microsoft.com>, entrar com a conta Microsoft do Bruno):

1. *Identidade → Aplicativos → Registros de aplicativo → Novo registro*.
2. Nome `PsiEasy`; tipos de conta: **contas em qualquer diretório organizacional e contas pessoais
   da Microsoft**.
3. URI de redirecionamento: plataforma **Aplicativo de página única (SPA)**, com o endereço do
   Cloudflare do passo 1 e também `http://localhost:5173`.
4. *Permissões de API → Adicionar → Microsoft Graph → Permissões delegadas*: `Files.ReadWrite.AppFolder`.
5. Mandar o **ID do aplicativo (cliente)**.

Os nomes dos menus mudam com frequência nos dois painéis; se algum não bater, mandar um print que
o Claude ajusta o passo a passo.

### 4. Prova 5 (Store)

Fica para quando o build do Tauri estiver pronto. O passo a passo do Partner Center vem junto.
