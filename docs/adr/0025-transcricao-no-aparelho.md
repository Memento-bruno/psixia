# 0025. Transcrição da sessão com o reconhecimento de voz do navegador, só no aparelho

- Situação: aceita
- Data: 2026-11-02
- Segue: [0017](0017-ia-do-chrome.md) (só IA que já vem no navegador, desde 01/11)
- Código: `apps/web/src/app/transcricao.ts`, `apps/web/src/telas/Transcricao.tsx`,
  `apps/web/src/banco/transcricao.ts`, migração `0008_transcricao_sessao.sql`

## Contexto

O Bruno pediu (02/11) para transcrever a sessão no registro (também na janelinha destacada da
chamada), com uma opção nas Configurações: gravar a voz do paciente e da psicóloga, ou só do
paciente. O paciente não recebe aviso do app: o Psixia pede à psicóloga que avise.

Regras de sempre: grátis, nada de áudio ou texto clínico saindo do aparelho, e (desde 01/11, ADR
0021 revogada) nenhum programa de terceiros baixado para rodar junto dos dados clínicos.

## Opções vistas

1. **Reconhecimento de voz do navegador, só no aparelho** (Web Speech API com `processLocally`,
   Chrome). Nada a baixar pelo Psixia; o Chrome baixa e guarda o pacote de português dele.
2. **Whisper no navegador** (transformers.js + ONNX, WebGPU/WASM). Funciona em mais navegadores, mas
   é o mesmo caminho que o Bruno tirou em 01/11: pesos de 150 MB a 1 GB baixados do Hugging Face,
   endereços de fora na CSP. Fica como próximo passo, se ele pedir.
3. Transcrição na nuvem (grátis ou paga). O áudio sairia do aparelho. Recusada.

## Decisão

Opção 1. O reconhecedor é sempre ligado com `processLocally = true` (na API antiga,
`mode = 'ondevice-only'`). Se o navegador não tem português no aparelho, o botão não aparece e uma
linha explica onde funciona. Nunca cai para o reconhecimento pela internet.

De quem é a voz (`configuracoes` chave `transcricao.vozes`, sincroniza):
- **as duas**: microfone; na sessão online no computador, microfone + som da chamada (aba do Meet ou
  tela inteira com "Compartilhar áudio"), misturados num `AudioContext`;
- **só o paciente**: na sessão online no computador, só o som da chamada. No presencial e no celular
  não há como separar as vozes: o Psixia avisa antes de começar.

O áudio não é gravado. O texto vai para a coluna nova `sessoes.transcricao` (texto clínico: conflito
de sincronização guarda as duas versões) e o botão "Pôr na evolução" junta ao fim da evolução.

## Consequências

- Firefox, Safari e a maioria dos celulares não transcrevem por enquanto.
- Precisa de teste real no Chrome do Bruno: se o Chrome dele não tiver português no aparelho, o
  botão não aparece.

## Revisão em 2026-11-02 (23h), depois do primeiro teste do Bruno

- **Direto na evolução.** O Bruno pediu que o texto caia direto nas anotações. A caixa "Texto
  transcrito" saiu: cada trecho entra na evolução (um parágrafo novo cada vez que liga), visível
  também na janelinha destacada. A coluna `sessoes.transcricao` fica só para as sessões transcritas
  nessas horas: a tela da sessão mostra "Transcrição guardada à parte" com "Pôr na evolução".
- **Som do computador.** Antes, o som da chamada só era ouvido se "Sessão online" estivesse marcada;
  sem isso, só o microfone, e com fone (ou com o cancelamento de eco do Chrome) a voz do paciente
  não entrava. Agora a psicóloga escolhe ao começar: "Chamada no computador" ou "Só o microfone"
  (vem marcado pelo "Sessão online"). O som sempre passa por um `AudioContext` retomado depois das
  permissões e aparece uma barrinha de volume, para ver se o som está chegando.

## Revisão em 2026-11-02 (23h40): Whisper no aparelho

No teste do Bruno, o som do computador não entrava nem com "Chamada no computador": o
reconhecimento do Chrome ignora a trilha de áudio que o Psixia entrega e escuta só o microfone. O
Bruno escolheu trocar o motor (opção 2 de antes):

- **Whisper small** (`onnx-community/whisper-small`, commit fixo `36050c4…`), rodando pela placa de
  vídeo (WebGPU) num worker (`app/transcricao/whisper.worker.ts`). Codificador em 16 bits (32 sem
  `shader-f16`) e decodificador em 4 bits: uns 320 MB, baixados uma vez e guardados no Cache.
- **O programa vai no app.** `@huggingface/transformers` com versão fixa no package.json, e o motor
  ONNX (`ort-wasm-simd-threaded.asyncify.mjs` + `.wasm`, este compactado porque passa de 25 MB)
  servido pelo próprio Psixia em `assets/transcricao/`. Do Hugging Face vêm só os pesos (dados).
  A CSP do app volta a aceitar `huggingface.co`, `*.huggingface.co` e `*.hf.co` (só conexão).
- **CSP do worker.** O motor ONNX cria funções a partir de texto (embind, `new Function`). Só a
  pasta `assets/transcricao/` recebe `'unsafe-eval'` (`scripts/montar-site-provas.mjs`); o worker não
  vê o banco nem a chave, só recebe áudio e devolve texto.
- **O som.** O que a psicóloga escolhe (chamada e/ou microfone) é misturado, reduzido para 16 kHz e
  cortado nas pausas (`Segmentador`, trechos de 3 a 20 s). Trecho quase sem fala é descartado e
  frases que o Whisper inventa no silêncio ("Obrigado.", "Amara.org") são filtradas.
- **Sem placa de vídeo** (celular, navegador sem WebGPU) continua o reconhecimento do navegador, só
  com o microfone; a opção "Chamada no computador" não aparece.

## Revisão 3 (03/11): tela inteira por padrão

A pedido do Bruno, o pedido de compartilhamento já abre com a tela inteira pré-escolhida
(`displaySurface: 'monitor'`, `systemAudio: 'include'`, `windowAudio: 'system'`), para pegar o som de
qualquer programa da chamada sem escolher aplicativo. O navegador não deixa pular a janela de
escolha nem marcar o áudio por conta própria: isso fica com a psicóloga. O áudio é obrigatório: sem
trilha de som a transcrição não começa e o Psixia pede para compartilhar de novo com "Compartilhar
áudio do sistema" ligado.
