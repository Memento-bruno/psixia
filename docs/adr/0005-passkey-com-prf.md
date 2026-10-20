# 0005. Digital, rosto ou Windows Hello pela passkey com PRF

- Situação: aceita. Passou no Chromium (autenticador virtual), num Samsung S26 Ultra e num iPhone 11 em 2026-10-20. Falta o Windows Hello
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

- **Falta o principal:** testar no Windows Hello, num Android e num iPhone. O suporte a PRF depende
  do sistema e do gerenciador de senhas (a confirmar em cada um).
- Passkey sincronizada pela conta Google/Apple: se a conta for invadida, a passkey vai junto, mas a
  digital/rosto do aparelho continua exigida. Na Fase 3, avaliar passkey só do aparelho.
