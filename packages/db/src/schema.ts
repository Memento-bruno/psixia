// Tabelas do Psixia (plano de arquitetura §5.4). Fonte única: as migrações SQL em drizzle/ são
// geradas a partir deste arquivo com `pnpm --filter @psixia/db db:gerar`.
//
// Convenções (plano §5.1):
// - `id` é UUIDv7 em texto; quem referencia outra tabela guarda esse `id`.
// - Datas sem hora em ISO `AAAA-MM-DD`; carimbos de tempo em ISO UTC (`2026-10-20T21:49:15.000Z`).
// - Dinheiro em centavos inteiros. Booleanos 0/1 com CHECK.
// - Nada é apagado de verdade: `excluido_em` marca a exclusão (a "lápide" que a sincronização leva).
// - Nomes de colunas em português e snake_case, iguais aos documentos do projeto.
import { sql } from 'drizzle-orm';
import {
  type AnySQLiteColumn,
  blob,
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** Colunas de controle de toda tabela que sincroniza (plano §5.3). */
const controle = {
  id: text().primaryKey(),
  criado_em: text().notNull(),
  atualizado_em: text().notNull(),
  excluido_em: text(),
};

const booleano = (nome: string) => integer(nome, { mode: 'boolean' });

/** CHECK de 0/1 para colunas booleanas (o SQLite aceitaria qualquer número). */
const checarBooleano = (tabela: string, coluna: string, permiteNulo = true) =>
  check(
    `${tabela}_${coluna}_booleano`,
    permiteNulo
      ? sql`${sql.identifier(coluna)} IS NULL OR ${sql.identifier(coluna)} IN (0, 1)`
      : sql`${sql.identifier(coluna)} IN (0, 1)`,
  );

const checarLista = (tabela: string, coluna: string, valores: readonly string[]) =>
  check(
    `${tabela}_${coluna}_valido`,
    sql`${sql.identifier(coluna)} IS NULL OR ${sql.identifier(coluna)} IN (${sql.raw(
      valores.map((v) => `'${v}'`).join(', '),
    )})`,
  );

export const STATUS_PACIENTE = ['ativo', 'inativo', 'alta'] as const;
export const PRESENCA = ['presente', 'falta', 'falta_justificada'] as const;
export const TIPOS_MODELO_FORMULARIO = ['anamnese', 'historico', 'outro'] as const;
export const TIPOS_CAMPO = [
  'texto_curto',
  'texto_longo',
  'sim_nao',
  'sim_nao_detalhe',
  'escolha_unica',
  'multipla_escolha',
  'data',
  'numero',
  'escala',
  'lista_medicamentos',
  'instrucao',
] as const;

// ─── Cadastro ────────────────────────────────────────────────────────────────────────────────

export const pacientes = sqliteTable(
  'pacientes',
  {
    ...controle,
    /** Código humano (`P000123`). Os migrados mantêm o código do app antigo. Não é chave. */
    codigo: text().notNull(),
    nome: text().notNull(),
    nascimento: text(),
    /** 0 quando a data veio do valor padrão do app antigo (01/01/2000) ou está vazia. */
    nascimento_confirmado: booleano('nascimento_confirmado').notNull().default(false),
    sexo: text(),
    escolaridade: text(),
    profissao: text(),
    formacao: text(),
    nacionalidade: text(),
    naturalidade: text(),
    /** Só dígitos. */
    cpf: text(),
    email: text(),
    /** Como foi digitado. */
    celular: text(),
    /** Normalizado para WhatsApp (`+5511999999999`), quando possível. */
    celular_e164: text(),
    valor_sessao_centavos: integer(),
    cadastrado_em: text(),
    status: text({ enum: STATUS_PACIENTE }).notNull().default('ativo'),
    /**
     * Tipo de paciente (Particular, Convênio, Plataforma, Outro ou um que a psicóloga criou): o `id`
     * da lista em `configuracoes` (`pacientes.tipos`). Vazio = Particular (todos os migrados).
     */
    tipo: text(),
    /** O convênio ou a plataforma por onde o paciente chegou, quando o tipo tem cadastro. */
    convenio_id: text(),
    /**
     * Quem paga as sessões, quando não é o próprio paciente (o responsável de uma criança, por
     * exemplo): vai no recibo do Receita Saúde como pagador (grupo fiscal, 06/11). CPF só dígitos.
     */
    pagador_nome: text(),
    pagador_cpf: text(),
  },
  (t) => [
    index('pacientes_codigo').on(t.codigo),
    index('pacientes_nome').on(t.nome),
    index('pacientes_cpf').on(t.cpf),
    checarBooleano('pacientes', 'nascimento_confirmado', false),
    checarLista('pacientes', 'status', STATUS_PACIENTE),
  ],
);

/**
 * Convênios e plataformas (pedido do Bruno, 28/10): o que a psicóloga paga para receber pacientes.
 * A mensalidade e o desconto sobre cada sessão são o custo de aquisição de cliente no Financeiro.
 */
export const convenios = sqliteTable('convenios', {
  ...controle,
  nome: text().notNull(),
  /** O tipo de paciente a que pertence (`convenio`, `plataforma` ou um criado pela psicóloga). */
  tipo: text().notNull(),
  /** Quanto paga por mês para estar no convênio ou na plataforma. */
  mensalidade_centavos: integer(),
  /** Quanto o convênio ou a plataforma fica de cada sessão, em % do valor (ex.: 12.5). */
  desconto_percentual: real(),
  /** `AAAA-MM-DD`: a partir de quando a mensalidade e o desconto valem. */
  inicio: text().notNull(),
  /** `AAAA-MM-DD`: até quando valeram (saiu do convênio); vazio = continua. */
  fim: text(),
  /** Grupo F (06/11): registro da operadora na ANS (6 números), para a guia TISS. */
  registro_ans: text(),
  /** Grupo F (06/11): o código da psicóloga na operadora (o "código do prestador"). */
  codigo_prestador: text(),
});

export const contatos_emergencia = sqliteTable(
  'contatos_emergencia',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    nome: text(),
    telefone: text(),
    parentesco: text(),
  },
  (t) => [index('contatos_emergencia_paciente').on(t.paciente_id)],
);

export const profissionais = sqliteTable('profissionais', {
  ...controle,
  nome: text(),
  nascimento: text(),
  cpf: text(),
  cnpj: text(),
  crp: text(),
  email: text(),
  telefone: text(),
  endereco_logradouro: text(),
  endereco_numero: text(),
  endereco_cidade: text(),
  endereco_uf: text(),
  endereco_cep: text(),
  /** Pix (grupo fiscal, 06/11): a chave, o nome e a cidade do recebedor que vão no BR Code. */
  pix_chave: text(),
  pix_nome: text(),
  pix_cidade: text(),
  /** 1 = o recibo em PDF leva o QR do Pix (sem valor) para os próximos pagamentos. */
  pix_no_recibo: booleano('pix_no_recibo'),
});

// ─── Atendimento ─────────────────────────────────────────────────────────────────────────────

export const agenda_eventos = sqliteTable(
  'agenda_eventos',
  {
    ...controle,
    legado_id: integer(),
    titulo: text(),
    descricao: text(),
    /** `AAAA-MM-DD` ou `AAAA-MM-DDTHH:MM` (hora local do consultório). */
    inicio: text(),
    duracao_min: integer(),
    serie_id: text(),
    regra_recorrencia: text(),
    paciente_id: text().references(() => pacientes.id, { onDelete: 'set null' }),
  },
  (t) => [
    index('agenda_eventos_inicio').on(t.inicio),
    index('agenda_eventos_paciente').on(t.paciente_id),
  ],
);

export const sessoes = sqliteTable(
  'sessoes',
  {
    ...controle,
    legado_id: integer(),
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    data: text(),
    /** `HH:MM`. */
    hora_inicio: text(),
    duracao_min: integer(),
    objetivo: text(),
    evolucao: text(),
    observacoes: text(),
    /** Vazio quando ainda não marcado (o app antigo pré-marcava "Faltou"). */
    presenca: text({ enum: PRESENCA }),
    paga: booleano('paga'),
    valor_centavos: integer(),
    /** Sessão por vídeo: o app pede ao Google Agenda um link do Meet (vazio = presencial). */
    online: booleano('online'),
    /** O link da chamada: o do Meet, que o Google cria, ou um colado à mão. */
    link_reuniao: text(),
    /** O e-mail do paciente que recebe o convite do Google Agenda (vazio = sem convite). */
    convite_email: text(),
    /**
     * A transcrição automática da sessão (pedido do Bruno, 02/11), feita no próprio aparelho. Texto
     * clínico, como a evolução: fica no banco cifrado e só sai dele cifrado.
     */
    transcricao: text(),
    agenda_evento_id: text().references((): AnySQLiteColumn => agenda_eventos.id, {
      onDelete: 'set null',
    }),
    /**
     * Por onde veio esta sessão (pedido do Bruno, 29/10): o tipo e o convênio ou a plataforma só
     * desta sessão. Vazio = o do paciente (todas as sessões de antes, inclusive as do app antigo).
     */
    tipo: text(),
    convenio_id: text(),
    /**
     * Grupo F (06/11): quando o paciente confirmou a sessão a marcar (carimbo ISO). Vazio = ainda
     * não confirmou.
     */
    confirmada_em: text(),
    /**
     * Grupo fiscal (06/11). `pago_em`: o dia em que o dinheiro entrou (`AAAA-MM-DD`), preenchido ao
     * marcar paga e editável; vazio nas sessões antigas, que usam a data da sessão.
     * `receita_saude_em`: quando o recibo deste pagamento foi lançado no Receita Saúde.
     * `pacote_id`: a sessão consome um pacote; o dinheiro dela está nas parcelas do pacote.
     */
    pago_em: text(),
    receita_saude_em: text(),
    pacote_id: text(),
    // ─── NFS-e emitida (grupo meet-nfse, 06/11) ───
    /** O número da NFS-e emitida no Emissor Nacional para este pagamento e o dia em que marcou. */
    nfse_numero: text(),
    nfse_em: text(),
  },
  (t) => [
    index('sessoes_paciente_data').on(t.paciente_id, t.data),
    index('sessoes_data').on(t.data),
    checarBooleano('sessoes', 'paga'),
    checarLista('sessoes', 'presenca', PRESENCA),
  ],
);

// ─── Pacotes e mensalidades (grupo fiscal, 06/11) ────────────────────────────────────────────

export const TIPOS_PACOTE = ['sessoes', 'mensal'] as const;

/**
 * Um pacote do paciente: N sessões por um valor fechado, ou uma mensalidade por alguns meses. O
 * dinheiro fica nas parcelas; as sessões que consomem o pacote (`sessoes.pacote_id`) não somam o
 * próprio valor, para a receita não contar duas vezes.
 */
export const pacotes = sqliteTable(
  'pacotes',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    tipo: text({ enum: TIPOS_PACOTE }).notNull(),
    descricao: text(),
    /** Quantas sessões o pacote cobre (tipo `sessoes`). */
    sessoes_total: integer(),
    /** `AAAA-MM-DD`: a partir de quando as sessões consomem o pacote. */
    inicio: text().notNull(),
    /** `AAAA-MM-DD`: até quando (tipo `mensal`, o fim do último mês). */
    fim: text(),
    valor_total_centavos: integer().notNull(),
    encerrado_em: text(),
  },
  (t) => [
    index('pacotes_paciente').on(t.paciente_id, t.inicio),
    checarLista('pacotes', 'tipo', TIPOS_PACOTE),
  ],
);

/** As parcelas de um pacote: cada uma é um pagamento (e um recibo). */
export const parcelas_pacote = sqliteTable(
  'parcelas_pacote',
  {
    ...controle,
    pacote_id: text()
      .notNull()
      .references(() => pacotes.id, { onDelete: 'cascade' }),
    numero: integer().notNull(),
    /** `AAAA-MM-DD`. */
    vencimento: text().notNull(),
    valor_centavos: integer().notNull(),
    paga: booleano('paga').notNull().default(false),
    pago_em: text(),
    receita_saude_em: text(),
    // ─── NFS-e emitida (grupo meet-nfse, 06/11): como em `sessoes`. ───
    nfse_numero: text(),
    nfse_em: text(),
  },
  (t) => [
    index('parcelas_pacote_pacote').on(t.pacote_id, t.numero),
    checarBooleano('parcelas_pacote', 'paga', false),
  ],
);

// ─── Formulários (anamnese, histórico e os que o psicólogo criar; plano §6) ──────────────────

export const modelos_formulario = sqliteTable(
  'modelos_formulario',
  {
    ...controle,
    nome: text().notNull(),
    tipo: text({ enum: TIPOS_MODELO_FORMULARIO }).notNull(),
    versao: integer().notNull().default(1),
    padrao_psieasy: booleano('padrao_psieasy').notNull().default(false),
    arquivado_em: text(),
  },
  () => [
    checarBooleano('modelos_formulario', 'padrao_psieasy', false),
    checarLista('modelos_formulario', 'tipo', TIPOS_MODELO_FORMULARIO),
  ],
);

export const secoes_formulario = sqliteTable(
  'secoes_formulario',
  {
    ...controle,
    modelo_id: text()
      .notNull()
      .references(() => modelos_formulario.id, { onDelete: 'cascade' }),
    titulo: text().notNull(),
    /** Índice fracionário (`a0`, `a1`, `a0V`…): mover um item só muda esse item. */
    ordem: text().notNull(),
    arquivado_em: text(),
  },
  (t) => [index('secoes_formulario_modelo').on(t.modelo_id, t.ordem)],
);

export const campos_formulario = sqliteTable(
  'campos_formulario',
  {
    ...controle,
    modelo_id: text()
      .notNull()
      .references(() => modelos_formulario.id, { onDelete: 'cascade' }),
    secao_id: text().references(() => secoes_formulario.id, { onDelete: 'set null' }),
    rotulo: text().notNull(),
    ajuda: text(),
    tipo: text({ enum: TIPOS_CAMPO }).notNull(),
    /** JSON: opções de escolha, limites da escala etc. */
    opcoes: text(),
    obrigatorio: booleano('obrigatorio').notNull().default(false),
    ordem: text().notNull(),
    /** JSON: condição para mostrar o campo (`{"campo": "<id>", "igual": true}`). */
    mostrar_se: text(),
    /** Etiqueta mostrada no topo da ficha quando a resposta é "sim" (ex.: 💊). */
    alerta: text(),
    sensivel: booleano('sensivel').notNull().default(false),
    destacar_no_resumo: booleano('destacar_no_resumo').notNull().default(false),
    /** Nome da coluna do app antigo que originou o campo (liga o dado novo ao antigo para sempre). */
    chave_legado: text(),
    arquivado_em: text(),
  },
  (t) => [
    index('campos_formulario_modelo').on(t.modelo_id, t.ordem),
    index('campos_formulario_chave_legado').on(t.modelo_id, t.chave_legado),
    checarBooleano('campos_formulario', 'obrigatorio', false),
    checarBooleano('campos_formulario', 'sensivel', false),
    checarBooleano('campos_formulario', 'destacar_no_resumo', false),
    checarLista('campos_formulario', 'tipo', TIPOS_CAMPO),
  ],
);

/**
 * Foto da estrutura de um modelo numa versão (seções e campos, em JSON), guardada quando a versão
 * deixa de ser a atual. Uma resposta preenchida na versão 3 volta a aparecer exatamente como era,
 * mesmo depois de o formulário mudar.
 */
export const versoes_formulario = sqliteTable(
  'versoes_formulario',
  {
    ...controle,
    modelo_id: text()
      .notNull()
      .references(() => modelos_formulario.id, { onDelete: 'cascade' }),
    versao: integer().notNull(),
    estrutura: text().notNull(),
  },
  (t) => [uniqueIndex('versoes_formulario_versao').on(t.modelo_id, t.versao)],
);

export const respostas_formulario = sqliteTable(
  'respostas_formulario',
  {
    ...controle,
    modelo_id: text()
      .notNull()
      .references(() => modelos_formulario.id),
    versao_modelo: integer().notNull(),
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    /** `id` da linha no app antigo (UUID na anamnese, número no histórico), em texto. */
    legado_id: text(),
    /** Data em que o formulário foi preenchido ou salvo pela última vez (`AAAA-MM-DD`). */
    preenchido_em: text(),
  },
  (t) => [index('respostas_formulario_paciente').on(t.paciente_id, t.modelo_id)],
);

export const valores_resposta = sqliteTable(
  'valores_resposta',
  {
    ...controle,
    resposta_id: text()
      .notNull()
      .references(() => respostas_formulario.id, { onDelete: 'cascade' }),
    campo_id: text()
      .notNull()
      .references(() => campos_formulario.id),
    valor_texto: text(),
    valor_numero: real(),
    valor_bool: booleano('valor_bool'),
    valor_data: text(),
    valor_json: text(),
  },
  (t) => [
    uniqueIndex('valores_resposta_campo').on(t.resposta_id, t.campo_id),
    checarBooleano('valores_resposta', 'valor_bool'),
  ],
);

// ─── Questionários: escalas e inventários com pontuação (31/10) ──────────────────────────────

/**
 * Um questionário que a psicóloga monta (do zero, do exemplo fictício ou importado de um PDF):
 * perguntas, respostas com pontos e faixas de resultado. A estrutura inteira fica em JSON (ver
 * `@psixia/core` › questionarios): é pequena e muda de uma vez só no editor.
 */
export const questionarios = sqliteTable('questionarios', {
  ...controle,
  nome: text().notNull(),
  /** Sigla curta, usada no histórico e no gráfico. */
  sigla: text(),
  /** JSON `EstruturaQuestionario`. */
  estrutura: text().notNull(),
  /** Sobe a cada mudança salva; a aplicação guarda a foto da versão com que foi feita. */
  versao: integer().notNull().default(1),
  /** De onde veio: `exemplo:ficticio`, `importado`… ou vazio (do zero). */
  origem: text(),
  arquivado_em: text(),
});

/** Uma aplicação de um questionário num paciente, com a resposta, o total e a faixa calculados. */
export const aplicacoes_questionario = sqliteTable(
  'aplicacoes_questionario',
  {
    ...controle,
    questionario_id: text()
      .notNull()
      .references(() => questionarios.id),
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    /** `AAAA-MM-DD`. */
    aplicado_em: text().notNull(),
    versao_questionario: integer().notNull(),
    /** JSON: a estrutura do questionário naquela hora, para o resultado sair igual para sempre. */
    estrutura: text().notNull(),
    /** JSON: para cada pergunta, o índice da resposta escolhida (ou `null`). */
    respostas: text().notNull(),
    pontuacao: real(),
    /** Nome da faixa em que o total caiu ("Leve", "Moderada"…), ou vazio. */
    faixa: text(),
    observacoes: text(),
  },
  (t) => [index('aplicacoes_questionario_paciente').on(t.paciente_id, t.aplicado_em)],
);

// ─── Clínico: metas do plano, aliança terapêutica e horas de supervisão (06/11) ──────────────

export const STATUS_META = ['ativa', 'alcancada', 'pausada', 'encerrada'] as const;
export const QUEM_RESPONDEU_ALIANCA = ['psicologa', 'paciente'] as const;

/**
 * Uma meta do plano terapêutico: o que se busca, até quando e como saber se avançou. O texto do
 * plano que já existia (campo da anamnese) continua onde está; as metas se somam a ele.
 */
export const metas_terapeuticas = sqliteTable(
  'metas_terapeuticas',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    texto: text().notNull(),
    /** `AAAA-MM-DD`, opcional. */
    prazo: text(),
    /** Como saber que avançou ("dormir 7 h na maioria das noites"). */
    indicador: text(),
    status: text({ enum: STATUS_META }).notNull().default('ativa'),
    /** Ordem na lista (fractional-indexing, como as seções dos formulários). */
    ordem: text().notNull(),
    /** De onde veio: `manual`, `ia` (sugestão aceita) ou `plano` (linha do plano em texto). */
    origem: text(),
  },
  (t) => [
    index('metas_terapeuticas_paciente').on(t.paciente_id),
    checarLista('metas_terapeuticas', 'status', STATUS_META),
  ],
);

/** A nota de progresso (0 a 10) de uma meta numa sessão. Uma por meta e sessão. */
export const progresso_metas = sqliteTable(
  'progresso_metas',
  {
    ...controle,
    meta_id: text()
      .notNull()
      .references(() => metas_terapeuticas.id, { onDelete: 'cascade' }),
    sessao_id: text()
      .notNull()
      .references(() => sessoes.id, { onDelete: 'cascade' }),
    /** A data da sessão (para o gráfico não depender de juntar com `sessoes`). */
    data: text().notNull(),
    nota: integer().notNull(),
  },
  (t) => [
    uniqueIndex('progresso_metas_meta_sessao').on(t.meta_id, t.sessao_id),
    check('progresso_metas_nota_valida', sql`nota BETWEEN 0 AND 10`),
  ],
);

/**
 * A medida curta de aliança no fim da sessão, com o instrumento próprio do Psixia (4 itens de 0 a
 * 10, ver `app/alianca.ts`). Registrada pela psicóloga ou respondida pelo paciente no aparelho dela.
 */
export const aliancas_sessao = sqliteTable(
  'aliancas_sessao',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    sessao_id: text()
      .notNull()
      .references(() => sessoes.id, { onDelete: 'cascade' }),
    data: text().notNull(),
    /** Versão do instrumento (os itens podem mudar um dia; o gráfico mostra a média). */
    versao: integer().notNull().default(1),
    /** JSON: as notas de 0 a 10, na ordem dos itens. */
    respostas: text().notNull(),
    media: real().notNull(),
    respondido_por: text({ enum: QUEM_RESPONDEU_ALIANCA }).notNull(),
  },
  (t) => [
    uniqueIndex('aliancas_sessao_sessao').on(t.sessao_id),
    index('aliancas_sessao_paciente').on(t.paciente_id, t.data),
    checarLista('aliancas_sessao', 'respondido_por', QUEM_RESPONDEU_ALIANCA),
  ],
);

/** Horas de supervisão clínica recebida (só o lado clínico; sem dado de paciente). */
export const horas_supervisao = sqliteTable(
  'horas_supervisao',
  {
    ...controle,
    data: text().notNull(),
    duracao_min: integer().notNull(),
    supervisora: text(),
    /** `individual` ou `grupo`. */
    modalidade: text(),
    /** Temas tratados, sem nome de paciente. */
    temas: text(),
  },
  (t) => [index('horas_supervisao_data').on(t.data)],
);

// ─── Envelope cifrado: o paciente responde de casa (ADR 0026) ─────────────────────────────────

export const TIPOS_PEDIDO_PACIENTE = [
  'cadastro',
  'questionario',
  'termo',
  'tarefa',
  'diario',
] as const;

/**
 * Um pedido mandado ao paciente (anamnese, questionário, termo, tarefa ou diário). O link leva a
 * chave pública e as perguntas no fragmento; a chave privada fica só aqui, no banco cifrado, e é
 * apagada quando a resposta chega (uso único), quando o pedido vence ou é cancelado.
 */
export const pedidos_paciente = sqliteTable(
  'pedidos_paciente',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    tipo: text({ enum: TIPOS_PEDIDO_PACIENTE }).notNull(),
    titulo: text().notNull(),
    /** JSON: o conteúdo que foi no link. A resposta é conferida contra ele, nunca contra o link. */
    conteudo: text().notNull(),
    /** JSON: o que o app precisa e o paciente não vê (pontos do questionário, hash do termo…). */
    referencia: text(),
    /** X25519 em base64 URL. */
    chave_publica: text().notNull(),
    /** X25519 em base64 URL; vazia depois de usada, vencida ou cancelada. */
    chave_privada: text(),
    expira_em: text().notNull(),
    recebido_em: text(),
    cancelado_em: text(),
    /** JSON da resposta já conferida (texto clínico). */
    resposta: text(),
    /** JSON: os envios já recebidos (o mesmo envelope colado de novo é ignorado). */
    envios: text(),
    /** JSON: no cadastro e anamnese, o que a psicóloga aceitou ou ignorou, campo a campo. */
    decisoes: text(),
    /** Onde a resposta entrou: a aplicação do questionário ou o documento assinado. */
    registro_id: text(),
    /** Área do paciente (ADR 0029): liberado na área dele, e não mandado por link. */
    na_area: booleano('na_area'),
  },
  (t) => [
    index('pedidos_paciente_paciente').on(t.paciente_id, t.criado_em),
    checarLista('pedidos_paciente', 'tipo', TIPOS_PEDIDO_PACIENTE),
  ],
);

/**
 * Área do paciente (ADR 0029): a ligação de um paciente com a área dele. Uma linha por paciente.
 * Sem dado clínico: a chave pública dele, o endereço da caixa e o convite de uso único.
 */
export const area_paciente = sqliteTable(
  'area_paciente',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    /** X25519 do paciente (base64 URL): o app sela para ela o que libera. */
    chave_publica: text(),
    /** "Código do paciente na agenda" (HMAC do Worker da agenda, ADR 0028): endereço da caixa. */
    codigo: text(),
    ligado_em: text(),
    desligado_em: text(),
    /** Convite de uso único: id (a resposta volta como PSIXIA-R1.<id>), chaves e validade. */
    convite_id: text(),
    convite_chave_publica: text(),
    /** Vazia depois de usado, vencido ou trocado. */
    convite_chave_privada: text(),
    convite_expira_em: text(),
  },
  (t) => [uniqueIndex('area_paciente_paciente').on(t.paciente_id)],
);

/**
 * Envelopes selados para o paciente (PSIXIA-P1) esperando ir para a caixa de passagem da agenda.
 * O app manda na chamada "publicar e buscar" e marca a entrega.
 */
export const caixa_saida = sqliteTable(
  'caixa_saida',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    envelope: text().notNull(),
    /** Quando o servidor da agenda confirmou que guardou. */
    entregue_em: text(),
  },
  (t) => [index('caixa_saida_paciente').on(t.paciente_id, t.criado_em)],
);

/** Diário de humor que o paciente manda de casa: um registro por dia. */
export const diario_humor = sqliteTable(
  'diario_humor',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    /** `AAAA-MM-DD`. */
    data: text().notNull(),
    /** 1 (muito mal) a 5 (muito bem). */
    humor: integer().notNull(),
    /** Horas de sono. */
    sono: real(),
    nota: text(),
    pedido_id: text(),
  },
  (t) => [uniqueIndex('diario_humor_dia').on(t.paciente_id, t.data)],
);

// ─── Documentos ──────────────────────────────────────────────────────────────────────────────

export const modelos_documento = sqliteTable(
  'modelos_documento',
  {
    ...controle,
    nome: text().notNull(),
    tipo: text().notNull(),
    conteudo: text().notNull(),
    versao: integer().notNull().default(1),
    padrao_psieasy: booleano('padrao_psieasy').notNull().default(false),
    arquivado_em: text(),
  },
  () => [checarBooleano('modelos_documento', 'padrao_psieasy', false)],
);

export const documentos_emitidos = sqliteTable(
  'documentos_emitidos',
  {
    ...controle,
    legado_id: integer(),
    paciente_id: text().references(() => pacientes.id, { onDelete: 'set null' }),
    modelo_documento_id: text().references(() => modelos_documento.id),
    modelo_versao: integer(),
    /** Tipo do documento (`recibo`, `declaracao`…), também quando não há modelo (importados). */
    tipo: text().notNull(),
    numero: text(),
    emitido_em: text(),
    /** JSON: foto do conteúdo na hora da emissão, para reimprimir igual. */
    dados: text().notNull(),
    // Registro no prontuário (Res. CFP 06/2019, art. 16 e 18; grupo C, 06/11/2026).
    /** Para que serve o documento (ex.: "Apresentar à escola"). */
    finalidade: text(),
    /** Para quem vai (ex.: "Escola Estadual Inventada", "o próprio paciente"). */
    destinatario: text(),
    /** `AAAA-MM-DD`: quando foi entregue. */
    entregue_em: text(),
    /** A quem foi entregue (paciente, responsável legal, solicitante…). */
    entregue_a: text(),
    /** Como foi entregue: `maos`, `email`, `whatsapp`, `correio`, `outro`. */
    entrega_forma: text(),
    /** `AAAA-MM-DD`: entrevista devolutiva (obrigatória no relatório e no laudo). */
    devolutiva_em: text(),
    /** O que se conversou na devolutiva, ou por que não houve. */
    devolutiva_obs: text(),
    /** O PDF assinado (gov.br) que a psicóloga anexou de volta, em `arquivos`. */
    assinado_arquivo_id: text().references(() => arquivos.id),
    // ─── Assinatura gov.br assistida (grupo assinatura, 06/11/2026) ───
    /**
     * JSON: quem assinou o PDF anexado e quando, lido do próprio PDF no aparelho
     * (`[{ nome, em, govbr }]`). `null` quando não há PDF assinado ou ele veio de antes disso.
     */
    assinaturas: text(),
  },
  (t) => [index('documentos_emitidos_paciente').on(t.paciente_id)],
);

export const arquivos = sqliteTable('arquivos', {
  ...controle,
  /** `logo`, `assinatura`, `foto` (do profissional), `anexo`. */
  tipo: text().notNull(),
  mime: text().notNull(),
  conteudo: blob({ mode: 'buffer' }).notNull(),
  /** SHA-256 em hexadecimal. */
  hash: text().notNull(),
});

// ─── Conformidade: prontuário (CFP 01/2009, 11/2018) e LGPD (grupo G, 06/11) ─────────────────

/**
 * Pasta restrita da ficha: resultados de testes psicológicos e anexos que só a psicóloga vê. Não sai
 * na exportação do prontuário para o paciente, a não ser que ela escolha incluir.
 */
export const anexos_restritos = sqliteTable(
  'anexos_restritos',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    titulo: text().notNull(),
    /** `AAAA-MM-DD`: quando o teste foi aplicado ou o anexo recebido. */
    data: text(),
    observacoes: text(),
    /** O arquivo (PDF, imagem), quando há. */
    nome_arquivo: text(),
    mime: text(),
    conteudo: blob({ mode: 'buffer' }),
  },
  (t) => [index('anexos_restritos_paciente').on(t.paciente_id, t.data)],
);

/**
 * O que a guarda e a LGPD pedem por paciente: o pedido de exclusão (com a data a partir da qual
 * pode apagar) e o registro do atendimento online (justificativa e consentimento do responsável).
 */
export const conformidade_pacientes = sqliteTable(
  'conformidade_pacientes',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    /** `AAAA-MM-DD`: quando o paciente pediu para apagar os dados. */
    exclusao_pedida_em: text(),
    /** `AAAA-MM-DD`: fim da guarda de 5 anos; a partir daí pode apagar. */
    exclusao_a_partir_de: text(),
    /** Por que a tecnologia (vídeo) serve a este paciente (Res. CFP 11/2018). */
    online_justificativa: text(),
    /** Menor de idade: o responsável consentiu com o atendimento online. */
    online_responsavel: booleano('online_responsavel'),
    online_registrado_em: text(),
  },
  (t) => [
    uniqueIndex('conformidade_pacientes_paciente').on(t.paciente_id),
    checarBooleano('conformidade_pacientes', 'online_responsavel'),
  ],
);

/**
 * Itens da lixeira apagados de vez: o texto foi limpo (em todos os aparelhos, pela sincronização)
 * e a linha some da lixeira. A linha fica só como lápide.
 */
export const registros_apagados = sqliteTable(
  'registros_apagados',
  {
    ...controle,
    tabela: text().notNull(),
    registro_id: text().notNull(),
    apagado_em: text().notNull(),
  },
  (t) => [uniqueIndex('registros_apagados_registro').on(t.tabela, t.registro_id)],
);

// ─── Documentos no padrão do CFP: rede de encaminhamento (grupo C, 06/11/2026) ──────────────

/** Contatos profissionais para onde a psicóloga encaminha (psiquiatra, CAPS…). Sem paciente. */
export const rede_contatos = sqliteTable('rede_contatos', {
  ...controle,
  nome: text().notNull(),
  /** `psiquiatra`, `caps`, `neurologista`, `psicologo`, `nutricionista`, `clinico`, `outro`… */
  categoria: text().notNull(),
  /** Registro profissional (CRM, CRP…), quando houver. */
  registro: text(),
  /** Clínica, serviço ou instituição. */
  servico: text(),
  telefone: text(),
  email: text(),
  endereco: text(),
  observacoes: text(),
  arquivado_em: text(),
});

// ─── Despesas, impostos e formação (grupo B, 06/11/2026) ─────────────────────────────────────

/**
 * Livro-caixa: o que a psicóloga gastou com o consultório. O valor que entra no Carnê-Leão é o
 * `valor_centavos` × `rateio`, só quando `dedutivel`. Os comprovantes ficam em `arquivos`.
 */
export const despesas = sqliteTable(
  'despesas',
  {
    ...controle,
    /** `AAAA-MM-DD`: quando foi paga (o livro-caixa é pelo pagamento). */
    data: text().notNull(),
    valor_centavos: integer().notNull(),
    /** Id da categoria (app/despesas.ts): `aluguel`, `crp`, `supervisao`… */
    categoria: text().notNull(),
    descricao: text(),
    /** Entra no livro-caixa do Carnê-Leão. Vem sugerido pela categoria; a psicóloga pode mudar. */
    dedutivel: booleano('dedutivel').notNull().default(false),
    /** Parte que é do consultório, de 0 a 1 (sala em casa: 0,2 = 1/5). Vazio = tudo. */
    rateio: real(),
    /** Repete todo mês: o app oferece lançar a do mês seguinte. */
    recorrente: booleano('recorrente').notNull().default(false),
    /** A despesa recorrente de onde esta foi copiada. */
    origem_id: text(),
    /** O que gerou esta despesa (`sala:AAAA-MM`, `formacao:<id>`), para não lançar duas vezes. */
    origem: text(),
    /** A foto ou o PDF do comprovante (`arquivos.id`). */
    comprovante_id: text(),
  },
  (t) => [
    index('despesas_data').on(t.data),
    index('despesas_origem').on(t.origem),
    checarBooleano('despesas', 'dedutivel', false),
    checarBooleano('despesas', 'recorrente', false),
  ],
);

/** Supervisão, cursos e congressos: as horas, o gasto (que vira despesa) e o certificado. */
export const formacoes = sqliteTable(
  'formacoes',
  {
    ...controle,
    /** `AAAA-MM-DD`. */
    data: text().notNull(),
    /** `supervisao`, `curso`, `congresso` ou `outro`. */
    tipo: text().notNull(),
    titulo: text().notNull(),
    /** Supervisora, instituição ou evento. */
    instituicao: text(),
    horas: real(),
    valor_centavos: integer(),
    /** A despesa lançada no livro-caixa por este gasto. */
    despesa_id: text(),
    /** O certificado (`arquivos.id`). */
    certificado_id: text(),
  },
  (t) => [index('formacoes_data').on(t.data)],
);

// ─── Preferências e painéis ──────────────────────────────────────────────────────────────────

export const configuracoes = sqliteTable(
  'configuracoes',
  {
    ...controle,
    chave: text().notNull(),
    /** JSON. */
    valor: text().notNull(),
  },
  (t) => [uniqueIndex('configuracoes_chave').on(t.chave)],
);

export const paineis = sqliteTable('paineis', {
  ...controle,
  nome: text().notNull(),
  /** JSON com os widgets e suas posições. */
  layout: text().notNull(),
  ordem: text().notNull(),
});

// ─── Grupo F: agenda, WhatsApp e convênios (pedido do Bruno, 06/11) ─────────────────────────

/**
 * Lista de espera: quem quer um horário e ainda não tem (paciente novo ou que já é do consultório).
 * Quando um horário fica livre, a Agenda sugere quem combina.
 */
export const lista_espera = sqliteTable(
  'lista_espera',
  {
    ...controle,
    /** Paciente que já é do consultório; vazio = pessoa nova (só nome e contato). */
    paciente_id: text().references(() => pacientes.id, { onDelete: 'set null' }),
    nome: text().notNull(),
    /** Como foi digitado. */
    celular: text(),
    email: text(),
    /** JSON: dias da semana que servem (0 = domingo); vazio = qualquer dia. */
    dias: text(),
    /** JSON: turnos que servem (`manha`, `tarde`, `noite`); vazio = qualquer horário. */
    turnos: text(),
    /** `alta`, `normal` ou `baixa`. */
    prioridade: text().notNull().default('normal'),
    observacao: text(),
    /** `AAAA-MM-DD`: quando entrou na lista. */
    entrada: text().notNull(),
    /** `AAAA-MM-DD`: o último aviso de horário livre mandado. */
    avisado_em: text(),
    /** `AAAA-MM-DD`: quando saiu da lista (agendou ou desistiu). */
    resolvido_em: text(),
  },
  (t) => [index('lista_espera_entrada').on(t.entrada)],
);

/**
 * Pedido de horário da agenda pública (ADR 0028, fases 5 e 6): a ficha que a pessoa preencheu na
 * página, selada para a chave da agenda e aberta só aqui, no banco cifrado. O `id` é o id do envio
 * (o mesmo nos dois aparelhos, então o pedido nunca entra duas vezes). Nada disso vira paciente
 * sozinho: a psicóloga confirma e transforma em sessão.
 */
export const pedidos_horario = sqliteTable(
  'pedidos_horario',
  {
    ...controle,
    /** Quando o servidor da agenda recebeu (ISO). */
    recebido_em: text().notNull(),
    /** Id do link que trouxe (`principal` ou o id curto); o nome do link está na configuração. */
    link_id: text().notNull(),
    /** O horário pedido, em Brasília: `AAAA-MM-DD`, minuto do dia e duração. */
    data: text().notNull(),
    minuto: integer().notNull(),
    duracao_min: integer().notNull(),
    /** `si` (a própria pessoa) ou `menor` (os dados são do responsável). */
    para: text().notNull(),
    nome: text().notNull(),
    cpf: text().notNull(),
    email: text().notNull(),
    /** `+55…`. */
    celular: text().notNull(),
    menor_nome: text(),
    menor_nascimento: text(),
    /** O texto do consentimento que a pessoa marcou, como estava na página. */
    consentimento: text().notNull(),
    contato_futuro: booleano('contato_futuro').notNull().default(false),
    /** Meses de guarda prometidos no consentimento, se não virar atendimento. */
    guarda_meses: integer().notNull().default(6),
    /** `novo`, `conversa`, `agendado` (virou paciente), `nao_converteu` ou `arquivado`. */
    situacao: text().notNull().default('novo'),
    paciente_id: text().references(() => pacientes.id, { onDelete: 'set null' }),
    sessao_id: text(),
    resolvido_em: text(),
    /** Fase 7: o código embaralhado da conta de quem pediu com login (só esta agenda conhece). */
    conta_codigo: text(),
  },
  (t) => [index('pedidos_horario_recebido').on(t.recebido_em)],
);

/**
 * A conta Google/Microsoft do paciente na agenda pública (ADR 0028, decisão 6): só o código
 * embaralhado que o servidor da agenda conhece. `ligada` (esperando o 1º atendimento), `liberar`
 * e `revogar` (esperando o app avisar o servidor), `liberada` e `revogada`. O id é o próprio
 * código: dois aparelhos que ligam a mesma conta gravam a mesma linha.
 */
export const contas_agenda = sqliteTable(
  'contas_agenda',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    situacao: text().notNull().default('ligada'),
    liberada_em: text(),
    revogada_em: text(),
  },
  (t) => [index('contas_agenda_paciente').on(t.paciente_id)],
);

/**
 * Reserva feita pelo paciente na página (fase 7): vira sessão ao chegar. `marcada`, `conflito`
 * (o horário já tinha algo que a máscara não sabia), `cancelada` (pelo paciente) ou `sem_paciente`.
 * O id é o da reserva no servidor da agenda, e a sessão criada também tem id fixo: dois aparelhos
 * que recebem a mesma reserva gravam a mesma sessão, sem duplicar.
 */
export const reservas_agenda = sqliteTable(
  'reservas_agenda',
  {
    ...controle,
    paciente_id: text().references(() => pacientes.id, { onDelete: 'set null' }),
    sessao_id: text(),
    data: text().notNull(),
    minuto: integer().notNull(),
    duracao_min: integer().notNull(),
    situacao: text().notNull(),
    recebida_em: text().notNull(),
    cancelada_em: text(),
    /** Até onde o servidor já sabe que o app recebeu: 1 = a reserva, 2 = o cancelamento. */
    visto_ate: integer().notNull().default(0),
  },
  (t) => [index('reservas_agenda_data').on(t.data)],
);

/** Autorização do convênio (guia/senha): quantas sessões e até quando. */
export const autorizacoes_convenio = sqliteTable(
  'autorizacoes_convenio',
  {
    ...controle,
    paciente_id: text()
      .notNull()
      .references(() => pacientes.id, { onDelete: 'cascade' }),
    convenio_id: text().notNull(),
    /** Número da guia na operadora. */
    numero_guia: text(),
    senha: text(),
    /** Número da carteirinha do paciente no convênio. */
    carteira: text(),
    sessoes_autorizadas: integer().notNull(),
    /** `AAAA-MM-DD`: desde quando vale. */
    inicio: text().notNull(),
    /** `AAAA-MM-DD`: até quando vale. */
    validade: text(),
    /** Código do procedimento na tabela TUSS (ex.: sessão de psicoterapia). */
    codigo_procedimento: text(),
    /** Valor de cada sessão pago pelo convênio, em centavos. */
    valor_centavos: integer(),
    observacao: text(),
  },
  (t) => [index('autorizacoes_convenio_paciente').on(t.paciente_id, t.inicio)],
);

// ─── Importação do app antigo (plano §9) ─────────────────────────────────────────────────────

export const importacoes_legado = sqliteTable(
  'importacoes_legado',
  {
    ...controle,
    /** SHA-256 do arquivo `minhaclinica.db` importado. */
    arquivo_hash: text().notNull(),
    /** Nome do arquivo escolhido (sem a pasta). */
    origem: text(),
    versao_detectada: text(),
    iniciada_em: text().notNull(),
    concluida_em: text(),
    /** JSON: relatório de conferência (só contagens, totais e códigos, nunca conteúdo clínico). */
    relatorio: text(),
  },
  (t) => [index('importacoes_legado_hash').on(t.arquivo_hash)],
);

/** Cópia bruta de cada linha do banco antigo, como estava. Garante que nada se perde. */
export const legado_linhas = sqliteTable(
  'legado_linhas',
  {
    ...controle,
    importacao_id: text()
      .notNull()
      .references(() => importacoes_legado.id, { onDelete: 'cascade' }),
    tabela: text().notNull(),
    /** Chave primária no banco antigo (ou `rowid`), em texto. */
    chave_original: text().notNull(),
    /** JSON com todas as colunas, inclusive as que o app novo não usa. */
    linha_json: text().notNull(),
    /** Registro do app novo criado a partir desta linha, quando houver. */
    registro_tabela: text(),
    registro_id: text(),
  },
  (t) => [
    uniqueIndex('legado_linhas_origem').on(t.importacao_id, t.tabela, t.chave_original),
    index('legado_linhas_registro').on(t.registro_id),
  ],
);

// ─── Sincronização (Fase 3; tabelas criadas desde já para o schema nascer completo) ──────────

/** Registro de alterações campo a campo (ADR 0004). Local: não tem lápide. */
export const alteracoes = sqliteTable(
  'alteracoes',
  {
    /** Carimbo HLC, único por alteração. */
    hlc: text().primaryKey(),
    tabela: text().notNull(),
    registro_id: text().notNull(),
    campo: text().notNull(),
    /** JSON do novo valor. */
    valor: text(),
    /** JSON: carimbos das versões que o autor via (regra do texto clínico). */
    bases: text().notNull().default('[]'),
    dispositivo_id: text().notNull(),
    /** Quando foi enviada à nuvem; vazio = pendente. */
    enviada_em: text(),
    /** 1 quando uma alteração posterior do mesmo campo foi escrita por quem via esta. */
    substituida: booleano('substituida').notNull().default(false),
  },
  (t) => [
    index('alteracoes_registro').on(t.tabela, t.registro_id, t.campo),
    index('alteracoes_pendentes').on(t.dispositivo_id, t.enviada_em),
    // Só as versões vivas, por campo: a contagem de conflitos (a cada sincronização) lê só os
    // campos de texto clínico por aqui, sem varrer o registro inteiro (cliente com agenda lenta,
    // 20/11: com o banco de um consultório de verdade, a varredura travava o app meio segundo).
    index('alteracoes_vivas').on(t.tabela, t.campo, t.registro_id).where(sql`substituida = 0`),
    checarBooleano('alteracoes', 'substituida', false),
  ],
);

/**
 * Fila do que mudou e ainda não ganhou carimbo. Os gatilhos do SQLite (`@psixia/sync`) gravam aqui
 * a cada INSERT ou UPDATE; o app carimba a fila logo depois e a esvazia em `alteracoes`.
 */
export const alteracoes_fila = sqliteTable('alteracoes_fila', {
  seq: integer().primaryKey({ autoIncrement: true }),
  tabela: text().notNull(),
  registro_id: text().notNull(),
  campo: text().notNull(),
  /** JSON do novo valor. */
  valor: text(),
});

/**
 * Estado da sincronização que é só DESTE aparelho (identidade, chaves, até onde já leu da nuvem).
 * Nunca vai para a nuvem: é apagado do retrato antes de enviar.
 */
export const sync_local = sqliteTable('sync_local', {
  chave: text().primaryKey(),
  valor: text().notNull(),
});

export const dispositivos = sqliteTable('dispositivos', {
  ...controle,
  nome: text().notNull(),
  chave_publica: text().notNull(),
  pareado_em: text().notNull(),
  revogado_em: text(),
});

/** Versão do banco: uma linha por migração aplicada. */
export const schema_migrations = sqliteTable('schema_migrations', {
  versao: integer().primaryKey(),
  nome: text().notNull(),
  aplicada_em: text().notNull(),
});
