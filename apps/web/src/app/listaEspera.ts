// Lista de espera e horários livres (Grupo F, pedido do Bruno, 06/11). Quando um horário fica livre
// (uma sessão cancelada ou um horário vazio dentro do horário de atendimento), a Agenda mostra quem
// da lista combina com ele e deixa avisar pelo WhatsApp ou pelo e-mail, com o texto pronto. Nada sai
// sozinho: a psicóloga revisa e decide. Tudo puro (sem banco, sem tela) para testar.

import { type HorarioAtendimento, horariosOferecidos, paraHora } from '@psixia/core';
import type { PacienteLista } from '../banco/consultas';
import type { Espera, Prioridade, Turno } from '../banco/listaEspera';
import type { CompromissoExterno } from '../nuvem/calendario';
import { diaDaSemana, externosDoDia, minutos, sessoesNoHorario } from './agenda';
import { diaPorExtenso, primeiroNome } from './avisoSessao';
import { feriados } from './capacidade';

export const NOME_TURNO: Record<Turno, string> = {
  manha: 'Manhã',
  tarde: 'Tarde',
  noite: 'Noite',
};
export const NOME_PRIORIDADE: Record<Prioridade, string> = {
  alta: 'Alta',
  normal: 'Normal',
  baixa: 'Baixa',
};
export const DIAS_CURTOS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** Manhã até 11:59, tarde até 17:59, noite depois. */
export function turnoDe(hora: string): Turno {
  const m = minutos(hora);
  if (m < 12 * 60) return 'manha';
  if (m < 18 * 60) return 'tarde';
  return 'noite';
}

/** A pessoa aceita este dia e esta hora (sem preferência = aceita qualquer um). */
export function combina(e: Pick<Espera, 'dias' | 'turnos'>, data: string, hora: string): boolean {
  if (e.dias.length && !e.dias.includes(diaDaSemana(data))) return false;
  if (e.turnos.length && !e.turnos.includes(turnoDe(hora))) return false;
  return true;
}

const ORDEM_PRIORIDADE: Record<Prioridade, number> = { alta: 0, normal: 1, baixa: 2 };

/** Quem ainda espera, na ordem de chamar: prioridade, depois quem entrou primeiro. */
export function naFila(lista: readonly Espera[]): Espera[] {
  return lista
    .filter((e) => !e.resolvidoEm)
    .sort(
      (a, b) =>
        ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade] ||
        a.entrada.localeCompare(b.entrada),
    );
}

/** Quem da lista combina com o horário, já na ordem de chamar. */
export function sugestoes(lista: readonly Espera[], data: string, hora: string): Espera[] {
  return naFila(lista).filter((e) => combina(e, data, hora));
}

/** `14:00` + 60 → `15:00`. */
export const somarHora = (hora: string, min: number) => {
  const t = minutos(hora) + min;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * Os horários vazios de um dia dentro do horário de atendimento: os horários oferecidos (a grade de
 * cada período, com a duração e o intervalo das regras, sem bater em pausa), sem sessão marcada (a
 * falta justificada libera o horário) e sem compromisso ocupado do Google ou do Outlook. Folga,
 * férias, feriado (e feriado nacional, se ela não atende neles) e dia fora do atendimento não têm
 * horário livre; hoje, só os que ainda vêm (`agoraMin`: minutos desde a meia-noite).
 */
export function horariosLivres(
  pacientes: readonly PacienteLista[],
  externos: readonly CompromissoExterno[],
  horario: HorarioAtendimento | null,
  dia: string,
  hoje: string,
  agoraMin = 0,
): string[] {
  if (!horario || dia < hoje) return [];
  const ocupados = externosDoDia(externos, dia);
  if (ocupados.diaInteiro.some((e) => !e.livre)) return [];
  const duracao = horario.regras.duracaoMin;
  const r: string[] = [];
  for (const ini of horariosOferecidos(horario, dia, ehFeriadoNacional)) {
    const hora = paraHora(ini);
    if (dia === hoje && ini <= agoraMin) continue;
    if (sessoesNoHorario(pacientes, dia, hora, duracao).length) continue;
    const fim = ini + duracao;
    if (ocupados.comHora.some((x) => !x.e.livre && x.inicio < fim && ini < x.fim)) continue;
    r.push(hora);
  }
  return r;
}

/** Feriado nacional (Carnaval, Corpus Christi e os fixos), pela mesma lista da capacidade. */
export const ehFeriadoNacional = (dia: string) => feriados(Number(dia.slice(0, 4))).has(dia);

/** O aviso de horário livre para quem está na lista (sem nada clínico, sem preço). */
export function textoAvisoEspera(a: {
  nome: string;
  data: string;
  hora: string;
  profissional?: string | null;
}): string {
  const linhas = [
    `Olá, ${primeiroNome(a.nome)}! Tudo bem? Abriu um horário na ${diaPorExtenso(a.data)} às ${a.hora}.`,
    'Você ainda tem interesse? Se quiser, me responda por aqui que eu reservo para você.',
  ];
  if (a.profissional?.trim()) linhas.push('', a.profissional.trim());
  return linhas.join('\n');
}

/** "seg, qua · manhã" ou "qualquer dia e horário". */
export function preferenciaTexto(e: Pick<Espera, 'dias' | 'turnos'>): string {
  const dias = e.dias.map((d) => DIAS_CURTOS[d]).join(', ');
  const turnos = e.turnos.map((t) => NOME_TURNO[t].toLowerCase()).join(', ');
  if (!dias && !turnos) return 'qualquer dia e horário';
  return [dias || 'qualquer dia', turnos || 'qualquer horário'].join(' · ');
}

/** O celular da pessoa normalizado para o WhatsApp (`5511999999999`), ou `null`. */
export function celularWhatsApp(
  e: Pick<Espera, 'celular' | 'pacienteId'>,
  pacientes: readonly PacienteLista[],
): string | null {
  const doPaciente = e.pacienteId ? pacientes.find((p) => p.id === e.pacienteId)?.celular : null;
  if (doPaciente) return doPaciente;
  const d = (e.celular ?? '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) return `+55${d}`;
  if (d.length >= 12 && d.startsWith('55')) return `+${d}`;
  return null;
}

/** O e-mail da pessoa (o do cadastro do paciente, se a lista não tem). */
export function emailDe(
  e: Pick<Espera, 'email' | 'pacienteId'>,
  pacientes: readonly PacienteLista[],
): string | null {
  if (e.email) return e.email;
  return (e.pacienteId && pacientes.find((p) => p.id === e.pacienteId)?.email) || null;
}
