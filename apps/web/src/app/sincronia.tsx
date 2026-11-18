// Sincronização rodando por trás enquanto o app está aberto: ao abrir, logo depois de gravar algo,
// ao voltar para o app, ao sair dele com algo por enviar, quando a internet volta e, com o app na
// tela, a cada 5 minutos (para ver o que veio de outro aparelho). Antes era a cada minuto, até com
// o app escondido; o Bruno pediu (01/11) para gastar menos e ficar no limite gratuito das contas.
// Sem internet, nada acontece e nada se perde: as alterações ficam guardadas e vão na próxima
// rodada.
import type { Resumo } from '@psixia/sync';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { aoGravar, ErroBanco, pedir } from '../banco/cliente';
import type { SituacaoSync } from '../banco/sincronia';
import { acessoGuardado, esquecerAcesso } from '../nuvem/conta';
import { acessoDaConta, contaRecusada, recusarAcesso } from './conta';
import { emDemonstracao } from './demonstracao';
import { useSessao } from './sessao';

/** Com o app na tela, olha a nuvem de tempos em tempos (o que outro aparelho mandou). */
export const INTERVALO_MS = 5 * 60_000;
/** Espera depois de uma gravação: várias seguidas (um texto sendo escrito) vão numa rodada só. */
export const ESPERA_GRAVACAO_MS = 15_000;

export type EstadoRodada =
  | { tipo: 'parado' }
  | { tipo: 'rodando' }
  | { tipo: 'ok'; resumo: Resumo; em: string }
  | { tipo: 'sem_internet' }
  /** O acesso à nuvem venceu: precisa de um toque para entrar de novo (o navegador exige). */
  | { tipo: 'entrar_de_novo' }
  /** A conta do acesso não é a do consultório: nada foi enviado, e ela precisa entrar na certa. */
  | { tipo: 'outra_conta'; mensagem: string }
  | { tipo: 'erro'; mensagem: string };

type Sincronia = {
  situacao: SituacaoSync | undefined;
  rodada: EstadoRodada;
  rodar: () => Promise<void>;
  atualizar: () => Promise<void>;
};

const Contexto = createContext<Sincronia | null>(null);

export function useSincronia(): Sincronia {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSincronia fora do ProvedorSincronia');
  return s;
}

export function ProvedorSincronia({ children }: { children: ReactNode }) {
  const app = useSessao();
  const [situacao, setSituacao] = useState<SituacaoSync>();
  const [rodada, setRodada] = useState<EstadoRodada>({ tipo: 'parado' });
  const ligada = useRef(false);

  const atualizar = useCallback(async () => {
    const s = await pedir('syncSituacao', {});
    ligada.current = s.ligada;
    setSituacao(s);
  }, []);

  const rodar = useCallback(async () => {
    if (!ligada.current) return;
    if (!navigator.onLine) {
      setRodada({ tipo: 'sem_internet' });
      return;
    }
    const acesso = await acessoDaConta();
    if (!acesso) {
      setRodada({ tipo: 'entrar_de_novo' });
      return;
    }
    setRodada({ tipo: 'rodando' });
    try {
      const resumo = await pedir('syncRodar', { provedor: acesso.provedor, token: acesso.token });
      setRodada({ tipo: 'ok', resumo, em: new Date().toISOString() });
      if (resumo.recebidas > 0 || resumo.trocado) await app.recarregar();
    } catch (e) {
      if (e instanceof ErroBanco && e.codigo === 'nuvem_sem_acesso') {
        esquecerAcesso();
        setRodada({ tipo: 'entrar_de_novo' });
      } else if (contaRecusada(e)) {
        await recusarAcesso(acesso);
        setRodada({ tipo: 'outra_conta', mensagem: e.message });
      } else if (
        e instanceof TypeError ||
        (e instanceof ErroBanco && e.codigo === 'sem_internet') ||
        !navigator.onLine
      ) {
        setRodada({ tipo: 'sem_internet' });
      } else {
        setRodada({ tipo: 'erro', mensagem: (e as Error).message });
      }
    }
    await atualizar();
  }, [app.recarregar, atualizar]);

  useEffect(() => {
    if (app.situacao !== 'aberto' || emDemonstracao()) {
      ligada.current = false;
      setSituacao(undefined);
      setRodada({ tipo: 'parado' });
      return;
    }
    void atualizar().then(rodar);
    let ultima = Date.now();
    const rodarAgora = () => {
      ultima = Date.now();
      void rodar();
    };
    // Só com o app na tela, e só se nenhuma rodada aconteceu nos últimos 5 minutos.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - ultima >= INTERVALO_MS - 1000)
        rodarAgora();
    }, 60_000);
    let espera: number | undefined;
    let primeiraGravacao = 0;
    const enviarEspera = () => {
      window.clearTimeout(espera);
      espera = undefined;
      primeiraGravacao = 0;
      rodarAgora();
    };
    const depoisDeGravar = () => {
      window.clearTimeout(espera);
      primeiraGravacao ||= Date.now();
      // Gravando sem parar (um texto longo): manda pelo menos uma vez por minuto.
      const falta = Math.min(ESPERA_GRAVACAO_MS, primeiraGravacao + 60_000 - Date.now());
      espera = window.setTimeout(enviarEspera, Math.max(0, falta));
    };
    const pararDeOuvir = aoGravar(depoisDeGravar);
    const aoMudarVisibilidade = () => {
      // Voltou para o app: olha a nuvem (se a última rodada não foi agora há pouco).
      if (document.visibilityState === 'visible') {
        if (Date.now() - ultima > 30_000) rodarAgora();
        return;
      }
      // Saindo do app (o celular pode fechá-lo): manda já o que ficou esperando.
      if (espera !== undefined) enviarEspera();
    };
    const aoConectar = () => rodarAgora();
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    window.addEventListener('online', aoConectar);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(espera);
      pararDeOuvir();
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      window.removeEventListener('online', aoConectar);
    };
  }, [app.situacao, atualizar, rodar]);

  // Esperando a pessoa entrar de novo: assim que o login guardar o acesso nesta aba, sincroniza
  // (sem esperar a próxima rodada de 5 minutos). Só olha a aba, sem internet.
  const esperandoEntrar = rodada.tipo === 'entrar_de_novo';
  useEffect(() => {
    if (!esperandoEntrar) return;
    const t = window.setInterval(() => {
      if (acessoGuardado('nuvem')) void rodar();
    }, 2000);
    return () => window.clearInterval(t);
  }, [esperandoEntrar, rodar]);

  return (
    <Contexto.Provider value={{ situacao, rodada, rodar, atualizar }}>{children}</Contexto.Provider>
  );
}
