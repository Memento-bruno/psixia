# 0021. IA da sessão em qualquer navegador: modelo aberto que roda no aparelho

- Situação: substituída em 2026-11-01 (voltou a valer só a [0017](0017-ia-do-chrome.md))
- Data: 2026-10-30
- Revê: [0017](0017-ia-do-chrome.md) (a IA do Chrome continua; esta decisão acrescenta os outros
  navegadores)
- Código: `apps/web/src/app/ia.ts`, `apps/web/src/app/ia-local.ts`, `apps/web/src/telas/IA.tsx`

## Contexto

O Bruno pediu (30/10) que a IA do registro da sessão funcione em vários navegadores, não só no
Chrome do computador. Continuam valendo as regras da 0017: só serviço gratuito e o texto clínico
nunca sai do aparelho (CFP e LGPD). IA na nuvem está fora.

## Opções vistas

1. **Só a IA embutida dos navegadores (Prompt API).** Hoje existe no Chrome do computador (Gemini
   Nano) e no Edge (Phi). Firefox, Safari, iPhone e Chrome do celular não têm. Não resolve.
2. **Modelo aberto que o Psixia baixa e roda pela placa de vídeo (WebGPU, biblioteca WebLLM).**
   Funciona no Chrome e Edge (computador e Android), Safari 26 (Mac, iPhone, iPad) e Firefox novo
   no Windows e Mac. Custa um download único de 700 MB a 1,6 GB e pede uma placa razoável.
3. **Modelo rodando só no processador (WebAssembly, sem WebGPU).** Funciona em quase tudo, mas um
   modelo que escreva bem português leva minutos por resposta. Lento demais para o consultório.
4. **IA na nuvem (grátis).** O texto sairia do aparelho. Recusada.

## Decisão

Opção 2, como segunda porta, sem tirar a primeira:

1. Se o navegador tem a IA embutida (Chrome, Edge), usa ela: nada a baixar.
2. Senão, se tem WebGPU, o Psixia usa um modelo aberto, gratuito e bom em português:
   - computador: **Gemma 2 (2B)**, uns 1,4 GB (1,6 GB em placas sem números de 16 bits);
   - celular e tablet: **Gemma 3 (1B)**, uns 700 MB (sem 16 bits: Llama 3.2 1B, uns 900 MB).
3. Sem nenhum dos dois, a linha "IA: não disponível neste navegador" explica onde funciona.

O download só começa quando a psicóloga toca num botão de IA, com aviso do tamanho antes. O modelo
fica guardado no navegador (Cache) e depois funciona sem internet. A biblioteca (6 MB) só é baixada
nesse primeiro uso; não entra no pacote que todos baixam ao abrir o app.

### O que sai do aparelho

Só **downloads de arquivos públicos**: os pesos do modelo vêm do Hugging Face (huggingface.co e os
servidores dele em *.hf.co) e o programa do modelo vem do GitHub (raw.githubusercontent.com). A
política de segurança da página (CSP `connect-src`) passa a aceitar esses três endereços, e mais
nenhum. A conversa com o modelo (instrução e texto do registro) acontece toda dentro do navegador.

## Consequências

- O iPhone 11 (4 GB de memória) fica no limite: o modelo de 1B deve rodar, mas devagar, e o Safari
  pode fechar a aba se faltar memória. Precisa de teste real.
- A qualidade dos modelos pequenos é parecida com a do Gemini Nano: continua tudo como sugestão, a
  conferir, e "Usar este texto" segue obrigatório.
- Se o Hugging Face ou o GitHub mudarem os endereços, quem ainda não baixou o modelo fica sem IA até
  atualizarmos a biblioteca. Quem já baixou não é afetado.
- Hospedar o modelo no nosso próprio Cloudflare não cabe no plano grátis (arquivos acima de 25 MB),
  por isso fica no Hugging Face.

## Revogada em 2026-11-01

No mapa de brechas de segurança (01/11), o modelo baixado apareceu como risco: a biblioteca WebLLM
baixava um programa compilado (WebAssembly) do GitHub, pela versão mais nova do repositório, sem
conferência, e ele rodava dentro do Psixia junto do texto clínico. O Bruno escolheu deixar só a IA
embutida do Chrome e do Edge. Saíram `ia-local.ts`, a dependência `@mlc-ai/web-llm` e os endereços
do Hugging Face e do GitHub na CSP. Firefox, Safari e celulares ficam sem IA e mostram a linha
"IA: não disponível neste navegador".
