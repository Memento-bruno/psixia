// Sincronização rodando por trás enquanto o app está aberto: ao abrir, a cada minuto, ao voltar
// para o app e quando a internet volta. Sem internet, nada acontece e nada se perde: as alterações
// ficam guardadas e vão na próxima rodada.
import type { Resumo } from '@psieasy/sync';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { ErroBanco, pedir } from '../banco/cliente';
import type { SituacaoSync } from '../banco/sincronia';
import { esquecerAcesso } from '../nuvem/conta';
import { acessoDaConta } from './conta';
import { useSessao } from './sessao';

const INTERVALO_MS = 60_000;

export type EstadoRodada =
  | { tipo: 'parado' }
  | { tipo: 'rodando' }
  | { tipo: 'ok'; resumo: Resumo; em: string }
  | { tipo: 'sem_internet' }
  /** O acesso à nuvem venceu: precisa de um toque para entrar de novo (o navegador exige). */
  | { tipo: 'entrar_de_novo' }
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
      } else if (e instanceof TypeError || !navigator.onLine) {
        setRodada({ tipo: 'sem_internet' });
      } else {
        setRodada({ tipo: 'erro', mensagem: (e as Error).message });
      }
    }
    await atualizar();
  }, [app.recarregar, atualizar]);

  useEffect(() => {
    if (app.situacao !== 'aberto') {
      ligada.current = false;
      setSituacao(undefined);
      setRodada({ tipo: 'parado' });
      return;
    }
    void atualizar().then(rodar);
    const timer = window.setInterval(() => void rodar(), INTERVALO_MS);
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') void rodar();
    };
    const aoConectar = () => void rodar();
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('online', aoConectar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('online', aoConectar);
    };
  }, [app.situacao, atualizar, rodar]);

  return (
    <Contexto.Provider value={{ situacao, rodada, rodar, atualizar }}>{children}</Contexto.Provider>
  );
}
