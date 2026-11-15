// Apagar o banco atual (Configurações › Banco de dados): some tudo o que é de paciente, e o
// consultório fica como novo, com as configurações dele (dados profissionais, modelos, formulários,
// convênios, identidade, campanhas). Serve para recomeçar, ou para trocar o banco de exemplo pelo
// real. Não passa pela lixeira: o que sai daqui só volta por um backup.
import { type Banco, emTransacao, valor } from '@psixia/db';
import { condicaoDaLista } from './itensConfig';

/** As tabelas com dados de pacientes, na ordem em que podem ser esvaziadas (filhas antes). */
export const TABELAS_DE_PACIENTES = [
  // Conformidade (grupo G): pasta restrita, pedido de exclusão/atendimento online e as lápides.
  'anexos_restritos',
  'conformidade_pacientes',
  'registros_apagados',
  'parcelas_pacote',
  'pacotes',
  'progresso_metas',
  'aliancas_sessao',
  'metas_terapeuticas',
  'aplicacoes_questionario',
  'caixa_saida',
  'area_paciente',
  'pedidos_paciente',
  'diario_humor',
  // Grupo F (06/11).
  'autorizacoes_convenio',
  'lista_espera',
  'reservas_agenda',
  'contas_agenda',
  'pedidos_horario',
  'valores_resposta',
  'respostas_formulario',
  'contatos_emergencia',
  'documentos_emitidos',
  'sessoes',
  'agenda_eventos',
  'pacientes',
  // A cópia fiel do banco antigo e o registro das importações (sem ele, o mesmo arquivo pode ser
  // importado de novo).
  'legado_linhas',
  'importacoes_legado',
  // O histórico de alterações da sincronização guarda valores antigos dos campos (texto clínico).
  'alteracoes',
  'alteracoes_fila',
] as const;

/**
 * Configurações que citam pacientes: rascunhos de sessão e o registro de contatos das campanhas
 * (a lista inteira da versão anterior e as linhas de cada item).
 */
const CONFIGURACOES_DE_PACIENTES = `chave LIKE 'rascunho:%' OR ${condicaoDaLista('campanhas.contatos')} OR ${condicaoDaLista('campanhas.naoContatar')}`;

export type ApagadoDoBanco = { pacientes: number; sessoes: number };

/** Quantos pacientes e sessões (incluindo os da lixeira) seriam apagados. */
export function contarDadosDePacientes(banco: Banco): ApagadoDoBanco {
  return {
    pacientes: valor<number>(banco, 'SELECT count(*) FROM pacientes') ?? 0,
    sessoes: valor<number>(banco, 'SELECT count(*) FROM sessoes') ?? 0,
  };
}

/** Apaga de vez todos os dados de pacientes. Quem chama cuida da sincronização. */
export function apagarDadosDePacientes(banco: Banco): ApagadoDoBanco {
  const antes = contarDadosDePacientes(banco);
  emTransacao(banco, () => {
    for (const t of TABELAS_DE_PACIENTES) banco.run(`DELETE FROM ${t}`);
    // Os PDFs assinados que a psicóloga anexou aos documentos emitidos (grupo C).
    banco.run("DELETE FROM arquivos WHERE tipo = 'documento_assinado'");
    banco.run(`DELETE FROM configuracoes WHERE ${CONFIGURACOES_DE_PACIENTES}`);
  });
  return antes;
}
