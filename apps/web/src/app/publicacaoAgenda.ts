// Agenda pública (ADR 0028): a publicação montada no aparelho, sem banco e sem rede (para testar
// sozinha). Do que ocupa a agenda saem só começo e fim; nada de nome, título, tipo, cor, local,
// link ou id.
import {
  calcularMascara,
  type HorarioAtendimento,
  type Mascara,
  type Ocupado,
  somarDiasIso,
} from '@psixia/core';
import type { ConfigAgendaPublica } from '../banco/agendaPublica';
import type { PacienteLista } from '../banco/consultas';
import type { CompromissoExterno } from '../nuvem/calendario';
import { DURACAO_PADRAO } from './agenda';
import { ehFeriadoNacional } from './listaEspera';

/** O que ocupa o horário, só com começo e fim (ADR 0028, item 3). */
export function ocupadosDe(
  pacientes: readonly PacienteLista[],
  externos: readonly CompromissoExterno[],
  de: string,
  ate: string,
): Ocupado[] {
  const r: Ocupado[] = [];
  for (const p of pacientes)
    for (const s of p.sessoes) {
      if (!s.data || !s.hora_inicio || s.presenca === 'falta_justificada') continue;
      if (s.data < somarDiasIso(de, -1) || s.data > ate) continue;
      const [h, m] = s.hora_inicio.split(':').map(Number) as [number, number];
      const fimMin = h * 60 + m + (s.duracao_min ?? DURACAO_PADRAO);
      const dia = somarDiasIso(s.data, Math.floor(fimMin / 1440));
      const resto = fimMin % 1440;
      r.push({
        inicio: `${s.data}T${s.hora_inicio.slice(0, 5)}`,
        fim: `${dia}T${String(Math.floor(resto / 60)).padStart(2, '0')}:${String(resto % 60).padStart(2, '0')}`,
      });
    }
  for (const e of externos) {
    if (e.livre) continue;
    if (e.diaInteiro) {
      const ini = e.inicio.slice(0, 10);
      const fim = e.fim.slice(0, 10) > ini ? e.fim.slice(0, 10) : somarDiasIso(ini, 1);
      r.push({ inicio: `${ini}T00:00`, fim: `${fim}T00:00` });
    } else r.push({ inicio: e.inicio.slice(0, 16), fim: e.fim.slice(0, 16) });
  }
  return r;
}

export type PerfilParaPublicar = {
  nome: string;
  crp: string;
  cor: string | null;
  /** Miniatura da foto (`data:image/jpeg`), se ela cadastrou uma. */
  foto?: string | undefined;
};

/** A publicação inteira, como vai ao servidor (e nada mais). */
export function montarPublicacao(a: {
  config: ConfigAgendaPublica;
  perfil: PerfilParaPublicar;
  horario: HorarioAtendimento;
  ocupados: readonly Ocupado[];
  agora?: Date;
}) {
  const mascara: Mascara = a.config.ligada
    ? calcularMascara({
        horario: a.horario,
        ocupados: a.ocupados,
        modo: a.config.modo,
        ...(a.agora ? { agora: a.agora } : {}),
        ehFeriadoNacional,
      })
    : { v: 1, duracao: a.horario.regras.duracaoMin, dias: [] };
  return {
    perfil: {
      nome: a.perfil.nome,
      titulo: a.config.titulo,
      crp: a.perfil.crp,
      apresentacao: a.config.apresentacao,
      cor: a.perfil.cor,
      ...(a.perfil.foto ? { foto: a.perfil.foto } : {}),
    },
    modo: a.config.modo,
    regras: {
      antecedenciaHoras: a.horario.regras.antecedenciaHoras,
      diasAFrente: a.horario.regras.diasAFrente,
      pedidosPorSemana: a.horario.regras.pedidosPorSemana,
      guardaMeses: a.config.guardaMeses,
      reserva: a.config.reserva,
    },
    whatsapp: a.config.whatsapp,
    modelo: a.config.modelo,
    links: a.config.links.map((l) => ({ id: l.id, ativo: l.ativo })),
    mascara,
  };
}
