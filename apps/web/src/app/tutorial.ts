// Estado do tutorial guiado (09/12/2026, pedido do Bruno): durante o tour o banco aberto é um
// consultório inventado, só em memória (banco/worker.ts, entrarTutorial). Aqui fica a chave que a
// tela consulta para não sincronizar, não bloquear e não falar com Google/Outlook nesse meio tempo.
import { hojeLocal } from '@psixia/core';
import { useSyncExternalStore } from 'react';
import { pedir } from '../banco/cliente';

let ativo = false;
const ouvintes = new Set<() => void>();
const avisar = () => {
  for (const o of ouvintes) o();
};

/** O banco aberto agora é o inventado do tutorial. */
export const emTutorial = () => ativo;

export function useEmTutorial(): boolean {
  return useSyncExternalStore(
    (o) => {
      ouvintes.add(o);
      return () => ouvintes.delete(o);
    },
    () => ativo,
  );
}

/** Troca para os pacientes inventados. Devolve o paciente inventado mais completo. */
export async function entrarNoTutorial(): Promise<string | null> {
  // Liga antes de trocar: nenhuma rodada da nuvem começa no meio.
  ativo = true;
  avisar();
  try {
    const { paciente } = await pedir('entrarTutorial', { hoje: hojeLocal() });
    return paciente;
  } catch (e) {
    ativo = false;
    avisar();
    throw e;
  }
}

/** Volta aos dados de verdade (levando, se pedido, o paciente cadastrado no tutorial). */
export async function sairDoTutorial(
  levarPaciente?: string,
): Promise<{ levado: string | null; erro?: string }> {
  if (!ativo) return { levado: null };
  try {
    return await pedir('sairTutorial', levarPaciente ? { levarPaciente } : {});
  } finally {
    ativo = false;
    avisar();
  }
}

/** O app se bloqueou no meio do tour: o worker já voltou ao banco de verdade. */
export function esquecerTutorial(): void {
  if (!ativo) return;
  ativo = false;
  avisar();
}
