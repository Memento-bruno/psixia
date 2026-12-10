// Os lembretes de impostos e do CRP na agenda "Psixia" do Google ou do Outlook (grupo B,
// 06/11/2026). Vão na mesma rodada que copia as sessões (app/agendaExterna.ts), sem consulta nova:
// os eventos saem de `eventosDeLembretes` (app/obrigacoes.ts) e o mesmo plano cria, muda e apaga.
import { pedir } from '../banco/cliente';
import type { ConfigFiscal } from '../banco/despesas';
import { DIAS_ANTES, DIAS_DEPOIS, type EventoDesejado } from '../nuvem/calendario';
import { somarDias } from './analises';
import { eventosDeLembretes } from './obrigacoes';

/** Os eventos dos lembretes na janela copiada, se a psicóloga ligou "copiar para a agenda". */
export async function eventosDasObrigacoes(hoje: string): Promise<EventoDesejado[]> {
  let config: ConfigFiscal;
  try {
    config = await pedir('obterFiscal', {});
  } catch {
    return [];
  }
  if (!config.copiarAgenda || !config.lembretes) return [];
  return eventosDeLembretes(
    somarDias(hoje, -DIAS_ANTES),
    somarDias(hoje, DIAS_DEPOIS),
    config.crp,
    config.regime,
  );
}
