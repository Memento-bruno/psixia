// O banco da versão antiga 1.0.6.0 como o app antigo cria (modules/conexao.py) e o destino de cada uma
// das 99 colunas no Psixia (mapa-banco-de-dados.md). Um teste falha se alguma coluna ficar sem
// destino ou se um destino apontar para uma coluna que não existe no banco novo.

/** `CREATE TABLE` exatamente como em `conexao.criar_banco` da versão 1.0.6.0. */
export const SCHEMA_LEGADO_1_0_6_0: Record<TabelaLegada, string> = {
  pacientes: `CREATE TABLE pacientes (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, data_nascimento TEXT, idade INTEGER,
    sexo TEXT, escolaridade TEXT, profissao TEXT, nacionalidade TEXT, naturalidade TEXT,
    cpf TEXT, email TEXT, celular TEXT, contato_emergencia TEXT, valor REAL,
    data_cadastro TEXT, data_primeira_sessao TEXT, data_ultima_sessao TEXT,
    formacao TEXT, nome_contato_emergencia TEXT, status TEXT DEFAULT 'Ativo')`,
  sessoes: `CREATE TABLE sessoes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, paciente_id TEXT, data TEXT, hora TEXT,
    objetivo TEXT, descricao TEXT, observacoes TEXT, paga INTEGER, valor REAL, presenca INTEGER,
    FOREIGN KEY (paciente_id) REFERENCES pacientes(id) ON DELETE CASCADE)`,
  historico_medico: `CREATE TABLE historico_medico (
    id INTEGER PRIMARY KEY AUTOINCREMENT, id_paciente TEXT,
    toma_medicacao INTEGER, deficiente INTEGER, doencas_cronicas INTEGER,
    acompanhamento_medico TEXT, medicamentos TEXT, uso_substancias TEXT, uso_substancias_bool INTEGER,
    condicoes_clinicas TEXT, sintomas TEXT, consultou_psicologo INTEGER, possui_rede_apoio INTEGER,
    acompanhamento_psicologico TEXT, rede_apoio_descricao TEXT, comportamentos_risco TEXT,
    FOREIGN KEY(id_paciente) REFERENCES pacientes(id))`,
  anamnese: `CREATE TABLE anamnese (
    id TEXT PRIMARY KEY, paciente_id TEXT, plano_terapia TEXT, mora_com_quem TEXT,
    contexto_e_relacoes_familiares_origem TEXT, infancia_e_adolescencia TEXT,
    trajetoria_academica TEXT, trajetoria_profissional TEXT,
    contexto_e_relacoes_familiares_constituida TEXT, eventos_marcantes TEXT,
    relacoes_interpessoais TEXT, animais_estimacao TEXT, estilo_vida TEXT, anotacoes_extras TEXT,
    avaliacao_queixas TEXT, avaliacao_desenvolvimento TEXT, avaliacao_funcionamento_atual TEXT,
    avaliacao_recursos TEXT, avaliacao_condicoes TEXT, avaliacao_experiencias TEXT,
    avaliacao_dinamicas TEXT, avaliacao_dimensoes TEXT, avaliacao_alianca TEXT,
    avaliacao_diagnostico TEXT, avaliacao_objetivos TEXT, data_criacao TEXT,
    FOREIGN KEY(paciente_id) REFERENCES pacientes(id))`,
  eventos: `CREATE TABLE eventos (
    id INTEGER PRIMARY KEY AUTOINCREMENT, titulo TEXT, descricao TEXT, data TEXT, hora TEXT,
    duracao TEXT, recorrencia_id TEXT, paciente_id TEXT,
    FOREIGN KEY(paciente_id) REFERENCES pacientes(id))`,
  recibos: `CREATE TABLE recibos (
    id INTEGER PRIMARY KEY AUTOINCREMENT, paciente_id TEXT NOT NULL, data_sessao TEXT NOT NULL,
    hora_sessao TEXT NOT NULL, valor REAL NOT NULL, data_emissao TEXT NOT NULL,
    FOREIGN KEY(paciente_id) REFERENCES pacientes(id))`,
  profissional_cadastrado: `CREATE TABLE profissional_cadastrado (
    id INTEGER PRIMARY KEY, nome TEXT, nascimento TEXT, cpf TEXT, cnpj TEXT, crp TEXT,
    email TEXT, telefone TEXT, logradouro TEXT, numero TEXT, cidade TEXT, estado TEXT, cep TEXT)`,
};

export const TABELAS_LEGADAS = [
  'pacientes',
  'sessoes',
  'historico_medico',
  'anamnese',
  'eventos',
  'recibos',
  'profissional_cadastrado',
] as const;
export type TabelaLegada = (typeof TABELAS_LEGADAS)[number];

export type Destino =
  /** Vai para uma coluna do banco novo. */
  | { para: 'coluna'; tabela: string; coluna: string; nota?: string }
  /** Vira um campo de formulário (anamnese ou histórico), com `chave_legado` = nome da coluna. */
  | { para: 'campo'; modelo: 'anamnese' | 'historico' }
  /** Passa a ser calculado; o valor antigo fica só em `legado_linhas`. */
  | { para: 'derivado'; nota: string }
  /** Sem uso no app novo; o valor antigo fica só em `legado_linhas`. */
  | { para: 'descartado'; nota: string };

const col = (tabela: string, coluna: string, nota?: string): Destino => ({
  para: 'coluna',
  tabela,
  coluna,
  ...(nota && { nota }),
});
const campo = (modelo: 'anamnese' | 'historico'): Destino => ({ para: 'campo', modelo });

/** As 99 colunas do banco antigo e o destino de cada uma (mapa do banco, §2 a §8). */
export const MAPA_COLUNAS: { [T in TabelaLegada]: Record<string, Destino> } = {
  pacientes: {
    id: col('pacientes', 'codigo', 'o id novo é UUIDv7'),
    nome: col('pacientes', 'nome'),
    data_nascimento: col('pacientes', 'nascimento', 'ISO; 01/01/2000 → nascimento_confirmado = 0'),
    idade: { para: 'derivado', nota: 'calculada a partir do nascimento' },
    sexo: col('pacientes', 'sexo'),
    escolaridade: col('pacientes', 'escolaridade'),
    profissao: col('pacientes', 'profissao'),
    nacionalidade: col('pacientes', 'nacionalidade'),
    naturalidade: col('pacientes', 'naturalidade'),
    cpf: col('pacientes', 'cpf', 'só dígitos'),
    email: col('pacientes', 'email'),
    celular: col('pacientes', 'celular', 'e também celular_e164'),
    contato_emergencia: col('contatos_emergencia', 'telefone'),
    valor: col('pacientes', 'valor_sessao_centavos'),
    data_cadastro: col('pacientes', 'cadastrado_em'),
    data_primeira_sessao: { para: 'derivado', nota: 'calculada das sessões; nunca foi gravada' },
    data_ultima_sessao: { para: 'derivado', nota: 'calculada das sessões; nunca foi gravada' },
    formacao: col('pacientes', 'formacao'),
    nome_contato_emergencia: col('contatos_emergencia', 'nome'),
    status: col('pacientes', 'status', 'ativo, inativo, alta'),
  },
  sessoes: {
    id: col('sessoes', 'legado_id'),
    paciente_id: col('sessoes', 'paciente_id', 'UUID do paciente'),
    data: col('sessoes', 'data'),
    hora: col('sessoes', 'hora_inicio', 'e duracao_min quando é intervalo'),
    objetivo: col('sessoes', 'objetivo'),
    descricao: col('sessoes', 'evolucao'),
    observacoes: col('sessoes', 'observacoes'),
    paga: col('sessoes', 'paga'),
    valor: col('sessoes', 'valor_centavos'),
    presenca: col('sessoes', 'presenca'),
  },
  historico_medico: {
    id: col('respostas_formulario', 'legado_id'),
    id_paciente: col('respostas_formulario', 'paciente_id'),
    toma_medicacao: campo('historico'),
    deficiente: campo('historico'),
    doencas_cronicas: campo('historico'),
    acompanhamento_medico: campo('historico'),
    medicamentos: campo('historico'),
    uso_substancias: campo('historico'),
    uso_substancias_bool: campo('historico'),
    condicoes_clinicas: campo('historico'),
    sintomas: campo('historico'),
    consultou_psicologo: campo('historico'),
    possui_rede_apoio: campo('historico'),
    acompanhamento_psicologico: campo('historico'),
    rede_apoio_descricao: campo('historico'),
    comportamentos_risco: campo('historico'),
  },
  anamnese: {
    id: col('respostas_formulario', 'legado_id'),
    paciente_id: col('respostas_formulario', 'paciente_id'),
    plano_terapia: campo('anamnese'),
    mora_com_quem: campo('anamnese'),
    contexto_e_relacoes_familiares_origem: campo('anamnese'),
    infancia_e_adolescencia: campo('anamnese'),
    trajetoria_academica: campo('anamnese'),
    trajetoria_profissional: campo('anamnese'),
    contexto_e_relacoes_familiares_constituida: campo('anamnese'),
    eventos_marcantes: campo('anamnese'),
    relacoes_interpessoais: campo('anamnese'),
    animais_estimacao: campo('anamnese'),
    estilo_vida: campo('anamnese'),
    anotacoes_extras: campo('anamnese'),
    avaliacao_queixas: campo('anamnese'),
    avaliacao_desenvolvimento: campo('anamnese'),
    avaliacao_funcionamento_atual: campo('anamnese'),
    avaliacao_recursos: campo('anamnese'),
    avaliacao_condicoes: campo('anamnese'),
    avaliacao_experiencias: campo('anamnese'),
    avaliacao_dinamicas: campo('anamnese'),
    avaliacao_dimensoes: campo('anamnese'),
    avaliacao_alianca: campo('anamnese'),
    avaliacao_diagnostico: campo('anamnese'),
    avaliacao_objetivos: campo('anamnese'),
    data_criacao: col('respostas_formulario', 'preenchido_em'),
  },
  eventos: {
    id: col('agenda_eventos', 'legado_id'),
    titulo: col('agenda_eventos', 'titulo'),
    descricao: col('agenda_eventos', 'descricao'),
    data: col('agenda_eventos', 'inicio', 'parte da data'),
    hora: col('agenda_eventos', 'inicio', 'parte da hora'),
    duracao: col('agenda_eventos', 'duracao_min'),
    recorrencia_id: col('agenda_eventos', 'serie_id'),
    paciente_id: col('agenda_eventos', 'paciente_id'),
  },
  recibos: {
    id: col('documentos_emitidos', 'legado_id'),
    paciente_id: col('documentos_emitidos', 'paciente_id'),
    data_sessao: col('documentos_emitidos', 'dados', 'data_sessao no JSON'),
    hora_sessao: col('documentos_emitidos', 'dados', 'hora_sessao no JSON'),
    valor: col('documentos_emitidos', 'dados', 'valor_centavos no JSON'),
    data_emissao: col('documentos_emitidos', 'emitido_em'),
  },
  profissional_cadastrado: {
    id: { para: 'descartado', nota: 'sempre 1 (linha única)' },
    nome: col('profissionais', 'nome'),
    nascimento: col('profissionais', 'nascimento'),
    cpf: col('profissionais', 'cpf'),
    cnpj: col('profissionais', 'cnpj'),
    crp: col('profissionais', 'crp'),
    email: col('profissionais', 'email'),
    telefone: col('profissionais', 'telefone'),
    logradouro: col('profissionais', 'endereco_logradouro'),
    numero: col('profissionais', 'endereco_numero'),
    cidade: col('profissionais', 'endereco_cidade'),
    estado: col('profissionais', 'endereco_uf'),
    cep: col('profissionais', 'endereco_cep'),
  },
};
