// Configurações › Sair e limpar este navegador (pedido do Bruno, 01/11): para usar o Psixia num
// computador que não é dela. Primeiro sincroniza e confere que nada deste aparelho ficou sem ir
// para a nuvem; depois apaga tudo o que o Psixia guardou NESTE navegador. A pasta do Psixia no
// Google Drive ou no OneDrive nunca é apagada nem trocada: na próxima entrada pela conta, tudo
// volta de lá. Se a psicóloga marcar, também tira do Google a permissão do Psixia, o que vale para
// todos os aparelhos (06/11); no fim, a entrada mostra como sair da conta neste navegador.
import { Botao } from '@psixia/ui';
import { Link } from '@tanstack/react-router';
import { LogOut, TriangleAlert } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { acessoDaConta, contaRecusada, recusarAcesso } from '../app/conta';
import { limparNavegador } from '../app/limparNavegador';
import { esquecerChaveDaAba } from '../app/sessao';
import { ErroBanco, pedir } from '../banco/cliente';
import type { ModoDeEntrada, ProntoParaSair, Provedor } from '../banco/protocolo';
import { type Acesso, esquecerAcessos, revogarNoGoogle, tokensDoGoogle } from '../nuvem/conta';
import { BotoesConta, NOME_CONTA, PASTA_DA_CONTA } from './Conta';
import { CabecalhoInterno, CorpoTela, SECAO } from './comum';

type Motivo =
  | 'sem_nuvem'
  | 'entrar_de_novo'
  | 'outra_conta'
  | 'sem_internet'
  | 'erro'
  | 'pendentes';

type Estado =
  | { tipo: 'inicio' }
  | { tipo: 'sincronizando' }
  | { tipo: 'apagando' }
  | { tipo: 'aviso'; motivo: Motivo; pronto?: ProntoParaSair; mensagem?: string };

const falta = (p: ProntoParaSair) =>
  !p.ligada || p.pendentes > 0 || p.retratoPendente || p.cofrePendente;

/** Na volta à entrada, depois de limpar: `?limpo=<conta>` mostra o aviso final uma vez. */
const LIMPO = 'limpo';

/** Os acessos do Google que este aparelho guarda (da conta, da agenda e do e-mail), para revogar. */
async function tokensParaRevogar(provedor: Provedor | undefined): Promise<string[]> {
  const ler = <T,>(p: Promise<T>) => p.catch(() => null);
  const [conta, agendas, email] = await Promise.all([
    provedor === 'google' ? ler(pedir('renovacaoDaConta', {})) : null,
    ler(pedir('obterAgendasExternas', {})),
    ler(pedir('renovacaoDoEmail', { provedor: 'google' })),
  ]);
  const daAgenda = agendas?.find((a) => a.provedor === 'google')?.renovacao;
  return [...tokensDoGoogle(), conta, daAgenda, email].filter((t): t is string => !!t);
}

export function TelaSairLimpando() {
  const [estado, setEstado] = useState<Estado>({ tipo: 'inicio' });
  const [modo, setModo] = useState<ModoDeEntrada | null>();
  const [entendi, setEntendi] = useState(false);
  /** Uma agenda do Google ligada (a conta pode ser da Microsoft). */
  const [agendaGoogle, setAgendaGoogle] = useState(false);
  /** Desmarcado: nenhum pedido de revogação ao Google (os outros aparelhos seguem como estão). */
  const [desconectar, setDesconectar] = useState(false);
  useEffect(() => {
    void pedir('modoDeEntrada', {}).then(setModo);
    void pedir('obterAgendasExternas', {}).then(
      (a) => setAgendaGoogle(a.some((c) => c.provedor === 'google')),
      () => {},
    );
  }, []);
  const provedor = modo?.modo === 'conta' ? modo.provedor : undefined;
  const temGoogle = provedor === 'google' || agendaGoogle;

  async function apagar(mesmoComPendencias: boolean) {
    setEstado({ tipo: 'apagando' });
    // A chave do banco guardada para o F5 sai já da memória do service worker (o unregister não o
    // encerra, e ela ficaria lá uns 30 segundos depois de limpar).
    await esquecerChaveDaAba().catch(() => null);
    const revogar = desconectar ? await tokensParaRevogar(provedor) : [];
    try {
      await pedir('sairLimpando', { mesmoComPendencias });
    } catch (e) {
      // Algo mudou entre a conferência e o apagar: nada foi apagado, mostra o que falta.
      const pronto = await pedir('prontoParaSair', {}).catch(() => undefined);
      setEstado({
        tipo: 'aviso',
        motivo: e instanceof ErroBanco && e.codigo === 'pendente' ? 'pendentes' : 'erro',
        ...(pronto ? { pronto } : {}),
        mensagem: (e as Error).message,
      });
      return;
    }
    esquecerAcessos();
    // Só se ela marcou. Sem esperar mais que uns segundos, e sem impedir a limpeza se falhar.
    if (revogar.length) await revogarNoGoogle(revogar);
    await limparNavegador();
    // Recarrega na entrada do app, já sem nada deste consultório neste navegador.
    window.location.replace(`${import.meta.env.BASE_URL}?${LIMPO}=${provedor ?? 'conta'}`);
  }

  /** Sincroniza uma última vez, confere que nada ficou para trás e só então apaga. */
  async function sincronizarESair(acessoNovo?: Acesso) {
    setEntendi(false);
    setEstado({ tipo: 'sincronizando' });
    const antes = await pedir('prontoParaSair', {});
    if (!antes.ligada) {
      setEstado({ tipo: 'aviso', motivo: 'sem_nuvem', pronto: antes });
      return;
    }
    if (!navigator.onLine) {
      setEstado({ tipo: 'aviso', motivo: 'sem_internet', pronto: antes });
      return;
    }
    const acesso = acessoNovo ?? (await acessoDaConta());
    if (!acesso) {
      setEstado({ tipo: 'aviso', motivo: 'entrar_de_novo', pronto: antes });
      return;
    }
    try {
      await pedir('syncRodar', { provedor: acesso.provedor, token: acesso.token });
    } catch (e) {
      const pronto = await pedir('prontoParaSair', {});
      if (e instanceof ErroBanco && e.codigo === 'nuvem_sem_acesso') {
        setEstado({ tipo: 'aviso', motivo: 'entrar_de_novo', pronto });
      } else if (contaRecusada(e)) {
        // Outra conta (escolhida por engano no login): nada foi para ela, e nada é apagado.
        await recusarAcesso(acesso);
        setEstado({ tipo: 'aviso', motivo: 'outra_conta', pronto, mensagem: e.message });
      } else if (
        e instanceof TypeError ||
        (e instanceof ErroBanco && e.codigo === 'sem_internet') ||
        !navigator.onLine
      ) {
        setEstado({ tipo: 'aviso', motivo: 'sem_internet', pronto });
      } else {
        setEstado({ tipo: 'aviso', motivo: 'erro', pronto, mensagem: (e as Error).message });
      }
      return;
    }
    // A rodada conferiu a conta: só agora a renovação do login novo fica guardada.
    if (acessoNovo?.renovacao) {
      await pedir('guardarRenovacaoDaConta', { renovacao: acessoNovo.renovacao });
    }
    const depois = await pedir('prontoParaSair', {});
    if (falta(depois)) {
      setEstado({ tipo: 'aviso', motivo: 'pendentes', pronto: depois });
      return;
    }
    await apagar(false);
  }

  const ocupado = estado.tipo === 'sincronizando' || estado.tipo === 'apagando';
  const ondeFica = provedor
    ? `no ${PASTA_DA_CONTA[provedor]} da sua conta ${NOME_CONTA[provedor]}`
    : 'na sua conta Google ou Microsoft';

  return (
    <>
      <CabecalhoInterno
        voltar={{ rotulo: 'Configurações', link: { to: '/configuracoes' } }}
        titulo="Sair e apagar o Psixia deste aparelho"
        info="Para quando você usou o Psixia num computador ou celular que não é seu. O banco que fica na sua conta não é apagado."
      />
      <CorpoTela colunas>
        <div className={SECAO}>
          <p className="m-0 text-sm">
            O Psixia sincroniza uma última vez e, se tudo deste aparelho já estiver {ondeFica},
            apaga deste navegador o banco, as chaves, os acessos do Psixia à conta e as
            preferências. Depois, para usar de novo aqui, é só entrar pela conta: os dados voltam da
            nuvem.
          </p>
          <p className="m-0 text-sm">
            A sua conta {provedor ? NOME_CONTA[provedor] : 'Google ou Microsoft'} continua aberta
            neste navegador. No fim, o Psixia mostra como sair dela também.
          </p>
          <p className="m-0 rounded-ui bg-superficie p-3 text-sm">
            <strong>O banco de dados {ondeFica} não é apagado nem trocado.</strong> Os seus outros
            aparelhos continuam funcionando como antes.
          </p>
          {temGoogle && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={desconectar}
                disabled={ocupado}
                onChange={(e) => setDesconectar(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Desconectar o Psixia da conta Google em todos os aparelhos (os outros vão pedir para
                entrar de novo)
              </span>
            </label>
          )}

          {estado.tipo === 'aviso' && (
            <Aviso estado={estado} provedor={provedor} ondeFica={ondeFica}>
              {(estado.motivo === 'entrar_de_novo' || estado.motivo === 'outra_conta') &&
                provedor && (
                  <div className="w-fit">
                    <BotoesConta
                      provedores={[provedor]}
                      reconectar
                      aoAcesso={(a) => void sincronizarESair(a)}
                    />
                  </div>
                )}
            </Aviso>
          )}

          <div className="flex flex-wrap gap-2">
            <Botao variante="primaria" disabled={ocupado} onClick={() => void sincronizarESair()}>
              <LogOut size={16} aria-hidden />
              {estado.tipo === 'sincronizando'
                ? 'Sincronizando…'
                : estado.tipo === 'apagando'
                  ? 'Limpando…'
                  : estado.tipo === 'aviso'
                    ? 'Tentar sincronizar de novo'
                    : 'Sincronizar, sair e limpar'}
            </Botao>
            <Link
              to="/configuracoes/banco"
              className="inline-flex items-center rounded-ui px-3 text-sm text-primaria"
            >
              Fazer um backup antes
            </Link>
          </div>

          {estado.tipo === 'aviso' && (
            <div className="flex flex-col gap-3 rounded-ui border border-perigo p-3">
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={entendi}
                  onChange={(e) => setEntendi(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {estado.pronto && !estado.pronto.ligada
                    ? 'Entendo que os dados deste aparelho não estão na nuvem e se perdem ao limpar este navegador (a não ser que eu tenha um backup).'
                    : 'Entendo que o que este aparelho ainda não mandou para a nuvem se perde ao limpar este navegador.'}
                </span>
              </label>
              <Botao
                variante="perigo"
                className="w-fit"
                disabled={!entendi || ocupado}
                onClick={() => void apagar(true)}
              >
                Limpar este navegador mesmo assim
              </Botao>
            </div>
          )}
        </div>
      </CorpoTela>
    </>
  );
}

function Aviso({
  estado,
  provedor,
  ondeFica,
  children,
}: {
  estado: Extract<Estado, { tipo: 'aviso' }>;
  provedor: string | undefined;
  ondeFica: string;
  children?: ReactNode;
}) {
  const n = estado.pronto?.pendentes ?? 0;
  const texto = {
    sem_nuvem:
      'Este aparelho não sincroniza com a conta: os dados existem só aqui. Faça um backup antes de limpar, ou eles se perdem.',
    entrar_de_novo: provedor
      ? 'O acesso à conta venceu. Entre de novo para a última sincronização.'
      : 'Não deu para chegar à conta para a última sincronização.',
    outra_conta: `${estado.mensagem ?? ''} Nada foi apagado.`,
    sem_internet: 'Sem internet: não deu para a última sincronização. Nada foi apagado.',
    erro: `A última sincronização deu erro${estado.mensagem ? `: ${estado.mensagem}` : ''}. Nada foi apagado.`,
    pendentes: `Ainda há dados deste aparelho que não chegaram ${ondeFica}. Nada foi apagado.`,
  }[estado.motivo];
  return (
    <div
      className="flex flex-col gap-3 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso"
      role="alert"
    >
      <p className="m-0 flex items-start gap-2">
        <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0" />
        <span>
          {texto}
          {n > 0 &&
            (n === 1
              ? ' 1 alteração deste aparelho ainda não foi.'
              : ` ${n} alterações deste aparelho ainda não foram.`)}
        </span>
      </p>
      {children}
    </div>
  );
}

const SAIR_DA_CONTA: Record<Provedor, string> = {
  google: 'https://accounts.google.com/Logout',
  microsoft: 'https://login.microsoftonline.com/common/oauth2/v2.0/logout',
};

/**
 * Na entrada, logo depois de "Sair e limpar": a conta Google ou Microsoft continua aberta neste
 * navegador (quem abrir o Psixia aqui entraria com um clique), e os arquivos baixados ficam.
 */
export function AvisoNavegadorLimpo() {
  const [conta] = useState(() => new URLSearchParams(window.location.search).get(LIMPO));
  useEffect(() => {
    // Só uma vez: o endereço volta ao normal.
    if (conta)
      history.replaceState(history.state, '', window.location.pathname + window.location.hash);
  }, [conta]);
  if (!conta) return null;
  const contas = (['google', 'microsoft'] as const).filter((p) => conta === p || conta === 'conta');
  return (
    <section
      aria-label="Navegador limpo"
      className="flex flex-col gap-2 rounded-ui bg-aviso-fundo p-3 text-sm text-aviso"
    >
      <p className="m-0 font-semibold">Este navegador foi limpo.</p>
      <p className="m-0">
        A sua conta ainda está aberta aqui: saia dela também, para ninguém entrar no Psixia por ela.
      </p>
      {contas.map((p) => (
        <a
          key={p}
          href={SAIR_DA_CONTA[p]}
          target="_blank"
          rel="noopener noreferrer"
          className="w-fit rounded-ui border border-primaria px-3 py-1.5 font-semibold text-primaria no-underline"
        >
          Sair também da conta {p === 'google' ? 'Google' : 'Microsoft'}
        </a>
      ))}
      {contas.includes('microsoft') && (
        <a
          href="https://account.live.com/consent/Manage"
          target="_blank"
          rel="noopener noreferrer"
          className="w-fit text-primaria"
        >
          Tirar a permissão do Psixia na conta Microsoft
        </a>
      )}
      <p className="m-0">
        Os PDFs e planilhas que você baixou aqui ficam na pasta Downloads: apague-os à mão.
      </p>
    </section>
  );
}
