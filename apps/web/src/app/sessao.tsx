// Estado do app aberto: situação do banco (novo, bloqueado, aberto), pacientes carregados e o
// bloqueio automático por inatividade.
import { hojeLocal, paletaClinica } from '@psieasy/core';
import { aplicarCorClinica } from '@psieasy/ui';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { PacienteLista } from '../banco/consultas';
import type { ResumoImportacao, Situacao } from '../banco/protocolo';

/** Sem tocar na tela por este tempo, o app se fecha e pede a digital (ou a conta) de novo. */
export const BLOQUEIO_MINUTOS = 10;

type Sessao = {
  situacao: Situacao | 'carregando';
  /** O banco não abriu (por exemplo, o app já está aberto em outra aba). */
  erroAoAbrir: string | undefined;
  pacientes: PacienteLista[];
  /** A lista de pacientes já veio do banco depois de abrir (até lá, `pacientes` está vazia). */
  carregado: boolean;
  definirSituacao: (s: Situacao) => void;
  recarregar: () => Promise<void>;
  /** Quantos pacientes a regra dos 90 dias passou para inativo ao abrir o app. */
  inativadosAgora: number;
  bloquear: () => Promise<void>;
  /** Resultado da última importação, mostrado até o usuário fechar o aviso. */
  ultimaImportacao: ResumoImportacao | undefined;
  definirUltimaImportacao: (r: ResumoImportacao | undefined) => void;
};

const Contexto = createContext<Sessao | null>(null);

export function useSessao(): Sessao {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSessao fora do ProvedorSessao');
  return s;
}

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [situacao, setSituacao] = useState<Situacao | 'carregando'>('carregando');
  const [pacientes, setPacientes] = useState<PacienteLista[]>([]);
  const [carregado, setCarregado] = useState(false);
  const [ultimaImportacao, definirUltimaImportacao] = useState<ResumoImportacao>();
  const [erroAoAbrir, setErroAoAbrir] = useState<string>();
  const [inativadosAgora, setInativadosAgora] = useState(0);

  // Junto com os pacientes vem a cor da clínica: escolhida em outro aparelho, chega pela
  // sincronização e vale aqui na próxima recarga.
  const recarregar = useCallback(async () => {
    const [lista, identidade] = await Promise.all([
      pedir('listarPacientes', {}),
      pedir('obterIdentidade', {}),
    ]);
    setPacientes(lista);
    setCarregado(true);
    aplicarCorClinica(identidade.cor ? paletaClinica(identidade.cor) : null);
  }, []);

  const bloquear = useCallback(async () => {
    setSituacao(await pedir('bloquear', {}));
    setPacientes([]);
    setCarregado(false);
  }, []);

  useEffect(() => {
    pedir('situacao', {}).then(setSituacao, (e: Error) => setErroAoAbrir(e.message));
  }, []);

  // Ao abrir: a regra dos 90 dias sem vir (vai para inativo) e depois a lista.
  useEffect(() => {
    if (situacao !== 'aberto') return;
    void pedir('inativarAusentes', { hoje: hojeLocal() })
      .then(setInativadosAgora, () => {})
      .finally(() => void recarregar());
  }, [situacao, recarregar]);

  // Bloqueio por inatividade: qualquer toque, tecla ou rolagem reinicia a contagem.
  useEffect(() => {
    if (situacao !== 'aberto') return;
    let timer = 0;
    const reiniciar = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => void bloquear(), BLOQUEIO_MINUTOS * 60_000);
    };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'visibilitychange'] as const;
    for (const e of eventos) window.addEventListener(e, reiniciar, { passive: true });
    reiniciar();
    return () => {
      clearTimeout(timer);
      for (const e of eventos) window.removeEventListener(e, reiniciar);
    };
  }, [situacao, bloquear]);

  return (
    <Contexto.Provider
      value={{
        situacao,
        erroAoAbrir,
        pacientes,
        carregado,
        definirSituacao: setSituacao,
        recarregar,
        bloquear,
        ultimaImportacao,
        definirUltimaImportacao,
        inativadosAgora,
      }}
    >
      {children}
    </Contexto.Provider>
  );
}
