// Lixeira: o que foi "apagado" continua no banco (prazo de guarda do CFP) e pode voltar.
import { type Banco, emTransacao } from '@psieasy/db';

export type ItemLixeira =
  | { tipo: 'paciente'; id: string; titulo: string; detalhe: string; excluidoEm: string }
  | { tipo: 'sessao'; id: string; titulo: string; detalhe: string; excluidoEm: string };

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
      }),
    );
  return [...pacientes, ...sessoes].sort((a, b) => b.excluidoEm.localeCompare(a.excluidoEm));
}

export function restaurarDaLixeira(
  banco: Banco,
  item: { tipo: ItemLixeira['tipo']; id: string },
  agora = new Date(),
): void {
  const tabela = item.tipo === 'paciente' ? 'pacientes' : 'sessoes';
  emTransacao(banco, () => {
    banco.run(`UPDATE ${tabela} SET excluido_em = NULL, atualizado_em = ? WHERE id = ?`, [
      agora.toISOString(),
      item.id,
    ]);
  });
}
