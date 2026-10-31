# 0009. Motor da sincronização: gatilhos no banco, chave do consultório e retrato

- Situação: aceita
- Data: 2026-10-21
- Código: `packages/sync`, `packages/crypto/src/caixa.ts`

## Contexto

A Fase 3 liga o computador ao celular pela pasta do app no Google Drive ou no OneDrive (ADR 0001),
com a camada própria decidida no ADR 0004. Faltava decidir como cada gravação do app entra no
registro, como um aparelho novo começa e onde mora a chave que cifra o que vai à nuvem.

## Decisão

1. **Captura por gatilhos do SQLite.** Toda tabela com dados do consultório ganha um gatilho de
   INSERT e um de UPDATE que gravam (tabela, linha, campo, valor) em `alteracoes_fila`. Depois de cada
   pedido, o app carimba a fila com o HLC e a passa para `alteracoes`, anotando as versões vivas do
   campo ("bases"). Nenhuma tela precisa lembrar de registrar nada. Os gatilhos são refeitos a cada
   abertura a partir das colunas reais, então uma coluna nova já sai sincronizando.
2. **O que não sincroniza:** rascunhos, a data do último backup e o estado do próprio aparelho
   (`sync_local`: identidade, chaves, até onde leu). A importação do app antigo e os dados de exemplo
   rodam com a captura pausada (milhares de linhas de uma vez). Desde 31/10 o que entrou assim
   ganha registro depois (`registrarOQueFalta`, uma vez por aparelho e de novo a cada importação),
   com um carimbo fixo de hora zero que é o mesmo em todos os aparelhos: chega também a quem já
   estava no consultório (antes só ia no retrato, e o celular já ligado nunca recebia), perde para
   qualquer edição de verdade e nunca vira conflito.
3. **Linhas identificadas pela chave natural quando duas pessoas podem criá-las offline:** uma
   configuração é a mesma pela `chave`, e a resposta de um campo do prontuário pelo par
   (resposta, campo), não pelo `id`.
4. **Texto clínico** (evolução, objetivo e observações da sessão; respostas de texto da anamnese e do
   histórico): duas versões escritas sem ver uma à outra ficam as duas; a linha mostra a mais recente
   e a tela de conflitos mostra as duas. A versão final da psicóloga substitui todas as vivas, mesmo
   que seja igual a uma delas.
5. **Chave do consultório:** 32 bytes aleatórios, iguais em todos os aparelhos, guardados dentro do
   banco cifrado de cada um. Na nuvem só vão embrulhados pela senha (Argon2id, o mesmo cofre do ADR
   0008). Cada aparelho tem ainda um par de chaves X25519 para receber uma chave nova selada só para
   ele quando um aparelho perdido for desligado.
6. **Arquivos na nuvem, gravados uma vez e nunca reescritos**, cada aparelho só nos seus:
   `v1/cofres/<chave>/<ms>.json`, `v1/chaves/<chave>/<aparelho>.bin`,
   `v1/retratos/<chave>/<carimbo>.bin`, `v1/alteracoes/<aparelho>/<nº>-<chave>.bin`. Pacotes e
   retratos vão em gzip e XChaCha20-Poly1305, com o caminho como dado associado.
7. **Aparelho novo começa pelo retrato**: o banco inteiro (sem `sync_local`), com até onde ele já leu
   de cada aparelho. Depois lê só os pacotes posteriores. Um retrato novo sai quando o último tem mais
   de 3 dias.
8. **Ao aplicar o que veio de fora**, as chaves estrangeiras ficam desligadas só durante a transação
   (uma sessão pode chegar antes do paciente, vinda de outro aparelho) e uma linha incompleta espera o
   resto chegar. Os números dos pacotes são reservados antes do envio: uma queda deixa um número sem
   uso, e quem lê ignora alterações repetidas.

## Por quê

- Gatilhos pegam qualquer gravação, inclusive as que vierem nas próximas fases, sem depender de
  disciplina de cada tela.
- Arquivos gravados uma vez e um dono por pasta dispensam qualquer trava na nuvem.
- A chave do consultório separada da chave do banco local permite trocar a do consultório (aparelho
  perdido) sem recifrar os bancos dos aparelhos que continuam.

## O que os testes provam (`packages/sync/tests`)

- PC cria o consultório, celular entra com a senha e recebe tudo pelo retrato; senha errada não entra.
- Campos diferentes editados offline se juntam; texto clínico fica com as duas versões até a versão
  final, que tira o conflito nos dois aparelhos.
- Relógio 2 horas atrasado não faz perder a edição de quem viu e editou depois.
- Nenhum nome, e-mail ou texto clínico aparece nos bytes da nuvem; pacote adulterado ou trocado de
  lugar é recusado e nada dele entra.
- Conexão que cai no meio do envio: tudo vai na rodada seguinte, sem perder nem duplicar.
- **Simulação aleatória (fast-check, 100 cenários)**: três aparelhos, um deles entrando no meio pelo
  retrato, relógios desencontrados, quedas de conexão, lixeira e restauração. Em todos, os três
  terminam idênticos e toda versão de texto clínico está viva ou foi substituída por quem a viu.

## Limites conhecidos

- Dois aparelhos criando paciente offline podem gerar o mesmo código `P000…`, e dois recibos podem
  sair com o mesmo número. Nada se perde; fica anotado para resolver antes do lançamento.
- A primeira anamnese de um paciente preenchida em dois aparelhos offline vira duas respostas; a ficha
  mostra a mais recente e a outra continua no banco.
- Os pacotes antigos ainda não são apagados da nuvem (compactação), e uma coluna que chega de uma
  versão mais nova do app só aparece depois de atualizar o app e o campo mudar de novo.
