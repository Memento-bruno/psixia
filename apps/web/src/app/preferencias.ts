// As preferências do atendimento na tela (Grupo F, 06/11): lidas uma vez do banco e guardadas aqui,
// para a Agenda, as Campanhas e as Configurações verem a mesma coisa. Quem grava avisa as outras.
import { useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import {
  PREFERENCIAS_VAZIAS,
  type PreferenciasAtendimento,
} from '../banco/preferenciasAtendimento';

let atual: PreferenciasAtendimento | null = null;
let lendo: Promise<PreferenciasAtendimento> | null = null;
const ouvintes = new Set<(p: PreferenciasAtendimento) => void>();

function avisar(p: PreferenciasAtendimento) {
  atual = p;
  for (const o of ouvintes) o(p);
}

export async function lerPreferencias(): Promise<PreferenciasAtendimento> {
  if (atual) return atual;
  lendo ??= pedir('obterPreferencias', {})
    .then((p) => {
      avisar(p);
      return p;
    })
    .finally(() => {
      lendo = null;
    });
  return lendo;
}

export async function gravarPreferencias(
  mudancas: Partial<PreferenciasAtendimento>,
): Promise<PreferenciasAtendimento> {
  const p = await pedir('salvarPreferencias', { mudancas });
  avisar(p);
  return p;
}

/** Outro aparelho pode ter mudado: lê de novo na próxima vez. */
export function esquecerPreferencias() {
  atual = null;
}

export function usePreferencias(): PreferenciasAtendimento {
  const [p, setP] = useState<PreferenciasAtendimento>(atual ?? PREFERENCIAS_VAZIAS);
  useEffect(() => {
    ouvintes.add(setP);
    void lerPreferencias()
      .then(setP)
      .catch(() => {});
    return () => {
      ouvintes.delete(setP);
    };
  }, []);
  return p;
}
