// Carrega a ficha de um paciente pelo id do endereço e recarrega depois de cada mudança.
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { FichaPaciente } from '../banco/pacientes';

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
  return { ficha, recarregar };
}
