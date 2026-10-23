// Configurações › Ajuda e suporte: respostas para as dúvidas mais comuns (vir do PsiEasy antigo, senha
// esquecida, aparelho perdido, instalar) e um jeito de pedir ajuda sem mandar dado de paciente.
import { Botao } from '@psieasy/ui';
import { Link } from '@tanstack/react-router';
import { Copy, Mail } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { useSessao } from '../app/sessao';
import { useSincronia } from '../app/sincronia';
import { EMAIL_SUPORTE, linkEmailSuporte, textoSuporte } from '../app/suporte';
import { provedorLembrado } from '../nuvem/conta';
import { CabecalhoInterno } from './comum';

function Pergunta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="border-b border-borda-suave px-4 py-3">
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
      <h2 className="m-0 px-4 pt-4 pb-1 text-sm font-semibold">Dúvidas comuns</h2>
      <Pergunta titulo="Uso o PsiEasy antigo. Como trago meus dados?">
        <p>
          No computador onde está o PsiEasy antigo, abra o Psixia, crie a senha e, na lista de
          pacientes vazia (ou em{' '}
          <Link to="/configuracoes" className={linkInterno}>
            Mais
          </Link>
          , no fim), toque em <strong>Importar do PsiEasy antigo</strong>.
        </p>
        <p>
          Escolha o arquivo <code>minhaclinica.db</code>, que fica em{' '}
          <code>Documentos\PsiEasy\data</code>. O Psixia lê uma cópia dentro do navegador: o arquivo
          antigo não muda e o PsiEasy antigo continua funcionando como antes.
        </p>
        <p>
          No fim aparece a conferência: quantos pacientes, sessões e valores vieram, comparados com
          o arquivo antigo. Se aparecer alguma diferença, use o botão abaixo para falar com o
          suporte. Importar o mesmo arquivo de novo não duplica nada.
        </p>
      </Pergunta>
      <Pergunta titulo="Esqueci a senha">
        <p>
          Na tela da senha, toque em <strong>Esqueci a senha</strong> e digite as 24 palavras do kit
          de recuperação. Sem a senha e sem o kit, ninguém consegue abrir os dados, nem o suporte: é
          isso que garante que só você lê os prontuários.
        </p>
      </Pergunta>
      <Pergunta titulo="Perdi o celular ou o computador">
        <p>
          Em outro aparelho, abra{' '}
          <Link to="/configuracoes/sincronizacao" className={linkInterno}>
            Configurações › Sincronização
          </Link>{' '}
          e desligue o aparelho perdido. Ele para de receber os dados novos. Sem a senha, quem achou
          o aparelho não abre nada.
        </p>
      </Pergunta>
      <Pergunta titulo="Onde ficam os dados? Alguém mais vê?">
        <p>
          Os dados ficam no seu aparelho, cifrados com a sua senha. Com a sincronização ligada, uma
          cópia também cifrada vai para uma pasta escondida do seu Google Drive ou OneDrive. O
          Psixia não tem servidor que guarde dado de paciente.
        </p>
      </Pergunta>
      <Pergunta titulo="Como faço backup?">
        <p>
          Em{' '}
          <Link to="/configuracoes" className={linkInterno}>
            Configurações › Backup
          </Link>
          , toque em fazer backup e guarde o arquivo <code>.psieasy</code> num pen drive ou na
          nuvem. Ele só abre com a senha que valia quando foi feito.
        </p>
      </Pergunta>
      <Pergunta titulo="Instalar o Psixia no computador ou no celular">
        <p>
          <strong>Computador (Chrome ou Edge):</strong> no endereço do Psixia, clique no ícone de
          instalar no fim da barra de endereço.
        </p>
        <p>
          <strong>Android (Chrome):</strong> menu ⋮ › Adicionar à tela inicial › Instalar.
        </p>
        <p>
          <strong>iPhone (Safari):</strong> botão Compartilhar › Adicionar à Tela de Início.
        </p>
        <p>Instalado, o Psixia abre como um app e funciona sem internet.</p>
      </Pergunta>

      <section className="flex flex-col gap-3 px-4 py-5">
        <h2 className="m-0 text-sm font-semibold">Falar com o suporte</h2>
        <p className="m-0 text-sm text-texto-suave">
          Escreva para <strong>{EMAIL_SUPORTE}</strong> contando o que aconteceu. As informações
          abaixo ajudam a achar o problema e não têm nenhum dado de paciente. Nunca mande nome, CPF
          ou texto de prontuário por e-mail.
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
            href={texto ? linkEmailSuporte(texto) : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-ui border border-borda px-4 text-sm font-semibold text-texto no-underline hover:bg-superficie"
          >
            <Mail size={16} aria-hidden />
            Escrever e-mail
          </a>
        </div>
      </section>
    </>
  );
}
