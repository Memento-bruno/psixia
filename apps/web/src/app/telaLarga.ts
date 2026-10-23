// Computador (ou tablet deitado): a partir de 1024 px a lista de pacientes fica fixa à esquerda.
import { useSyncExternalStore } from 'react';

const CONSULTA = '(min-width: 1024px)';
/** A partir de 768 px: menu no alto, como no computador. Abaixo disso, barra embaixo (celular). */
const CONSULTA_MEDIA = '(min-width: 768px)';

function useConsulta(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta);
      m.addEventListener('change', avisar);
      return () => m.removeEventListener('change', avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}

export const useTelaLarga = (): boolean => useConsulta(CONSULTA);
export const useTelaMedia = (): boolean => useConsulta(CONSULTA_MEDIA);
