// Configurações › Ajuda e suporte: respostas para as dúvidas mais comuns (vir da versão antiga, conta
// esquecida, aparelho perdido, instalar) e um jeito de pedir ajuda sem mandar dado de paciente.
import { Botao, estiloBotao } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { Copy, ExternalLink, Mail } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';
import { EMAIL_SUPORTE, linkEmailSuporte, textoSuporte } from '../app/suporte';
import { provedorLembrado } from '../nuvem/conta';
import { CabecalhoInterno, CorpoTela, SECAO } from './comum';
import { refazerTutorial } from './Tutorial';

function Pergunta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="border-b border-borda-suave py-3 last:border-b-0">
      <summary className="cursor-pointer text-sm font-semibold">{titulo}</summary>
      <div className="flex flex-col gap-2 pt-2 text-sm text-texto-suave [&_p]:m-0">{children}</div>
    </details>
  );
}

const linkInterno = 'text-primaria underline';

async function armazenamento() {
  try {
    const [persistente, estimativa] = await Promise.all([
      navigator.storage?.persisted?.() ?? Promise.resolve(null),
      navigator.storage?.estimate?.() ?? Promise.resolve(null),
    ]);
    return {
      persistente,
      usadoMb: estimativa?.usage === undefined ? null : Math.round(estimativa.usage / 1024 / 1024),
    };
  } catch {
    return { persistente: null, usadoMb: null };
  }
}

export function TelaAjuda() {
  const { pacientes } = useSessao();
  const sync = useSincronia();
  const [texto, setTexto] = useState<string>();
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void armazenamento().then((a) => {
      if (!vivo) return;
      const s = sync.situacao;
      setTexto(
        textoSuporte({
          versao: __VERSAO_APP__,
          navegador: navigator.userAgent,
          instalado: matchMedia('(display-mode: standalone)').matches,
          tela: `${screen.width}×${screen.height}`,
          pacientes: pacientes.length,
          sessoes: pacientes.reduce((t, p) => t + p.sessoes.length, 0),
          sincronizacao: {
            ligada: !!s?.ligada,
            provedor: s?.ligada ? provedorLembrado() : null,
            ultima: s?.ultima ?? null,
            pendentes: s?.pendentes ?? 0,
            conflitos: s?.conflitos ?? 0,
            aparelhos: s?.aparelhos.filter((x) => !x.desligadoEm).length ?? 0,
          },
          armazenamento: a,
          agora: new Date(),
        }),
      );
    });
    return () => {
      vivo = false;
    };
  }, [pacientes, sync.situacao]);

  async function copiar() {
    if (!texto) return;
    await navigator.clipboard.writeText(texto);
    setCopiado(true);
  }

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Ajuda e suporte"
      />
      <CorpoTela colunas>
        <section className={SECAO}>
          <h2 className="m-0 text-sm font-semibold">Tutorial</h2>
          <p className="m-0 text-sm text-texto-suave">
            Mostra onde fica cada coisa, com pacientes inventados (nada muda nos seus dados).
          </p>
          <Botao variante="primaria" className="w-fit" onClick={refazerTutorial}>
            Fazer o tutorial de novo
          </Botao>
        </section>
        <section className={SECAO}>
          <h2 className="m-0 text-sm font-semibold">Dúvidas comuns</h2>
          <div className="flex flex-col">
            <Pergunta titulo="Uso a versão antiga. Como trago meus dados?">
              <p>
                No computador onde está a versão antiga, abra o Psixia, entre com a sua conta e, na
                lista de pacientes vazia (ou em{' '}
                <Link to="/configuracoes/banco" className={linkInterno}>
                  Configurações › Banco de dados
                </Link>
                ), toque em <strong>Importar da versão antiga</strong>.
              </p>
              <p>
                Escolha o arquivo <code>minhaclinica.db</code>, que fica na pasta <code>data</code>{' '}
                do app antigo, dentro de <code>Documentos</code>. O Psixia lê uma cópia dentro do
                navegador: o arquivo antigo não muda e a versão antiga continua funcionando como
                antes.
              </p>
              <p>
                No fim aparece a conferência: quantos pacientes, sessões e valores vieram,
                comparados com o arquivo antigo. Se aparecer alguma diferença, use o botão abaixo
                para falar com o suporte. Importar o mesmo arquivo de novo não duplica nada.
              </p>
            </Pergunta>
            <Pergunta titulo="Como entro no Psixia? Preciso de senha?">
              <p>
                Não há senha do Psixia. Você entra com a sua conta Google ou Microsoft (Outlook), e
                no dia a dia o app abre com a digital ou o rosto do aparelho. Esqueceu a senha da
                conta? Recupere pelo Google ou pela Microsoft, como em qualquer outro app: os dados
                continuam lá.
              </p>
              <p>
                Quem entrar na sua conta consegue abrir os prontuários. Por isso, deixe ligada a
                verificação em duas etapas da conta.
              </p>
            </Pergunta>
            <Pergunta titulo="Perdi o celular ou o computador">
              <p>
                Em outro aparelho, abra{' '}
                <Link to="/configuracoes/sincronizacao" className={linkInterno}>
                  Configurações › Sincronização
                </Link>{' '}
                e desligue o aparelho perdido: ele não abre mais e os dados dele se apagam quando
                tentarem abrir. Tire também o acesso dele na própria conta Google ou Microsoft (em
                Segurança › Dispositivos).
              </p>
            </Pergunta>
            <Pergunta titulo="Onde ficam os dados? Alguém mais vê?">
              <p>
                Os dados ficam no seu aparelho, cifrados, e uma cópia também cifrada vai para uma
                pasta escondida do seu Google Drive ou OneDrive, só do Psixia. A chave que abre essa
                cópia fica na mesma pasta: quem tem a sua conta abre os dados, e mais ninguém. O
                Psixia não tem servidor que consiga ler dado de paciente.
              </p>
            </Pergunta>
            <Pergunta titulo="Agenda pública: o que as pessoas veem e o que fica no servidor?">
              <p>
                Quem abre o link da sua agenda vê só o seu nome, o CRP, a apresentação e os horários
                livres e "indisponível". Sessões, compromissos, pausas e folgas viram o mesmo bloco,
                e a grade é calculada no seu aparelho: o servidor recebe só essa grade. O seu
                WhatsApp não aparece na página; ele só é entregue depois de a pessoa preencher a
                ficha.
              </p>
              <p>
                A ficha (nome, CPF, e-mail e celular; para menor, também o nome e o nascimento dele)
                sai do navegador da pessoa já lacrada para o seu app. O servidor guarda o pacote sem
                conseguir abrir, por no máximo 30 dias, até o app buscar, e depois apaga. Os pedidos
                aparecem em{' '}
                <Link to="/agenda/pedidos" className={linkInterno}>
                  Agenda › Pedidos de horário
                </Link>
                . Um pedido pela ficha nunca reserva sozinho: você confirma pelo WhatsApp e agenda.
              </p>
              <p>
                Quem não vira paciente tem os dados apagados no prazo que você escolheu (6 meses, se
                não mudar), e a tela avisa antes. As mudanças na agenda aparecem na página na hora
                cheia seguinte; um compromisso marcado fora do Psixia com o app fechado só entra
                quando o app abrir.
              </p>
            </Pergunta>
            <Pergunta titulo="Reserva automática: como o paciente reserva sozinho?">
              <p>
                Ligue em Configurações › Google Agenda e Outlook › Agenda pública ("Paciente
                liberado reserva sozinho") e escolha quantos horários futuros cada um pode ter e até
                quando pode cancelar. O paciente entra na página com a conta Google ou Microsoft
                dele (só para dizer quem é) e, no 1º pedido, manda a ficha; "Cadastrar e agendar"
                liga essa conta ao cadastro.
              </p>
              <p>
                Ele fica liberado sozinho depois do 1º atendimento com presença, ou antes, com
                "Liberar agora" na ficha dele (aba Cadastro). Alta, inativo ou "Revogar" tiram a
                liberação. A reserva vira sessão na sua agenda na próxima vez que o app buscar os
                pedidos e aparece em Agenda › Pedidos de horário, em "Reservas pela página"; se
                cruzar com outro compromisso, fica marcada como conflito, com uma mensagem pronta
                para combinar outro horário.
              </p>
            </Pergunta>
            <Pergunta titulo="Como faço backup?">
              <p>
                Em{' '}
                <Link to="/configuracoes/banco" className={linkInterno}>
                  Configurações › Banco de dados
                </Link>
                , toque em fazer backup e guarde o arquivo <code>.psixia</code> num pen drive ou na
                nuvem. Ele só abre entrando na mesma conta Google ou Microsoft.
              </p>
            </Pergunta>
            <Pergunta titulo="Instalar o Psixia no computador ou no celular">
              <p>
                <strong>Computador (Chrome ou Edge):</strong> no endereço do Psixia, clique no ícone
                de instalar no fim da barra de endereço.
              </p>
              <p>
                <strong>Android (Chrome):</strong> menu ⋮ › Adicionar à tela inicial › Instalar.
              </p>
              <p>
                <strong>iPhone (Safari):</strong> botão Compartilhar › Adicionar à Tela de Início.
              </p>
              <p>Instalado, o Psixia abre como um app e funciona sem internet.</p>
            </Pergunta>
          </div>
        </section>

        <section className={SECAO}>
          <h2 className="m-0 text-sm font-semibold">Falar com o suporte</h2>
          <p className="m-0 text-sm text-texto-suave">
            Para relatar um problema, mandar uma sugestão ou tirar uma dúvida, use a página de
            suporte (abre no site, sem enviar nenhum dado seu) ou escreva para{' '}
            <strong>{EMAIL_SUPORTE}</strong> contando o que aconteceu. As informações abaixo ajudam
            a achar o problema e não têm nenhum dado de paciente. Nunca mande nome, CPF ou texto de
            prontuário por e-mail.
          </p>
          <section aria-label="Informações para o suporte">
            <pre className="m-0 overflow-x-auto rounded-ui bg-superficie p-3 text-xs whitespace-pre-wrap">
              {texto ?? 'Juntando as informações…'}
            </pre>
          </section>
          <div className="flex flex-wrap gap-2">
            <Botao variante="primaria" disabled={!texto} onClick={() => void copiar()}>
              <Copy size={16} aria-hidden />
              {copiado ? 'Copiado' : 'Copiar informações'}
            </Botao>
            <a
              href={`/suporte?o=app&v=${encodeURIComponent(__VERSAO_APP__)}`}
              target="_blank"
              rel="noopener"
              className={estiloBotao()}
            >
              <ExternalLink size={16} aria-hidden />
              Enviar relato ou sugestão
            </a>
            <a href={texto ? linkEmailSuporte(texto) : undefined} className={estiloBotao()}>
              <Mail size={16} aria-hidden />
              Escrever e-mail
            </a>
          </div>
        </section>
      </CorpoTela>
    </>
  );
}
