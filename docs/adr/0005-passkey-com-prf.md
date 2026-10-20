# 0005. Digital, rosto ou Windows Hello pela passkey com PRF

- Situação: aceita. Passou no Chromium (autenticador virtual), num Samsung S26 Ultra, num iPhone 11 e no Windows Hello em 2026-10-20
- Data: 2026-10-20
- Prova: `spikes/passkey-prf` (prova 4)

## Contexto

Digitar a senha toda vez que abre o app no celular cansa. O plano quer destravar o cofre de chaves
com a digital, o rosto ou o Windows Hello, sem enfraquecer a cifra.

## Decisão

- Uma **passkey** do aparelho com a extensão **PRF**: o autenticador devolve 32 bytes secretos, sempre
  iguais para o mesmo "sal", e só depois da digital/rosto do dono.
- Desses bytes sai uma chave (HKDF-SHA-256) que embrulha a chave dos dados (AES-GCM). É um embrulho a
  mais, ao lado do embrulho pela senha; a senha continua obrigatória e sempre funciona.
- Onde o aparelho não suporta PRF, o app simplesmente não oferece a opção.

## Por quê (o que a prova mostrou)

`spikes/passkey-prf/tests/prova4.spec.ts`, com o autenticador virtual do Chromium 141:

- Com PRF: cria a passkey, embrulha uma chave aleatória, recarrega a página, destrava e confere que a
  chave voltou idêntica.
- Sem PRF: a página detecta e cai para "só senha".

## Consequências

- **Testado nos aparelhos do Bruno (2026-10-20):** Windows Hello, Samsung S26 Ultra e iPhone 11 criaram
  a passkey e destravaram o cofre. Outros aparelhos podem não ter PRF; o app detecta e oferece só a senha.
- Passkey sincronizada pela conta Google/Apple: se a conta for invadida, a passkey vai junto, mas a
  digital/rosto do aparelho continua exigida. Na Fase 3, avaliar passkey só do aparelho.
