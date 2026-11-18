// O Pix da psicóloga nas telas (grupo fiscal, 06/11): a chave e o recebedor vêm de Configurações ›
// Dados profissionais; sem eles, os botões de Pix nem aparecem.
import { type RecebedorPix, recebedorPix } from '@psixia/core';
import { useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';

/** Avisa as telas abertas que o Pix mudou (salvo em Dados profissionais). */
export const EVENTO_PIX = 'psixia:pix';

export async function lerRecebedorPix(): Promise<RecebedorPix | null> {
  const p = await pedir('obterPix', {});
  return recebedorPix({ pix_chave: p.chave, pix_nome: p.nome, pix_cidade: p.cidade });
}

/** O recebedor do Pix, ou `null` sem Pix configurado (ou enquanto carrega). */
export function usePix(): RecebedorPix | null {
  const [pix, setPix] = useState<RecebedorPix | null>(null);
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      void lerRecebedorPix()
        .then((r) => vivo && setPix(r))
        .catch(() => undefined);
    ler();
    window.addEventListener(EVENTO_PIX, ler);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_PIX, ler);
    };
  }, []);
  return pix;
}

/** Copia o texto; devolve se deu certo (o navegador pode recusar sem permissão). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}
