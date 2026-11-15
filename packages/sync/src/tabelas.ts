// O que sincroniza e como. Toda tabela com dados do consultório entra; o registro de alterações,
// a fila e o estado do próprio aparelho (sync_local) nunca entram.

export type RegraTabela = {
  /**
   * Colunas que identificam a linha em todos os aparelhos, quando não é o `id`. Ex.: duas pessoas
   * podem criar a mesma configuração offline, cada uma com um `id` diferente: o que vale é a `chave`.
   */
  chave?: readonly string[];
  /**
   * Texto clínico: num conflito, as duas versões ficam e a tela avisa (nunca "o último vence").
   */
  clinicas?: readonly string[];
  /** Condição (SQL sobre `NEW`) para NÃO sincronizar a linha: coisas que são só deste aparelho. */
  local?: string;
};

export const TABELAS_SYNC: Readonly<Record<string, RegraTabela>> = {
  pacientes: {},
  convenios: {},
  contatos_emergencia: {},
  profissionais: {},
  agenda_eventos: {},
  sessoes: { clinicas: ['objetivo', 'evolucao', 'observacoes', 'transcricao'] },
  modelos_formulario: {},
  secoes_formulario: {},
  campos_formulario: {},
  // Duas fotos da mesma versão (dois aparelhos sem internet) são a mesma linha.
  versoes_formulario: { chave: ['modelo_id', 'versao'] },
  respostas_formulario: {},
  valores_resposta: { chave: ['resposta_id', 'campo_id'], clinicas: ['valor_texto'] },
  questionarios: {},
  aplicacoes_questionario: { clinicas: ['observacoes'] },
  // Pacotes e mensalidades (grupo fiscal, 06/11): dinheiro, nada clínico.
  pacotes: {},
  parcelas_pacote: {},
  // Clínico (06/11): metas do plano, nota de progresso por sessão, aliança e horas de supervisão.
  metas_terapeuticas: { clinicas: ['texto', 'indicador'] },
  progresso_metas: { chave: ['meta_id', 'sessao_id'] },
  aliancas_sessao: { chave: ['sessao_id'] },
  horas_supervisao: {},
  modelos_documento: {},
  // A observação da devolutiva é texto clínico (grupo C, documentos do CFP).
  documentos_emitidos: { clinicas: ['devolutiva_obs'] },
  rede_contatos: {},
  arquivos: {},
  // Despesas, impostos e formação (grupo B, 06/11/2026).
  despesas: {},
  formacoes: {},
  configuracoes: {
    chave: ['chave'],
    // Rascunhos e a data do último backup são deste aparelho.
    local: "NEW.chave LIKE 'rascunho:%' OR NEW.chave LIKE 'backup.%' OR NEW.chave LIKE 'sync.%'",
  },
  paineis: {},
  // ─── Conformidade (grupo G): pasta restrita, guarda/LGPD por paciente e o que foi apagado de vez.
  anexos_restritos: { clinicas: ['observacoes'] },
  conformidade_pacientes: { chave: ['paciente_id'], clinicas: ['online_justificativa'] },
  registros_apagados: { chave: ['tabela', 'registro_id'] },
  importacoes_legado: {},
  legado_linhas: {},
  dispositivos: {},
  // Envelope cifrado (ADR 0026): o pedido leva a chave privada para qualquer aparelho do
  // consultório poder abrir a resposta; o diário é um registro por dia do paciente.
  pedidos_paciente: { clinicas: ['resposta'] },
  diario_humor: { chave: ['paciente_id', 'data'], clinicas: ['nota'] },
  // Área do paciente (ADR 0029): uma ligação por paciente (dois aparelhos convidando ao mesmo
  // tempo dão a mesma linha); a fila de envelopes já selados vai para qualquer aparelho mandar.
  area_paciente: { chave: ['paciente_id'] },
  caixa_saida: {},
  // Grupo F (06/11): lista de espera e autorizações dos convênios.
  lista_espera: {},
  autorizacoes_convenio: {},
  // Agenda pública (ADR 0028): o pedido entra pelo id do envio, igual em todos os aparelhos.
  pedidos_horario: {},
  // Fase 7: a conta (id = código embaralhado) e a reserva (id = o do servidor) têm id fixo.
  contas_agenda: {},
  reservas_agenda: {},
};

export const ehClinica = (tabela: string, campo: string) =>
  TABELAS_SYNC[tabela]?.clinicas?.includes(campo) ?? false;

/** Pares tabela/campo de texto clínico. */
export const CAMPOS_CLINICOS: readonly { tabela: string; campo: string }[] = Object.entries(
  TABELAS_SYNC,
).flatMap(([tabela, r]) => (r.clinicas ?? []).map((campo) => ({ tabela, campo })));
