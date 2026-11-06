// Lixeira: o que foi "apagado" continua no banco (prazo de guarda do CFP) e pode voltar.
import { hojeLocal, type Presenca } from '@psixia/core';
import { type Banco, emTransacao } from '@psixia/db';
import { DURACAO_PADRAO, sessoesNoHorario } from '../app/agenda';
import { somarDias } from '../app/analises';
import type { PacienteLista } from './consultas';
import { ErroValidacao } from './pacientes';

type Comum = {
  id: string;
  titulo: string;
  detalhe: string;
  excluidoEm: string;
  /** O dia em que foi para a lixeira, no relógio do aparelho (o `excluidoEm` é UTC). */
  diaExcluido: string;
};
export type ItemLixeira = ({ tipo: 'paciente' } & Comum) | ({ tipo: 'sessao' } & Comum);

const diaLocal = (iso: string) => hojeLocal(new Date(iso));

export function listarLixeira(banco: Banco): ItemLixeira[] {
  const pacientes = banco
    .all<{ id: string; nome: string; codigo: string; excluido_em: string }>(
      'SELECT id, nome, codigo, excluido_em FROM pacientes WHERE excluido_em IS NOT NULL',
    )
    .map(
      (p): ItemLixeira => ({
        tipo: 'paciente',
        id: p.id,
        titulo: p.nome,
        detalhe: p.codigo,
        excluidoEm: p.excluido_em,
        diaExcluido: diaLocal(p.excluido_em),
      }),
    );
  // Sessões de paciente que também está na lixeira voltam junto com ele.
  const sessoes = banco
    .all<{
      id: string;
      nome: string;
      data: string | null;
      hora: string | null;
      excluido_em: string;
    }>(
      `SELECT s.id, p.nome, s.data, s.hora_inicio AS hora, s.excluido_em
         FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
        WHERE s.excluido_em IS NOT NULL AND p.excluido_em IS NULL`,
    )
    .map(
      (s): ItemLixeira => ({
        tipo: 'sessao',
        id: s.id,
        titulo: s.nome,
        detalhe: `Sessão ${s.data ? s.data.split('-').reverse().join('/') : 'sem data'}${s.hora ? ` · ${s.hora}` : ''}`,
        excluidoEm: s.excluido_em,
        diaExcluido: diaLocal(s.excluido_em),
      }),
    );
  return [...pacientes, ...sessoes].sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
}

/**
 * A sessão cancelada (que foi para a lixeira) é de hoje ou depois e o horário dela já foi dado a
 * outra sessão: restaurar marcaria duas no mesmo horário (e a cópia levaria as duas para o Google).
 * Mesma trava de "Agendar nova sessão".
 */
function conferirHorarioLivre(banco: Banco, id: string, agora: Date) {
  const s = banco.all<{
    data: string | null;
    hora_inicio: string | null;
    duracao_min: number | null;
    presenca: string | null;
  }>('SELECT data, hora_inicio, duracao_min, presenca FROM sessoes WHERE id = ?', [id])[0];
  if (!s?.data || !s.hora_inicio || s.data < hojeLocal(agora)) return;
  if (s.presenca === 'falta_justificada') return;
  const outras = banco.all<{
    id: string;
    paciente_id: string;
    nome: string;
    data: string;
    hora_inicio: string | null;
    duracao_min: number | null;
    presenca: Presenca | null;
  }>(
    `SELECT s.id, s.paciente_id, p.nome, s.data, s.hora_inicio, s.duracao_min, s.presenca
       FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
      WHERE s.excluido_em IS NULL AND p.excluido_em IS NULL AND s.id <> ?
        AND s.data BETWEEN ? AND ?`,
    [id, somarDias(s.data, -1), somarDias(s.data, 1)],
  );
  const porPaciente = new Map<string, PacienteLista>();
  for (const o of outras) {
    const p = porPaciente.get(o.paciente_id) ?? {
      id: o.paciente_id,
      codigo: '',
      nome: o.nome,
      cpf: null,
      status: 'ativo',
      nascimento: null,
      alertas: [],
      sessoes: [],
    };
    p.sessoes.push({
      id: o.id,
      data: o.data,
      hora_inicio: o.hora_inicio,
      duracao_min: o.duracao_min === null ? null : Number(o.duracao_min),
      presenca: o.presenca,
      paga: null,
      valor_centavos: null,
    });
    porPaciente.set(o.paciente_id, p);
  }
  const travadas = sessoesNoHorario(
    [...porPaciente.values()],
    s.data,
    s.hora_inicio,
    s.duracao_min === null ? DURACAO_PADRAO : Number(s.duracao_min),
  );
  if (travadas.length)
    throw new ErroValidacao({
      horario: `Esse horário já está reservado (${travadas
        .map((c) => `${c.paciente.nome} às ${c.hora_inicio}`)
        .join(', ')}). Mude essa outra sessão de horário antes de restaurar esta.`,
    });
}

export function restaurarDaLixeira(
  banco: Banco,
  item: { tipo: ItemLixeira['tipo']; id: string },
  agora = new Date(),
): void {
  const tabela = item.tipo === 'paciente' ? 'pacientes' : 'sessoes';
  emTransacao(banco, () => {
    if (item.tipo === 'sessao') conferirHorarioLivre(banco, item.id, agora);
    banco.run(`UPDATE ${tabela} SET excluido_em = NULL, atualizado_em = ? WHERE id = ?`, [
      agora.toISOString(),
      item.id,
    ]);
  });
}
