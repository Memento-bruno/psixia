// Schema do banco da versão antiga (1.x) e a gravação de um banco antigo, sem dependências de teste: serve
// aos geradores de testes (index.ts) e ao banco de exemplo que o app monta (exemplo.ts).
import { type Banco, identificador, type ValorSql } from '@psixia/db';

export type Linha = Record<string, ValorSql>;

export interface BancoLegado {
  pacientes: Linha[];
  sessoes: Linha[];
  historico_medico: Linha[];
  anamnese: Linha[];
  eventos: Linha[];
  recibos: Linha[];
  profissional_cadastrado: Linha[];
}

/** Colunas de cada tabela na versão 1.0.6.0, na ordem do `CREATE TABLE`. */
export const COLUNAS_1_0_6_0 = {
  pacientes: [
    'id TEXT PRIMARY KEY',
    'nome TEXT NOT NULL',
    'data_nascimento TEXT',
    'idade INTEGER',
    'sexo TEXT',
    'escolaridade TEXT',
    'profissao TEXT',
    'nacionalidade TEXT',
    'naturalidade TEXT',
    'cpf TEXT',
    'email TEXT',
    'celular TEXT',
    'contato_emergencia TEXT',
    'valor REAL',
    'data_cadastro TEXT',
    'data_primeira_sessao TEXT',
    'data_ultima_sessao TEXT',
    'formacao TEXT',
    'nome_contato_emergencia TEXT',
    "status TEXT DEFAULT 'Ativo'",
  ],
  sessoes: [
    'id INTEGER PRIMARY KEY AUTOINCREMENT',
    'paciente_id TEXT',
    'data TEXT',
    'hora TEXT',
    'objetivo TEXT',
    'descricao TEXT',
    'observacoes TEXT',
    'paga INTEGER',
    'valor REAL',
    'presenca INTEGER',
  ],
  historico_medico: [
    'id INTEGER PRIMARY KEY AUTOINCREMENT',
    'id_paciente TEXT',
    'toma_medicacao INTEGER',
    'deficiente INTEGER',
    'doencas_cronicas INTEGER',
    'acompanhamento_medico TEXT',
    'medicamentos TEXT',
    'uso_substancias TEXT',
    'uso_substancias_bool INTEGER',
    'condicoes_clinicas TEXT',
    'sintomas TEXT',
    'consultou_psicologo INTEGER',
    'possui_rede_apoio INTEGER',
    'acompanhamento_psicologico TEXT',
    'rede_apoio_descricao TEXT',
    'comportamentos_risco TEXT',
  ],
  anamnese: [
    'id TEXT PRIMARY KEY',
    'paciente_id TEXT',
    'plano_terapia TEXT',
    'mora_com_quem TEXT',
    'contexto_e_relacoes_familiares_origem TEXT',
    'infancia_e_adolescencia TEXT',
    'trajetoria_academica TEXT',
    'trajetoria_profissional TEXT',
    'contexto_e_relacoes_familiares_constituida TEXT',
    'eventos_marcantes TEXT',
    'relacoes_interpessoais TEXT',
    'animais_estimacao TEXT',
    'estilo_vida TEXT',
    'anotacoes_extras TEXT',
    'avaliacao_queixas TEXT',
    'avaliacao_desenvolvimento TEXT',
    'avaliacao_funcionamento_atual TEXT',
    'avaliacao_recursos TEXT',
    'avaliacao_condicoes TEXT',
    'avaliacao_experiencias TEXT',
    'avaliacao_dinamicas TEXT',
    'avaliacao_dimensoes TEXT',
    'avaliacao_alianca TEXT',
    'avaliacao_diagnostico TEXT',
    'avaliacao_objetivos TEXT',
    'data_criacao TEXT',
  ],
  eventos: [
    'id INTEGER PRIMARY KEY AUTOINCREMENT',
    'titulo TEXT',
    'descricao TEXT',
    'data TEXT',
    'hora TEXT',
    'duracao TEXT',
    'recorrencia_id TEXT',
    'paciente_id TEXT',
  ],
  recibos: [
    'id INTEGER PRIMARY KEY AUTOINCREMENT',
    'paciente_id TEXT NOT NULL',
    'data_sessao TEXT NOT NULL',
    'hora_sessao TEXT NOT NULL',
    'valor REAL NOT NULL',
    'data_emissao TEXT NOT NULL',
  ],
  profissional_cadastrado: [
    'id INTEGER PRIMARY KEY',
    'nome TEXT',
    'nascimento TEXT',
    'cpf TEXT',
    'cnpj TEXT',
    'crp TEXT',
    'email TEXT',
    'telefone TEXT',
    'logradouro TEXT',
    'numero TEXT',
    'cidade TEXT',
    'estado TEXT',
    'cep TEXT',
  ],
} as const satisfies Record<keyof BancoLegado, readonly string[]>;

export type Tabela = keyof BancoLegado;
export const TABELAS = Object.keys(COLUNAS_1_0_6_0) as Tabela[];
export const nomeColuna = (def: string) => def.split(' ')[0] ?? def;

/**
 * Variações de banco que usuários podem ter (mapa do banco §10). As versões 1.0.1 a 1.0.5 ainda
 * não foram abertas; `antigo` é um palpite conservador (colunas acrescentadas por último faltando).
 */
export type Variante =
  | 'v1.0.6.0'
  | 'sem-tabelas-sob-demanda'
  | 'antigo'
  | 'colunas-extras'
  | 'ids-numericos'
  | 'datas-iso';

export const VARIANTES: readonly Variante[] = [
  'v1.0.6.0',
  'sem-tabelas-sob-demanda',
  'antigo',
  'colunas-extras',
  'ids-numericos',
  'datas-iso',
];

// As versões 0.0.1, 0.1.0 e 1.0.6.0 têm todas as colunas (docs/fase-1.md); esta variação protege
// contra as versões que não deu para conferir e contra bancos editados à mão.
const FALTANDO_NO_ANTIGO: Partial<Record<Tabela, string[]>> = {
  pacientes: ['formacao', 'nome_contato_emergencia', 'status'],
  sessoes: ['observacoes', 'presenca'],
};

function colunasDa(variante: Variante, tabela: Tabela): string[] {
  let cols: string[] = [...COLUNAS_1_0_6_0[tabela]];
  if (variante === 'antigo') {
    const faltando = FALTANDO_NO_ANTIGO[tabela] ?? [];
    cols = cols.filter((c) => !faltando.includes(nomeColuna(c)));
  }
  if (variante === 'colunas-extras' && tabela === 'pacientes') cols.push('apelido TEXT');
  if (variante === 'colunas-extras' && tabela === 'sessoes') cols.push('link_video TEXT');
  return cols;
}

function tabelasDa(variante: Variante): Tabela[] {
  if (variante === 'sem-tabelas-sob-demanda') {
    return TABELAS.filter((t) => t !== 'anamnese' && t !== 'profissional_cadastrado');
  }
  if (variante === 'antigo') return TABELAS.filter((t) => t !== 'eventos' && t !== 'recibos');
  return TABELAS;
}

const FKS: Partial<Record<Tabela, string>> = {
  sessoes: 'FOREIGN KEY (paciente_id) REFERENCES pacientes(id) ON DELETE CASCADE',
  historico_medico: 'FOREIGN KEY(id_paciente) REFERENCES pacientes(id)',
  anamnese: 'FOREIGN KEY(paciente_id) REFERENCES pacientes(id)',
  eventos: 'FOREIGN KEY(paciente_id) REFERENCES pacientes(id)',
  recibos: 'FOREIGN KEY(paciente_id) REFERENCES pacientes(id)',
};

/** Grava o banco antigo inventado, como o app antigo gravaria (chaves estrangeiras desligadas). */
export function escreverBancoLegado(banco: Banco, dados: BancoLegado, variante: Variante): void {
  banco.exec('PRAGMA foreign_keys = OFF');
  banco.exec('BEGIN');
  for (const t of tabelasDa(variante)) {
    const cols = colunasDa(variante, t);
    const fk = FKS[t];
    banco.exec(`CREATE TABLE ${t} (\n  ${[...cols, ...(fk ? [fk] : [])].join(',\n  ')}\n)`);
    const nomes = cols.map(nomeColuna);
    for (const linha of dados[t]) {
      const presentes = nomes.filter((n) => n in linha);
      if (presentes.length === 0) continue;
      banco.run(
        `INSERT INTO ${t} (${presentes.map(identificador).join(', ')}) VALUES (${presentes
          .map(() => '?')
          .join(', ')})`,
        presentes.map((n) => linha[n] ?? null),
      );
    }
  }
  if (variante === 'colunas-extras') {
    banco.exec('CREATE TABLE notas (id INTEGER PRIMARY KEY, texto TEXT)');
    banco.run("INSERT INTO notas (texto) VALUES ('nota inventada'), ('outra')");
  }
  banco.exec('COMMIT');
}
