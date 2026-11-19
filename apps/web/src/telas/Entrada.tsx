// Primeira abertura e abertura do app. Desde 28/10 (ADR 0018), sem senha nem kit: entra-se pela
// conta Google ou Microsoft, onde ficam os dados cifrados, e no dia a dia pela digital. Aparelhos
// de antes abrem com a senha uma vez e passam para a conta. Nada do banco aparece antes daqui.
import { hojeLocal } from '@psixia/core';
import { Botao, CampoTexto, Info, SeloPsixia } from '@psixia/ui';
import { ShieldCheck } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { conferirSeFoiDesligado, contaRecusada, depoisDeEntrar, recusarAcesso } from '../app/conta';
import {
  desligarDemonstracao,
  ligarDemonstracao,
  PACIENTES_DEMONSTRACAO,
} from '../app/demonstracao';
import { useSessao } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ModoDeEntrada, Provedor } from '../banco/protocolo';
import { type Acesso, provedorLembrado } from '../nuvem/conta';
import { RestaurarBackup } from './Backup';
import { EntrarComBiometria } from './Biometria';
import {
  BotoesConta,
  NOME_CONTA,
  nomePadraoDoAparelho,
  OferecerDigital,
  PASTA_DA_CONTA,
} from './Conta';
import { PedirCodigo, precisaDoCodigo } from './DoisFatores';
import { AvisoMudouNaEntrada } from './MudouDeEndereco';
import { AvisoNavegadorLimpo } from './SairLimpando';

/**
 * O "usuário" que o gerenciador de senhas do navegador precisa para guardar a senha (o Safari do
 * iPhone não oferece salvar sem ele; Bruno, 28/10). Fica escondido: o Psixia não tem usuário.
 */
function UsuarioParaSalvarSenha() {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value="Psixia"
      readOnly
      tabIndex={-1}
      aria-hidden
      className="sr-only"
    />
  );
}

function Moldura({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center gap-6 px-4 py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <SeloPsixia tamanho={56} />
        <h1 className="m-0 text-[22px] font-bold tracking-tight">{titulo}</h1>
      </div>
      <AvisoMudouNaEntrada />
      {children}
    </main>
  );
}

function AvisoDuasEtapas() {
  return (
    <p className="m-0 flex items-center justify-center gap-1.5 text-xs text-texto-suave">
      <ShieldCheck size={14} aria-hidden className="shrink-0 text-primaria" />
      Dica: ligue a confirmação por código no celular
      <Info rotulo="Por que ligar a confirmação por código">
        Quem entrar no seu e-mail consegue abrir os prontuários. Na sua conta Google ou Microsoft,
        ligue a confirmação em duas etapas: ao entrar num aparelho novo, ela pede um código que
        chega no seu celular. Se precisar, peça ajuda a alguém de confiança para ligar.
      </Info>
    </p>
  );
}

/**
 * A página inicial do site (apps/site) abre o app com ?conta=google ou ?conta=microsoft: a tela de
 * entrar já mostra só o botão da conta que a pessoa escolheu lá (o login em si continua precisando
 * do toque aqui, senão o navegador bloqueia a janela).
 */
function contaDaPaginaInicial(): Provedor | undefined {
  const c = new URLSearchParams(location.search).get('conta');
  return c === 'google' || c === 'microsoft' ? c : undefined;
}

const mensagem = (e: unknown) =>
  e instanceof TypeError
    ? 'Sem conexão com a conta. Confira a internet e tente de novo.'
    : e instanceof ErroBanco && e.codigo === 'nuvem_sem_acesso'
      ? 'O acesso à conta venceu. Entre de novo.'
      : (e as Error).message;

/**
 * Depois do login: entra no consultório da conta (ou começa um). Se o consultório é de antes de
 * 28/10 e ainda abre com a senha, pede a senha antiga uma vez. `substituir`: este aparelho já tinha
 * dados, e eles são trocados pelos da conta.
 */
function EntrarNoConsultorio({
  acesso,
  substituir = false,
  aoEntrar,
  aoVoltar,
}: {
  acesso: Acesso;
  substituir?: boolean;
  aoEntrar: () => void;
  aoVoltar: () => void;
}) {
  const [senhaAntiga, setSenhaAntiga] = useState<boolean>(false);
  const [senha, setSenha] = useState('');
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState<string>();
  /** A conta tem um consultório que não terminou de ser criado: dá para começar de novo nela. */
  const [incompleto, setIncompleto] = useState(false);

  async function entrar(comSenha?: string, recomecar = false) {
    setEntrando(true);
    setErro(undefined);
    try {
      await pedir('entrarComConta', {
        provedor: acesso.provedor,
        token: acesso.token,
        nome: nomePadraoDoAparelho(),
        ...(comSenha ? { senha: comSenha } : {}),
        ...(substituir ? { substituir } : {}),
        ...(recomecar ? { recomecar } : {}),
      });
      void navigator.storage?.persist?.();
      await depoisDeEntrar(acesso);
      aoEntrar();
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'precisa_senha') setSenhaAntiga(true);
      else setErro(mensagem(e));
      // Só num aparelho sem dados: os dados daqui nunca se apagam para recomeçar.
      setIncompleto(!substituir && e instanceof ErroBanco && e.codigo === 'consultorio_incompleto');
      setEntrando(false);
    }
  }

  /** O código do autenticador, se a conta ligou (13/11): antes de abrir os dados. */
  const [codigo, setCodigo] = useState<'nao' | 'sim' | 'sem_resposta'>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: entra uma vez, assim que o login volta.
  useEffect(() => {
    void precisaDoCodigo(acesso).then((p) => {
      setCodigo(p);
      if (p === 'nao') void entrar();
    });
  }, []);

  if (codigo === 'sim' || codigo === 'sem_resposta') {
    return (
      <PedirCodigo
        acesso={acesso}
        semResposta={codigo === 'sem_resposta'}
        aoPassar={() => {
          setCodigo('nao');
          void entrar();
        }}
        aoVoltar={aoVoltar}
      />
    );
  }

  if (senhaAntiga) {
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void entrar(senha);
        }}
      >
        <p className="m-0 text-sm text-texto-suave">
          Os dados desta conta são de antes do login pela conta e ainda abrem com a senha antiga do
          Psixia. Digite-a uma vez: depois disso, nenhum aparelho pede mais senha.
        </p>
        <UsuarioParaSalvarSenha />
        <CampoTexto
          rotulo="Senha antiga do Psixia"
          type="password"
          name="password"
          autoComplete="current-password"
          autoFocus
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erro}
          required
        />
        <Botao type="submit" variante="primaria" disabled={!senha || entrando}>
          {entrando ? 'Abrindo os dados…' : 'Continuar'}
        </Botao>
      </form>
    );
  }
  return (
    <div className="flex flex-col gap-3 text-center">
      {erro ? (
        <>
          <p className="m-0 text-sm text-perigo" role="alert">
            {erro}
          </p>
          {incompleto && (
            <Botao
              variante="perigo"
              disabled={entrando}
              onClick={() => {
                if (
                  window.confirm(
                    'Começar de novo nesta conta? O que ficou só no aparelho onde o consultório foi começado deixa de valer.',
                  )
                )
                  void entrar(undefined, true);
              }}
            >
              Começar de novo nesta conta
            </Botao>
          )}
          <Botao onClick={aoVoltar}>Voltar</Botao>
        </>
      ) : (
        <p className="m-0 text-sm text-texto-suave" role="status">
          Abrindo os dados do {PASTA_DA_CONTA[acesso.provedor]}…
        </p>
      )}
    </div>
  );
}

/** Versão dos termos e da política que a psicóloga aceita ao entrar (muda quando eles mudarem). */
export const VERSAO_DOS_TERMOS = '2026-11-13';
const CHAVE_TERMOS = 'psixia.termos.aceitos';

function termosJaAceitos(): boolean {
  try {
    return localStorage.getItem(CHAVE_TERMOS) === VERSAO_DOS_TERMOS;
  } catch {
    return false;
  }
}

/** A caixa "Li e aceito": sem ela marcada, os botões de entrar ficam desligados. */
function AceiteDosTermos({ aceito, aoMudar }: { aceito: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm text-texto-suave">
      <input
        type="checkbox"
        className="mt-1 shrink-0"
        checked={aceito}
        onChange={(e) => {
          const v = e.target.checked;
          try {
            if (v) localStorage.setItem(CHAVE_TERMOS, VERSAO_DOS_TERMOS);
            else localStorage.removeItem(CHAVE_TERMOS);
          } catch {
            // Sem armazenamento (aba privada): vale só nesta abertura.
          }
          aoMudar(v);
        }}
      />
      <span>
        Li e aceito os{' '}
        <a href="/sobre/termos.html" target="_blank" rel="noreferrer" className="text-primaria">
          termos de uso
        </a>{' '}
        e a{' '}
        <a
          href="/sobre/privacidade.html"
          target="_blank"
          rel="noreferrer"
          className="text-primaria"
        >
          política de privacidade
        </a>
        , inclusive que proteger a minha conta, os meus aparelhos e os dados dos meus pacientes é
        responsabilidade minha.
      </span>
    </label>
  );
}

/** Aparelho novo: entrar pela conta Google ou Microsoft. */
export function TelaEntrar() {
  const { definirSituacao } = useSessao();
  const [acesso, setAcesso] = useState<Acesso>();
  const [digital, setDigital] = useState(false);
  const [escolhida, setEscolhida] = useState(contaDaPaginaInicial);
  const [aceito, setAceito] = useState(termosJaAceitos);

  if (digital) {
    return (
      <Moldura titulo="Abrir com a digital?">
        <OferecerDigital aoTerminar={() => definirSituacao('aberto')} />
      </Moldura>
    );
  }
  return (
    <Moldura titulo="Entrar no Psixia">
      {acesso ? (
        <EntrarNoConsultorio
          acesso={acesso}
          aoEntrar={() => setDigital(true)}
          aoVoltar={() => setAcesso(undefined)}
        />
      ) : (
        <>
          <AvisoNavegadorLimpo />
          <p className="m-0 flex items-center justify-center gap-1.5 text-center text-sm text-texto-suave">
            Entre com o e-mail que você usa no consultório.
            <Info rotulo="Onde ficam os dados">
              Seus pacientes ficam guardados com segurança numa pasta só sua, dentro da sua conta
              Google ou Microsoft, que só você e o Psixia abrem. Você não precisa criar senha nova,
              e o computador e o celular ficam com os mesmos dados. Use o e-mail do profissional
              dono dos atendimentos, não o de quem ajuda no consultório.
            </Info>
          </p>
          <AceiteDosTermos aceito={aceito} aoMudar={setAceito} />
          <BotoesConta
            {...(escolhida ? { provedores: [escolhida] } : {})}
            ocupado={!aceito}
            aoAcesso={setAcesso}
          />
          {escolhida && (
            <button
              type="button"
              className="m-0 cursor-pointer border-0 bg-transparent p-0 text-center text-sm text-primaria"
              onClick={() => setEscolhida(undefined)}
            >
              Entrar com outra conta
            </button>
          )}
          <AvisoDuasEtapas />
          <p className="m-0 flex items-center justify-center gap-1.5 text-xs text-texto-suave">
            Usava o Psixia no computador antigo?
            <Info rotulo="Como trazer a versão antiga">
              Entre e, na tela de Pacientes, escolha <strong>Trazer meus pacientes de lá</strong>. O
              arquivo antigo não é alterado.
            </Info>
          </p>
          {aceito && (
            <details className="border-t border-borda pt-4">
              <summary className="cursor-pointer text-center text-sm text-primaria">
                Já tenho uma cópia de segurança do Psixia
              </summary>
              <div className="pt-4">
                <RestaurarBackup substitui={false} aoRestaurar={() => setDigital(true)} />
              </div>
            </details>
          )}
        </>
      )}
    </Moldura>
  );
}

/** App bloqueado (ou recém-aberto): digital, ou entrar pela conta. Aparelho antigo: a senha. */
export function TelaDesbloquear() {
  const { definirSituacao } = useSessao();
  const [modo, setModo] = useState<ModoDeEntrada | null>();
  useEffect(() => {
    void pedir('modoDeEntrada', {}).then(setModo);
  }, []);
  if (modo === undefined) return null;
  if (modo?.modo === 'conta') return <DesbloquearPelaConta provedor={modo.provedor} />;
  return <DesbloquearComSenha aoAbrir={() => definirSituacao('aberto')} />;
}

function DesbloquearPelaConta({ provedor }: { provedor: Provedor }) {
  const { definirSituacao } = useSessao();
  const [abrindo, setAbrindo] = useState(false);
  const [erro, setErro] = useState<string>();
  /** Esperando o código do autenticador (13/11), com o acesso que voltou do login. */
  const [pedindo, setPedindo] = useState<{ acesso: Acesso; semResposta: boolean }>();

  async function conferirCodigo(acesso: Acesso) {
    setAbrindo(true);
    setErro(undefined);
    const p = await precisaDoCodigo(acesso);
    if (p === 'nao') return abrir(acesso);
    setAbrindo(false);
    setPedindo({ acesso, semResposta: p === 'sem_resposta' });
  }

  async function abrir(acesso: Acesso) {
    setPedindo(undefined);
    setAbrindo(true);
    setErro(undefined);
    try {
      definirSituacao(
        await pedir('entrarComConta', {
          provedor: acesso.provedor,
          token: acesso.token,
          nome: nomePadraoDoAparelho(),
        }),
      );
      if (acesso.renovacao) {
        void pedir('guardarRenovacaoDaConta', { renovacao: acesso.renovacao });
      }
    } catch (e) {
      // Desligado em outro aparelho: os dados daqui foram apagados, e o app volta ao começo
      // (o aviso e a volta ficam em banco/cliente.ts).
      if (e instanceof ErroBanco && e.codigo === 'apagado') return;
      // Outra conta: o acesso dela não fica na aba (senão a rodada, depois da digital, usaria ela).
      if (contaRecusada(e)) await recusarAcesso(acesso);
      setErro(mensagem(e));
      setAbrindo(false);
    }
  }

  if (pedindo) {
    return (
      <Moldura titulo="Código do autenticador">
        <PedirCodigo
          acesso={pedindo.acesso}
          semResposta={pedindo.semResposta}
          aoPassar={() => void abrir(pedindo.acesso)}
          aoVoltar={() => setPedindo(undefined)}
        />
      </Moldura>
    );
  }
  return (
    <Moldura titulo="Psixia bloqueado">
      <EntrarComBiometria aoAbrir={definirSituacao} />
      <BotoesConta
        provedores={[provedor]}
        reconectar
        ocupado={abrindo}
        aoAcesso={(a) => void conferirCodigo(a)}
      />
      {abrindo && (
        <p className="m-0 text-center text-sm text-texto-suave" role="status">
          Abrindo…
        </p>
      )}
      {erro && (
        <p className="m-0 text-center text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
    </Moldura>
  );
}

/** Aparelho de antes de 28/10: a senha abre uma última vez (depois vem a passagem para a conta). */
function DesbloquearComSenha({ aoAbrir }: { aoAbrir: () => void }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string>();
  const [abrindo, setAbrindo] = useState(false);
  const { definirSituacao } = useSessao();

  async function abrir(e: FormEvent) {
    e.preventDefault();
    setAbrindo(true);
    setErro(undefined);
    try {
      await pedir('desbloquear', { senha });
      // A senha abre sem a conta: com internet, confere antes se o aparelho foi desligado.
      await conferirSeFoiDesligado();
      aoAbrir();
    } catch (falha) {
      setErro(
        falha instanceof ErroBanco && falha.codigo === 'senha_errada'
          ? 'Senha errada. Tente de novo.'
          : String((falha as Error).message),
      );
      setSenha('');
      setAbrindo(false);
    }
  }

  return (
    <Moldura titulo="Psixia bloqueado">
      <EntrarComBiometria aoAbrir={definirSituacao} />
      <p className="m-0 text-center text-sm text-texto-suave">
        O Psixia agora entra pela conta Google ou Microsoft. Digite a senha antiga uma última vez
        para passar este aparelho para a conta.
      </p>
      <form onSubmit={abrir} className="flex flex-col gap-4">
        <UsuarioParaSalvarSenha />
        <CampoTexto
          rotulo="Senha"
          type="password"
          name="password"
          autoComplete="current-password"
          autoFocus
          value={senha}
          onChange={(e) => setSenha(e.target.value)}
          erro={erro}
          required
        />
        <Botao type="submit" variante="primaria" disabled={senha === '' || abrindo}>
          {abrindo ? 'Abrindo…' : 'Entrar'}
        </Botao>
      </form>
    </Moldura>
  );
}

/**
 * Aparelho de antes de 28/10, já aberto com a senha: passa a entrar pela conta. Se ele sincroniza,
 * tem de ser a conta da sincronização (o consultório inteiro passa para a conta junto).
 */
export function TelaPassarParaConta({ aoTerminar }: { aoTerminar: () => void }) {
  const { recarregar } = useSessao();
  const [acesso, setAcesso] = useState<Acesso>();
  const [passando, setPassando] = useState(false);
  const [contaComDados, setContaComDados] = useState(false);
  const [confirmado, setConfirmado] = useState(false);
  const [trocar, setTrocar] = useState(false);
  const [digital, setDigital] = useState(false);
  const [erro, setErro] = useState<string>();
  const [sincroniza, setSincroniza] = useState<boolean>();
  const daSincronizacao = provedorLembrado();

  useEffect(() => {
    void pedir('syncSituacao', {}).then((s) => setSincroniza(s.ligada));
  }, []);

  async function passar(a: Acesso) {
    setAcesso(a);
    setPassando(true);
    setErro(undefined);
    try {
      await pedir('passarParaConta', {
        provedor: a.provedor,
        token: a.token,
        nome: nomePadraoDoAparelho(),
      });
      await depoisDeEntrar(a);
      setDigital(true);
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'nuvem_ja_tem_consultorio') setContaComDados(true);
      else setErro(mensagem(e));
      if (contaRecusada(e)) await recusarAcesso(a);
      setPassando(false);
    }
  }

  if (digital) {
    return (
      <Moldura titulo="Abrir com a digital?">
        <OferecerDigital aoTerminar={aoTerminar} />
      </Moldura>
    );
  }
  if (trocar && acesso) {
    return (
      <Moldura titulo="Usar os dados da conta">
        <EntrarNoConsultorio
          acesso={acesso}
          substituir
          aoEntrar={() => {
            void recarregar();
            setDigital(true);
          }}
          aoVoltar={() => setTrocar(false)}
        />
      </Moldura>
    );
  }
  if (sincroniza === undefined) return null;
  const provedores: Provedor[] =
    sincroniza && daSincronizacao ? [daSincronizacao] : ['google', 'microsoft'];
  return (
    <Moldura titulo="Entre pela sua conta">
      <p className="m-0 text-center text-sm text-texto-suave">
        A partir de agora, o Psixia não usa mais senha nem as 24 palavras. Ele abre pela conta
        Google ou Microsoft onde os dados ficam guardados, cifrados, e no dia a dia pela digital ou
        pelo rosto.
        {sincroniza && daSincronizacao
          ? ` Entre com a conta ${NOME_CONTA[daSincronizacao]} da sincronização: os outros aparelhos passam junto.`
          : ''}
      </p>
      {contaComDados && acesso ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso">
            Esta conta {NOME_CONTA[acesso.provedor]} já tem dados do Psixia, de outro aparelho. Você
            pode usar os dados da conta aqui (os deste aparelho são trocados por eles) ou escolher
            outra conta.
          </p>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmado}
              onChange={(e) => setConfirmado(e.target.checked)}
            />
            <span>
              Entendi: os dados deste aparelho serão trocados pelos da conta. Se houver algo só
              aqui, faço um backup antes (Configurações › Backup).
            </span>
          </label>
          <Botao variante="perigo" disabled={!confirmado} onClick={() => setTrocar(true)}>
            Usar os dados da conta
          </Botao>
          <Botao
            variante="fantasma"
            onClick={() => {
              setContaComDados(false);
              setAcesso(undefined);
            }}
          >
            Escolher outra conta
          </Botao>
        </div>
      ) : (
        <BotoesConta provedores={provedores} ocupado={passando} aoAcesso={(a) => void passar(a)} />
      )}
      {passando && (
        <p className="m-0 text-center text-sm text-texto-suave" role="status">
          Passando para a conta…
        </p>
      )}
      {erro && (
        <p className="m-0 text-center text-sm text-perigo" role="alert">
          {erro}
        </p>
      )}
      <AvisoDuasEtapas />
    </Moldura>
  );
}

/** O banco não abriu: em geral, o app já está aberto em outra aba. */
export function TelaNaoAbriu({ mensagem }: { mensagem: string }) {
  return (
    <Moldura titulo="O Psixia não abriu">
      <p className="m-0 text-center text-sm" role="alert">
        {mensagem}
      </p>
      <Botao variante="primaria" onClick={() => window.location.reload()}>
        Tentar de novo
      </Botao>
    </Moldura>
  );
}

/** Endereço escondido da demonstração: um botão que abre 20 pacientes inventados, sem conta. */
export function TelaDemonstracao() {
  const { definirSituacao } = useSessao();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string>();
  async function entrar() {
    setOcupado(true);
    setErro(undefined);
    try {
      ligarDemonstracao();
      definirSituacao(
        await pedir('entrarDemonstracao', { hoje: hojeLocal(), pacientes: PACIENTES_DEMONSTRACAO }),
      );
    } catch (e) {
      desligarDemonstracao();
      setErro((e as Error).message);
      setOcupado(false);
    }
  }
  return (
    <Moldura titulo="Demonstração do Psixia">
      <p className="m-0 text-sm text-texto-suave">
        Conheça o app com um consultório inventado de {PACIENTES_DEMONSTRACAO} pacientes. Nenhum
        dado é de pessoa real, nada é salvo no seu navegador nem em conta nenhuma, e tudo some ao
        fechar esta aba. Não precisa entrar com Google nem Outlook.
      </p>
      {erro && (
        <p role="alert" className="m-0 text-sm text-perigo">
          {erro}
        </p>
      )}
      <Botao variante="primaria" disabled={ocupado} onClick={() => void entrar()}>
        {ocupado ? 'Preparando a demonstração…' : 'Entrar na demonstração'}
      </Botao>
    </Moldura>
  );
}
