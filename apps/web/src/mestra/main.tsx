// Ferramenta do suporte para a chave mestra (ADR 0011). Roda inteira no navegador, sem rede: a
// parte secreta nunca sai deste computador. Dois usos:
// 1. Uma vez: gerar a chave mestra (palavras para o papel, arquivo protegido por senha e a parte
//    pública, que vai para o código do app).
// 2. A cada pedido: abrir a chave, ler o pedido de recuperação e gerar a resposta com uma senha
//    provisória, que vai à psicóloga por outro canal (telefone).
import { SenhaErrada } from '@psieasy/crypto';
import {
  type ArquivoChaveMestra,
  abrirArquivoChaveMestra,
  chaveMestraDasPalavras,
  gerarChaveMestra,
  idDaMestra,
  lerPedido,
  type PedidoRecuperacao,
  protegerChaveMestra,
  responderPedido,
  sugerirSenhaProvisoria,
} from '@psieasy/crypto/mestra';
import { aplicarTema, Botao, CampoArea, CampoTexto, lerTema } from '@psieasy/ui';
import { Download, KeyRound, Upload } from 'lucide-react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../estilo.css';

type Mestra = { privada: Uint8Array; publica: string };

function baixar(texto: string, nome: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Erro({ texto }: { texto?: string | undefined }) {
  return texto ? (
    <p className="m-0 text-sm text-perigo" role="alert">
      {texto}
    </p>
  ) : null;
}

function EscolherArquivo({ rotulo, aoLer }: { rotulo: string; aoLer: (t: string) => void }) {
  return (
    <label className="inline-flex h-10 w-fit cursor-pointer items-center gap-1.5 rounded-ui bg-superficie px-3.5 text-sm font-medium hover:bg-borda">
      <Upload size={16} aria-hidden />
      {rotulo}
      <input
        type="file"
        accept=".json,application/json"
        className="sr-only"
        aria-label={rotulo}
        onChange={(e) => void e.target.files?.[0]?.text().then(aoLer)}
      />
    </label>
  );
}

function Gerar() {
  const [gerada, setGerada] = useState<Mestra & { palavras: string[] }>();
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [baixado, setBaixado] = useState(false);
  const [erro, setErro] = useState<string>();

  async function proteger() {
    if (!gerada) return;
    setOcupado(true);
    setErro(undefined);
    try {
      const arquivo = await protegerChaveMestra(gerada.privada, senha);
      baixar(JSON.stringify(arquivo, null, 2), 'psieasy-chave-mestra.json');
      setBaixado(true);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  if (!gerada) {
    return (
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-texto-suave">
          Faça isto uma vez só, com a internet desligada. Uma chave nova faz as cópias antigas
          deixarem de valer depois que o app for atualizado com ela.
        </p>
        <Botao
          className="w-fit"
          variante="primaria"
          onClick={() => void gerarChaveMestra().then(setGerada)}
        >
          <KeyRound size={16} aria-hidden />
          Gerar a chave mestra
        </Botao>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm">
        <strong>1.</strong> Copie as 24 palavras num papel, na ordem, e guarde num lugar seguro
        (cofre, por exemplo). Com elas a chave volta mesmo que o arquivo se perca.
      </p>
      <ol
        className="m-0 grid grid-cols-2 gap-x-6 gap-y-1 rounded-ui bg-superficie p-4 font-mono text-sm sm:grid-cols-3"
        aria-label="Palavras da chave mestra"
      >
        {gerada.palavras.map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a posição é a identidade da palavra.
          <li key={i} className="ml-6">
            {p}
          </li>
        ))}
      </ol>
      <p className="m-0 text-sm">
        <strong>2.</strong> Escolha a senha do suporte e baixe o arquivo da chave. Guarde o arquivo
        fora do computador do dia a dia (pendrive).
      </p>
      <CampoTexto
        rotulo="Senha do suporte"
        type="password"
        autoComplete="new-password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        ajuda="Pelo menos 8 caracteres. Não é a senha de nenhum consultório."
      />
      <CampoTexto
        rotulo="Repita a senha do suporte"
        type="password"
        autoComplete="new-password"
        value={confirmar}
        onChange={(e) => setConfirmar(e.target.value)}
        erro={confirmar && confirmar !== senha ? 'As senhas não são iguais.' : undefined}
      />
      <Botao
        className="w-fit"
        disabled={[...senha].length < 8 || senha !== confirmar || ocupado}
        onClick={() => void proteger()}
      >
        <Download size={16} aria-hidden />
        {ocupado ? 'Protegendo…' : 'Baixar o arquivo da chave'}
      </Botao>
      <Erro texto={erro} />
      {baixado && (
        <>
          <p className="m-0 text-sm">
            <strong>3.</strong> Mande só esta parte pública ao Claude, para ela entrar no app. Ela
            não abre nada.
          </p>
          <CampoTexto rotulo="Parte pública" readOnly value={gerada.publica} />
        </>
      )}
    </div>
  );
}

function Responder() {
  const [mestra, setMestra] = useState<Mestra>();
  const [arquivo, setArquivo] = useState<ArquivoChaveMestra>();
  const [senha, setSenha] = useState('');
  const [palavras, setPalavras] = useState('');
  const [pedido, setPedido] = useState<PedidoRecuperacao>();
  const [provisoria, setProvisoria] = useState('');
  const [pronto, setPronto] = useState<string>();
  const [erro, setErro] = useState<string>();
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    void sugerirSenhaProvisoria().then(setProvisoria);
  }, []);

  async function tentar(fn: () => Promise<void>) {
    setOcupado(true);
    setErro(undefined);
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof SenhaErrada ? 'Senha do suporte errada.' : String((e as Error).message));
    } finally {
      setOcupado(false);
    }
  }

  function lerArquivoChave(texto: string) {
    setErro(undefined);
    try {
      const a = JSON.parse(texto) as ArquivoChaveMestra;
      if (a.tipo !== 'psieasy-chave-mestra') throw new Error();
      setArquivo(a);
    } catch {
      setErro('Este não é o arquivo da chave mestra.');
    }
  }

  function lerArquivoPedido(texto: string) {
    setErro(undefined);
    setPronto(undefined);
    try {
      setPedido(lerPedido(texto));
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function responder() {
    if (!mestra || !pedido) return;
    await tentar(async () => {
      if (pedido.copia.id !== idDaMestra(mestra.publica)) {
        throw new Error(
          'Este pedido foi trancado com outra chave mestra (ou a recuperação estava desligada).',
        );
      }
      const resposta = await responderPedido(pedido, mestra, provisoria);
      baixar(resposta, 'PsiEasy recuperacao.json');
      setPronto(provisoria);
      setPedido(undefined);
      setProvisoria(await sugerirSenhaProvisoria());
    });
  }

  if (!mestra) {
    return (
      <div className="flex flex-col gap-4">
        <p className="m-0 text-sm">
          <strong>1.</strong> Abra a chave mestra: o arquivo e a senha do suporte, ou as 24 palavras
          do papel.
        </p>
        <EscolherArquivo
          rotulo={arquivo ? 'Arquivo da chave escolhido' : 'Escolher o arquivo da chave'}
          aoLer={lerArquivoChave}
        />
        {arquivo && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void tentar(async () => setMestra(await abrirArquivoChaveMestra(arquivo, senha)));
            }}
          >
            <CampoTexto
              rotulo="Senha do suporte"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
            <Botao type="submit" variante="primaria" className="w-fit" disabled={!senha || ocupado}>
              {ocupado ? 'Abrindo…' : 'Abrir a chave'}
            </Botao>
          </form>
        )}
        <details>
          <summary className="cursor-pointer text-sm text-primaria">
            Perdi o arquivo: usar as 24 palavras
          </summary>
          <form
            className="flex flex-col gap-3 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void tentar(async () => setMestra(await chaveMestraDasPalavras(palavras)));
            }}
          >
            <CampoArea
              rotulo="As 24 palavras da chave mestra"
              autoComplete="off"
              spellCheck={false}
              value={palavras}
              onChange={(e) => setPalavras(e.target.value)}
            />
            <Botao type="submit" className="w-fit" disabled={!palavras.trim() || ocupado}>
              Abrir com as palavras
            </Botao>
          </form>
        </details>
        <Erro texto={erro} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0 text-sm text-sucesso" role="status">
        Chave mestra aberta. Feche esta página quando terminar.
      </p>
      <p className="m-0 text-sm">
        <strong>2.</strong> Escolha o pedido que a psicóloga mandou. Antes, confirme por telefone
        que é ela mesma quem pede.
      </p>
      <EscolherArquivo
        rotulo={pedido ? 'Pedido escolhido' : 'Escolher o pedido de recuperação'}
        aoLer={lerArquivoPedido}
      />
      {pedido && (
        <>
          <p className="m-0 text-sm">
            Pedido feito em {new Date(pedido.criadoEm).toLocaleString('pt-BR')}.
          </p>
          <CampoTexto
            rotulo="Senha provisória"
            value={provisoria}
            onChange={(e) => setProvisoria(e.target.value)}
            ajuda="Diga esta senha à psicóloga por telefone, nunca junto com o arquivo."
          />
          <Botao
            className="w-fit"
            variante="primaria"
            disabled={[...provisoria].length < 8 || ocupado}
            onClick={() => void responder()}
          >
            <Download size={16} aria-hidden />
            Gerar a resposta
          </Botao>
        </>
      )}
      {pronto && (
        <p className="m-0 rounded-ui bg-superficie p-3 text-sm" role="status">
          Resposta baixada. Mande o arquivo à psicóloga e diga por telefone a senha provisória:{' '}
          <strong className="font-mono">{pronto}</strong>. No app, ela escolhe uma senha nova.
        </p>
      )}
      <Erro texto={erro} />
    </div>
  );
}

function Ferramenta() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="m-0 text-[22px] font-bold tracking-tight">PsiEasy · chave mestra</h1>
        <p className="m-0 text-sm text-texto-suave">
          Ferramenta do suporte. Tudo acontece neste navegador: nada é enviado pela internet. Só
          quem tem a chave mestra usa esta página.
        </p>
      </header>
      <section className="flex flex-col gap-3">
        <h2 className="m-0 text-base font-semibold">Recuperar um consultório</h2>
        <Responder />
      </section>
      <details className="border-t border-borda pt-4">
        <summary className="cursor-pointer text-base font-semibold">Gerar a chave mestra</summary>
        <div className="pt-4">
          <Gerar />
        </div>
      </details>
    </main>
  );
}

aplicarTema(lerTema());
const raiz = document.getElementById('app');
if (!raiz) throw new Error('elemento #app não encontrado');
createRoot(raiz).render(
  <StrictMode>
    <Ferramenta />
  </StrictMode>,
);
