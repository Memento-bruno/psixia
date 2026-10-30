# 0017. IA no registro da sessão: só a do Chrome, no próprio computador

- Situação: aceita; ampliada pela [0021](0021-ia-em-qualquer-navegador.md) (outros navegadores)
- Data: 2026-10-23
- Código: `apps/web/src/app/ia.ts`, `apps/web/src/telas/IA.tsx`

## Contexto

O Bruno pediu IA gratuita para melhorar o registro da sessão. O registro é dado clínico sigiloso
(Código de Ética do CFP e LGPD) e o Psixia cifra tudo antes de sair do aparelho. As IAs grátis na
nuvem recebem o texto do paciente e, no plano grátis, podem usá-lo para treinar o modelo.

## Decisão

Escolha do Bruno (23/10): usar só a IA que vem dentro do Google Chrome do computador (Gemini Nano,
pela Prompt API, `LanguageModel`). Ela roda no próprio PC; o texto nunca vai para a internet, sem
conta nem custo. Na primeira vez o Chrome baixa o modelo (uns 2 GB).

- No registro da sessão: **Organizar com IA** (anotações soltas viram um registro claro) e
  **Corrigir português**. A resposta aparece como sugestão; só entra no registro com "Usar este
  texto", e "Desfazer" volta ao que estava.
- Na ficha: **Resumir as últimas sessões** e **Revisar o plano com IA**. É só leitura: não fica
  salvo.
- As instruções mandam usar só o que está escrito e nunca inventar fatos, falas ou diagnósticos.
- Onde a API não existe (celular, iPhone, outros navegadores) ou não responde em 3 s, os botões não
  aparecem; uma linha que abre explica como ligar no Chrome do computador.

## Consequências

- Não funciona no celular. Se um dia o Chrome do Android trouxer a mesma API, passa a funcionar sem
  mudar nada.
- A qualidade depende do modelo pequeno do Chrome; por isso tudo é sugestão a conferir.
- Nenhuma IA na nuvem sem nova decisão do Bruno.
