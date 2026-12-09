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
import { useSessao } from './sessao';
import { useEmTutorial } from './tutorial';

/** Com o app na tela, olha a nuvem de tempos em tempos (o que outro aparelho mandou). */
export const INTERVALO_MS = 5 * 60_000;
/** Espera depois de uma gravação: várias seguidas (um texto sendo escrito) vão numa rodada só. */
export const ESPERA_GRAVACAO_MS = 15_000;
/**
 * Sem tocar no app há este tempo, ela está parada: só então a sincronização faz o trabalho que
 * trava o banco do app por segundos (a cópia inteira do banco e o registro do que veio de uma
 * importação). Antes, isso podia cair bem na hora de agendar uma sessão, e a sessão demorava a
 * aparecer na Agenda (cliente com agenda lenta, 20/11).
 */
export const PARADO_MS = 60_000;

let ultimoUso = Date.now();
const usou = () => {
  ultimoUso = Date.now();
};
/** O trabalho pesado pode ir agora? Com o app escondido ou parado, sim. */
export const podeFazerPesado = (agora = Date.now(), escondido = document.hidden) =>
  escondido || agora - ultimoUso >= PARADO_MS;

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
  /** `pesado`: faz já o trabalho pesado (o botão "Sincronizar agora": ela pediu e espera). */
  rodar: (pesado?: boolean) => Promise<void>;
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
  // No tutorial o banco aberto é o inventado: nada de nuvem até ele acabar.
  const tutorial = useEmTutorial();
  const [situacao, setSituacao] = useState<SituacaoSync>();
  const [rodada, setRodada] = useState<EstadoRodada>({ tipo: 'parado' });
  const ligada = useRef(false);
  /** A última rodada deixou o trabalho pesado para depois: vai quando ela parar de usar o app. */
  const adiado = useRef(false);

  const atualizar = useCallback(async () => {
    const s = await pedir('syncSituacao', {});
    ligada.current = s.ligada;
    setSituacao(s);
  }, []);

  const rodar = useCallback(
    async (pesado?: boolean) => {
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
      // Se a rodada falhar, não tenta de novo a cada meio minuto: fica para a próxima de sempre.
      adiado.current = false;
      try {
        const resumo = await pedir('syncRodar', {
          provedor: acesso.provedor,
          token: acesso.token,
          pesado: pesado === true || podeFazerPesado(),
        });
        adiado.current = !!resumo.adiado;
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
    },
    [app.recarregar, atualizar],
  );

  useEffect(() => {
    if (app.situacao !== 'aberto' || tutorial) {
      ligada.current = false;
      setSituacao(undefined);
      setRodada({ tipo: 'parado' });
      return;
    }
    void atualizar().then(() => rodar());
    let ultima = Date.now();
    const rodarAgora = () => {
      ultima = Date.now();
      void rodar();
    };
    // Só com o app na tela, e só se nenhuma rodada aconteceu nos últimos 5 minutos. O trabalho pesado
    // que ficou para depois vai assim que ela fica um minuto sem mexer no app.
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - ultima >= INTERVALO_MS - 1000) rodarAgora();
      else if (adiado.current && podeFazerPesado()) rodarAgora();
    }, 30_000);
    const usos = ['pointerdown', 'keydown'] as const;
    for (const e of usos) window.addEventListener(e, usou, { passive: true });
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
      for (const e of usos) window.removeEventListener(e, usou);
      pararDeOuvir();
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      window.removeEventListener('online', aoConectar);
    };
  }, [app.situacao, tutorial, atualizar, rodar]);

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
