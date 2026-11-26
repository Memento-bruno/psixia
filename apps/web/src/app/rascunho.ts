// Rascunho de formulário: o que está digitado vai para o banco cifrado a cada pausa, e volta se o
// app fechar ou se bloquear antes de salvar. Some quando o formulário é salvo ou descartado.
import { useEffect, useRef, useState } from 'react';
import { pedir } from '../banco/cliente';

/** Espera entre a última tecla e a gravação do rascunho. */
const ESPERA_MS = 600;

/**
 * `atual`: o que está no formulário agora. `aplicar`: põe valores no formulário.
 * `pronto`: o formulário já tem os dados do banco (o ponto de partida do rascunho).
 */
export function useRascunho<T>(nome: string, atual: T, aplicar: (t: T) => void, pronto = true) {
  const inicial = useRef<T | null>(null);
  const pendente = useRef<T | null>(null);
  const encerrado = useRef(false);
  // A gravação marcada para depois da pausa: salvar ou descartar antes dela a cancela, senão ela
  // grava de novo, por cima do "apagado", o rascunho do que acabou de ser salvo.
  const marcado = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [lido, setLido] = useState(false);
  const [recuperado, setRecuperado] = useState<string>();
  if (pronto && inicial.current === null) inicial.current = atual;

  // biome-ignore lint/correctness/useExhaustiveDependencies: lê o rascunho uma vez, quando o formulário fica pronto.
  useEffect(() => {
    if (!pronto) return;
    pedir('lerRascunho', { nome })
      .then((r) => {
        if (r && inicial.current !== null) {
          aplicar({ ...inicial.current, ...(r.dados as Partial<T>) });
          setRecuperado(r.salvoEm);
        }
      })
      .catch(() => {})
      .finally(() => setLido(true));
  }, [nome, pronto]);

  const assinatura = JSON.stringify(atual);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `assinatura` resume `atual`.
  useEffect(() => {
    if (!lido || encerrado.current) return;
    const igual = assinatura === JSON.stringify(inicial.current);
    pendente.current = igual ? null : atual;
    const t = setTimeout(() => {
      marcado.current = undefined;
      pendente.current = null;
      if (encerrado.current) return;
      pedir('salvarRascunho', { nome, dados: igual ? null : atual }).catch(() => {});
    }, ESPERA_MS);
    marcado.current = t;
    return () => clearTimeout(t);
  }, [assinatura, lido, nome]);

  // Saiu da tela antes da pausa: grava na hora o que faltava.
  useEffect(
    () => () => {
      if (pendente.current && !encerrado.current)
        pedir('salvarRascunho', { nome, dados: pendente.current }).catch(() => {});
    },
    [nome],
  );

  return {
    /** Quando o rascunho recuperado foi salvo (ISO), ou `undefined`. */
    recuperado,
    /** Volta o formulário ao que estava no banco e apaga o rascunho. */
    async descartar() {
      if (inicial.current !== null) aplicar(inicial.current);
      clearTimeout(marcado.current);
      setRecuperado(undefined);
      pendente.current = null;
      await pedir('salvarRascunho', { nome, dados: null });
    },
    /** Depois de salvar: apaga o rascunho. Sem `novo`, para de gravar (a tela vai fechar); com `novo`, o formulário continua aberto e `novo` passa a ser o ponto de partida. */
    async salvo(novo?: T) {
      clearTimeout(marcado.current);
      pendente.current = null;
      setRecuperado(undefined);
      if (novo === undefined) encerrado.current = true;
      else inicial.current = novo;
      await pedir('salvarRascunho', { nome, dados: null });
    },
  };
}

/** Hora local de um instante ISO, com a data quando não é hoje. */
export function quandoRascunho(iso: string): string {
  const d = new Date(iso);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? `hoje às ${hora}`
    : `${d.toLocaleDateString('pt-BR')} às ${hora}`;
}
