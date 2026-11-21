// O que as telas da sincronização precisam saber do banco: se está ligada, quais aparelhos fazem
// parte do consultório e os conflitos de texto clínico com o contexto (paciente, data, campo).
import { type Banco, valor } from '@psixia/db';
import {
  type Conflito,
  contarConflitos,
  identidadeDoAparelho,
  listarConflitos,
  ultimaSincronizacao,
} from '@psixia/sync';

export type AparelhoSync = {
  id: string;
  nome: string;
  pareadoEm: string;
  desligadoEm: string | null;
  esteAparelho: boolean;
};

export type SituacaoSync = {
  ligada: boolean;
  aparelho: { id: string; nome: string } | null;
  ultima: string | null;
  pendentes: number;
  conflitos: number;
  aparelhos: AparelhoSync[];
};

export function situacaoSync(banco: Banco): SituacaoSync {
  const eu = identidadeDoAparelho(banco);
  const aparelhos = banco
    .all<{ id: string; nome: string; pareado_em: string; revogado_em: string | null }>(
      'SELECT id, nome, pareado_em, revogado_em FROM dispositivos WHERE excluido_em IS NULL ORDER BY pareado_em',
    )
    .map((a) => ({
      id: a.id,
      nome: a.nome,
      pareadoEm: a.pareado_em,
      desligadoEm: a.revogado_em,
      esteAparelho: a.id === eu?.id,
    }));
  return {
    ligada: eu !== null,
    aparelho: eu ? { id: eu.id, nome: eu.nome } : null,
    ultima: ultimaSincronizacao(banco),
    pendentes: eu
      ? Number(
          valor(
            banco,
            'SELECT count(*) FROM alteracoes WHERE dispositivo_id = ? AND enviada_em IS NULL',
            [eu.id],
          ) ?? 0,
        )
      : 0,
    conflitos: eu ? contarConflitos(banco) : 0,
    aparelhos,
  };
}

export type ConflitoTela = Omit<Conflito, 'versoes'> & {
  pacienteId: string | null;
  paciente: string;
  /** O que está em conflito, em português: "Evolução da sessão de 21/10/2026". */
  onde: string;
  versoes: (Conflito['versoes'][number] & { nomeAparelho: string })[];
};

const ROTULOS: Record<string, string> = {
  evolucao: 'Evolução',
  objetivo: 'Objetivo',
  observacoes: 'Observações',
  transcricao: 'Transcrição',
};

const dataBr = (iso: string | null) => (iso ? iso.split('-').reverse().join('/') : 'sem data');

export function conflitosComContexto(banco: Banco): ConflitoTela[] {
  const nomes = new Map(
    banco
      .all<{ id: string; nome: string }>('SELECT id, nome FROM dispositivos')
      .map((d) => [d.id, d.nome]),
  );
  return listarConflitos(banco).map((c) => {
    let pacienteId: string | null = null;
    let paciente = '(paciente não encontrado)';
    let onde = c.campo;
    if (c.tabela === 'sessoes') {
      const s = banco.all<{ paciente_id: string; nome: string | null; data: string | null }>(
        `SELECT s.paciente_id, p.nome, s.data FROM sessoes s LEFT JOIN pacientes p ON p.id = s.paciente_id
          WHERE s.id = ?`,
        [c.registro],
      )[0];
      pacienteId = s?.paciente_id ?? null;
      paciente = s?.nome ?? paciente;
      onde = `${ROTULOS[c.campo] ?? c.campo} da sessão de ${dataBr(s?.data ?? null)}`;
    } else if (c.tabela === 'valores_resposta') {
      const [respostaId, campoId] = JSON.parse(c.registro) as [string, string];
      const r = banco.all<{ paciente_id: string; nome: string | null; modelo: string | null }>(
        `SELECT r.paciente_id, p.nome, m.nome AS modelo FROM respostas_formulario r
           LEFT JOIN pacientes p ON p.id = r.paciente_id
           LEFT JOIN modelos_formulario m ON m.id = r.modelo_id
          WHERE r.id = ?`,
        [respostaId],
      )[0];
      const rotulo = valor<string>(banco, 'SELECT rotulo FROM campos_formulario WHERE id = ?', [
        campoId,
      ]);
      pacienteId = r?.paciente_id ?? null;
      paciente = r?.nome ?? paciente;
      onde = `${r?.modelo ?? 'Prontuário'}: ${rotulo ?? 'campo'}`;
    }
    return {
      ...c,
      pacienteId,
      paciente,
      onde,
      versoes: c.versoes.map((v) => ({
        ...v,
        nomeAparelho: nomes.get(v.aparelho) ?? 'outro aparelho',
      })),
    };
  });
}
