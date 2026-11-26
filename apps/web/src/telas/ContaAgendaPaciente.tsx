// Ficha › Cadastro: a conta Google ou Microsoft com que o paciente entrou na agenda pública (ADR
// 0028, fase 7). Só aparece se ele entrou alguma vez. Liberada depois do 1º atendimento com
// presença, ou antes com "Liberar agora"; "Revogar" tira a reserva automática (alta também tira).
import { dataBr, hojeLocal } from '@psixia/core';
import { Botao } from '@psixia/ui';
import { useCallback, useEffect, useState } from 'react';
import { pedir } from '../banco/cliente';
import type { ContaAgenda, SituacaoConta } from '../banco/reservaAgenda';

const TEXTO: Record<SituacaoConta, string> = {
  ligada: 'Esperando o 1º atendimento com presença para poder reservar sozinho.',
  liberar: 'Liberada. A página fica sabendo na próxima busca dos pedidos.',
  liberada: 'Liberada: reserva sozinho na sua agenda pública.',
  revogar: 'Revogada. A página fica sabendo na próxima busca dos pedidos.',
  revogada: 'Revogada: volta a pedir horário pela ficha, como quem ainda não é paciente.',
};

export function ContaNaAgenda({ pacienteId }: { pacienteId: string }) {
  const [contas, setContas] = useState<ContaAgenda[] | null>(null);
  const carregar = useCallback(async () => {
    setContas(await pedir('contasDoPaciente', { pacienteId }));
  }, [pacienteId]);
  useEffect(() => {
    void carregar();
  }, [carregar]);
  if (!contas?.length) return null;
  const liberada = contas.some((c) => c.situacao === 'liberar' || c.situacao === 'liberada');
  const quando = contas.find((c) => c.liberadaEm)?.liberadaEm;

  async function mudar(liberar: boolean) {
    setContas(await pedir('mudarLiberacao', { pacienteId, liberar }));
  }

  return (
    <section
      aria-label="Reserva pela agenda pública"
      className="flex flex-wrap items-center gap-2 rounded-2xl border border-borda bg-superficie-elevada px-4 py-3 md:px-5"
    >
      <h3 className="m-0 mr-1 text-base font-semibold">Reserva pela agenda pública</h3>
      <span className="flex-1 basis-56 text-sm text-texto-suave">
        {TEXTO[contas[0]?.situacao ?? 'ligada']}
        {liberada && quando && ` Desde ${dataBr(hojeLocal(new Date(quando)))}.`}
      </span>
      {liberada ? (
        <Botao onClick={() => void mudar(false)}>Revogar</Botao>
      ) : (
        <Botao onClick={() => void mudar(true)}>Liberar agora</Botao>
      )}
    </section>
  );
}
