// Carrega a ficha de um paciente pelo id do endereço e recarrega depois de cada mudança.
import { useCallback, useEffect, useRef, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';
import { useSessao } from './sessao';

export function useFicha(id: string) {
  // `undefined`: carregando; `null`: não existe (ou está na lixeira).
  const [ficha, setFicha] = useState<FichaPaciente | null>();
  const recarregar = useCallback(async () => {
    setFicha(await pedir('obterPaciente', { id }));
  }, [id]);
  useEffect(() => {
    setFicha(undefined);
    void recarregar();
  }, [recarregar]);
  // Algo mudou no banco por fora desta tela (ex.: o link do Meet que chegou do Google Agenda).
  const { pacientes } = useSessao();
  const primeira = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando a lista do banco muda
  useEffect(() => {
    if (primeira.current) primeira.current = false;
    else void recarregar();
  }, [pacientes]);
  return { ficha, recarregar };
}
