# 0003. Recibo e declaração em PDF com Typst dentro do navegador

- Situação: aceita. Passou no Chromium, no Chrome do Windows, num Samsung S26 Ultra e num iPhone 11, offline, em 2026-10-20
- Data: 2026-10-20
- Prova: `spikes/typst-pdf` (prova 3)

## Contexto

O PsiEasy 1 gera recibo e declaração de comparecimento com o ReportLab (Python). O PsiEasy 2 precisa
gerar os mesmos documentos **no celular e sem internet**, com logo e assinatura da clínica, e depois
deixar o psicólogo personalizar os modelos (Fase 5).

## Decisão

- **Typst** compilado para WebAssembly (`@myriaddreamin/typst.ts` 0.7.0).
- Um modelo `.typ` por documento; os dados entram como JSON por `sys.inputs`, nunca colados no texto
  do modelo (assim um nome com caractere especial não quebra nem injeta nada no documento).
- As fontes (Inter, licença OFL) vão junto com o app. O carregamento padrão do typst.ts, que busca
  fontes num CDN, fica desligado (`disableDefaultFontAssets`).

## Por quê (o que a prova mediu)

Teste automático em `spikes/typst-pdf/tests/prova3.spec.ts`, computador e celular emulado:

- O texto extraído do PDF é **idêntico** ao que o app antigo monta (`financeiro_sessao.py:417` e
  `:443`), com acentos e cedilha; o layout reproduz o molde antigo (borda arredondada, logo, título,
  assinatura, nome, CRP e data).
- Gerado com a rede **desligada**, e o teste confere que nenhum pedido saiu para servidor externo.
- Tempo: ~0,9 s para preparar o gerador na primeira vez; ~400 ms o primeiro PDF; ~15 ms os seguintes.
- PDF de ~24 KB.

## Consequências

- **Tamanho:** o compilador tem 28 MB (10,8 MB compactado). Ele não entra no carregamento inicial:
  baixa na primeira vez que o usuário gera um documento e fica guardado para uso offline.
  O Cloudflare Pages não aceita arquivo acima de 25 MB, então o build publica o `.wasm.gz` e a
  página descompacta no navegador.
- **Segurança:** o código gerado do compilador cria funções a partir de texto (`new Function`), o
  que exige `'unsafe-eval'` na política de segurança (CSP). No app de verdade o Typst vai rodar
  isolado num worker com CSP própria, sem acesso ao banco, recebendo só os dados do documento.
  O resto do app continua sem `'unsafe-eval'`.
- Os problemas de texto do legado (masculino fixo, 50 minutos fixos, recibo sem número) foram
  mantidos de propósito para comparar; a correção é da Fase 2.
- **Falta:** gerar os dois PDFs num celular comum, em modo avião, e medir o tempo de preparo.
  Plano B: gerador mais simples (montar o PDF direto com pdf-lib), sem modelos personalizáveis.
