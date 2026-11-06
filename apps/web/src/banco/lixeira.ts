// Lixeira: o que foi "apagado" continua no banco (prazo de guarda do CFP) e pode voltar. Daqui
// também sai de vez (conformidade.ts › apagarDeVez), com a trava dos 5 anos.
import { type Banco, emTransacao } from '@psixia/db';
import { avisoDeGuarda, guardas } from './conformidade';

type Comum = {
  id: string;
  titulo: string;
  detalhe: string;
  excluidoEm: string;
  /**
   * Ainda nos 5 anos de guarda (Res. CFP 01/2009): até quando. `null` = pode apagar de vez sem
   * aviso.
   */
  guardaAte: string | null;
  /** O paciente pediu a exclusão (LGPD): a partir de quando pode apagar. */
  pedidoExclusao: string | null;
};

export type ItemLixeira =
  | (Comum & { tipo: 'paciente' })
  | (Comum & { tipo: 'sessao' })
  | (Comum & { tipo: 'anexo' });

const NAO_APAGADO = (tabela: string, coluna: string) =>
  `NOT EXISTS (SELECT 1 FROM registros_apagados r WHERE r.tabela = '${tabela}' AND r.registro_id = ${coluna})`;

const dataBr = (d: string | null) => (d ? d.split('-').reverse().join('/') : 'sem data');

export function listarLixeira(banco: Banco, hoje?: string): ItemLixeira[] {
  const dia = hoje ?? new Date().toISOString().slice(0, 10);
  const guarda = guardas(banco, dia);
  const ate = (pacienteId: string) => {
    const g = guarda.get(pacienteId);
    return g?.protegido ? g.guardaAte : null;
  };
  const pedidos = new Map(
    banco
      .all<{ paciente_id: string; a: string }>(
        `SELECT paciente_id, exclusao_a_partir_de AS a FROM conformidade_pacientes
          WHERE excluido_em IS NULL AND exclusao_a_partir_de IS NOT NULL`,
      )
      .map((l) => [l.paciente_id, l.a]),
  );
  const pacientes = banco
    .all<{ id: string; nome: string; codigo: string; excluido_em: string }>(
      `SELECT id, nome, codigo, excluido_em FROM pacientes
        WHERE excluido_em IS NOT NULL AND ${NAO_APAGADO('pacientes', 'pacientes.id')}`,
    )
    .map(
      (p): ItemLixeira => ({
        tipo: 'paciente',
        id: p.id,
        titulo: p.nome,
        detalhe: p.codigo,
        excluidoEm: p.excluido_em,
        guardaAte: ate(p.id),
        pedidoExclusao: pedidos.get(p.id) ?? null,
      }),
    );
  // Sessões de paciente que também está na lixeira voltam junto com ele.
  const sessoes = banco
    .all<{
      id: string;
      paciente_id: string;
      nome: string;
      data: string | null;
      hora: string | null;
      excluido_em: string;
    }>(
      `SELECT s.id, s.paciente_id, p.nome, s.data, s.hora_inicio AS hora, s.excluido_em
         FROM sessoes s JOIN pacientes p ON p.id = s.paciente_id
        WHERE s.excluido_em IS NOT NULL AND p.excluido_em IS NULL
          AND ${NAO_APAGADO('sessoes', 's.id')}`,
    )
    .map(
      (s): ItemLixeira => ({
        tipo: 'sessao',
        id: s.id,
        titulo: s.nome,
        detalhe: `Sessão ${dataBr(s.data)}${s.hora ? ` · ${s.hora}` : ''}`,
        excluidoEm: s.excluido_em,
        // Horário futuro sem nada escrito não é registro: sai sem aviso.
        guardaAte:
          avisoDeGuarda(banco, { sessaoIds: [s.id] }, dia).length > 0 ? ate(s.paciente_id) : null,
        pedidoExclusao: pedidos.get(s.paciente_id) ?? null,
      }),
    );
  const anexos = banco
    .all<{
      id: string;
      paciente_id: string;
      nome: string;
      titulo: string;
      data: string | null;
      excluido_em: string;
    }>(
      `SELECT a.id, a.paciente_id, p.nome, a.titulo, a.data, a.excluido_em
         FROM anexos_restritos a JOIN pacientes p ON p.id = a.paciente_id
        WHERE a.excluido_em IS NOT NULL AND p.excluido_em IS NULL
          AND ${NAO_APAGADO('anexos_restritos', 'a.id')}`,
    )
    .map(
      (a): ItemLixeira => ({
        tipo: 'anexo',
        id: a.id,
        titulo: a.nome,
        detalhe: `Pasta restrita: ${a.titulo}${a.data ? ` (${dataBr(a.data)})` : ''}`,
        excluidoEm: a.excluido_em,
        guardaAte: ate(a.paciente_id),
        pedidoExclusao: pedidos.get(a.paciente_id) ?? null,
      }),
    );
  return [...pacientes, ...sessoes, ...anexos].sort((a, b) =>
    b.excluidoEm.localeCompare(a.excluidoEm),
  );
}

const TABELA: Record<ItemLixeira['tipo'], string> = {
  paciente: 'pacientes',
  sessao: 'sessoes',
  anexo: 'anexos_restritos',
};

export function restaurarDaLixeira(
  banco: Banco,
  item: { tipo: ItemLixeira['tipo']; id: string },
  agora = new Date(),
): void {
  const tabela = TABELA[item.tipo];
  emTransacao(banco, () => {
    banco.run(`UPDATE ${tabela} SET excluido_em = NULL, atualizado_em = ? WHERE id = ?`, [
      agora.toISOString(),
      item.id,
    ]);
  });
}
