// Computador (ou tablet deitado): a partir de 1024 px a lista de pacientes fica fixa à esquerda.
import { useSyncExternalStore } from 'react';

const CONSULTA = '(min-width: 1024px)';

function assinar(avisar: () => void) {
  const m = window.matchMedia(CONSULTA);
  m.addEventListener('change', avisar);
  return () => m.removeEventListener('change', avisar);
}

export function useTelaLarga(): boolean {
  return useSyncExternalStore(
    assinar,
    () => window.matchMedia(CONSULTA).matches,
    () => false,
  );
}
