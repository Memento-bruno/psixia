// Cadastro de pacientes: ficha completa, criar, editar e mandar para a lixeira.
import { cpfValido, digitos, emailValido, normalizarCelular } from '@psieasy/core';
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psieasy/db';
import type { StatusPaciente } from './consultas';
import type { SessaoCompleta } from './sessoes';

export type DadosPaciente = {
  nome: string;
  nascimento: string | null;
  sexo: string | null;
  escolaridade: string | null;
  formacao: string | null;
  profissao: string | null;
  nacionalidade: string | null;
  naturalidade: string | null;
  cpf: string | null;
  email: string | null;
  celular: string | null;
  valor_sessao_centavos: number | null;
  status: StatusPaciente;
  contato_nome: string | null;
  contato_telefone: string | null;
};

export type ItemProntuario = {
  modelo: string;
  tipo: string;
  secao: string | null;
  rotulo: string;
  valor: string;
  preenchidoEm: string | null;
};

export type FichaPaciente = DadosPaciente & {
  id: string;
  codigo: string;
  /** `false` quando a data veio do 01/01/2000 padrão do app antigo. */
  nascimento_confirmado: boolean;
  cadastrado_em: string | null;
  celular_e164: string | null;
  sessoes: SessaoCompleta[];
  prontuario: ItemProntuario[];
};

export class ErroValidacao extends Error {
  constructor(readonly erros: Partial<Record<keyof DadosPaciente, string>>) {
    super(Object.values(erros).join(' '));
    this.name = 'ErroValidacao';
  }
}

const limpo = (s: string | null) => {
  const t = s?.trim() ?? '';
  return t === '' ? null : t;
};

/** Confere e normaliza. CPF e celular vazios são aceitos; preenchidos, precisam estar certos. */
export function validarPaciente(d: DadosPaciente): DadosPaciente {
  const erros: Partial<Record<keyof DadosPaciente, string>> = {};
  const nome = limpo(d.nome);
  if (!nome) erros.nome = 'Digite o nome.';
  const cpf = limpo(d.cpf);
  if (cpf && !cpfValido(cpf)) erros.cpf = 'CPF inválido: confira os números.';
  const email = limpo(d.email);
  if (email && !emailValido(email)) erros.email = 'E-mail inválido.';
  const celular = limpo(d.celular);
  if (celular && !normalizarCelular(celular))
    erros.celular = 'Celular inválido. Ex.: (11) 98888-7777';
  if (d.valor_sessao_centavos !== null && d.valor_sessao_centavos < 0)
    erros.valor_sessao_centavos = 'Valor inválido.';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return {
    ...d,
    nome: nome ?? '',
    cpf: cpf ? digitos(cpf) : null,
    email,
    celular,
    sexo: limpo(d.sexo),
    escolaridade: limpo(d.escolaridade),
    formacao: limpo(d.formacao),
    profissao: limpo(d.profissao),
    nacionalidade: limpo(d.nacionalidade),
    naturalidade: limpo(d.naturalidade),
    contato_nome: limpo(d.contato_nome),
    contato_telefone: limpo(d.contato_telefone),
  };
}

/** Próximo código `P000123`, depois do maior que já existe (inclusive os da lixeira). */
export function proximoCodigo(banco: Banco): string {
  const maior = banco
    .all<{ codigo: string }>('SELECT codigo FROM pacientes')
    .map((p) => Number(/^P(\d+)$/.exec(p.codigo)?.[1] ?? 0))
    .reduce((a, b) => Math.max(a, b), 0);
  return `P${String(maior + 1).padStart(6, '0')}`;
}

/** Cria o paciente e devolve o id. */
export function criarPaciente(banco: Banco, dados: DadosPaciente, agora = new Date()): string {
  const d = validarPaciente(dados);
  const iso = agora.toISOString();
  const id = uuidv7();
  emTransacao(banco, () => {
    inserir(banco, schema.pacientes, {
      id,
      criado_em: iso,
      atualizado_em: iso,
      codigo: proximoCodigo(banco),
      ...colunasPaciente(d),
      cadastrado_em: iso.slice(0, 10),
    });
    gravarContato(banco, id, d, iso);
  });
  return id;
}

export function editarPaciente(banco: Banco, id: string, dados: DadosPaciente, agora = new Date()) {
  const d = validarPaciente(dados);
  const iso = agora.toISOString();
  const c = colunasPaciente(d);
  emTransacao(banco, () => {
    banco.run(
      `UPDATE pacientes SET nome = ?, nascimento = ?, nascimento_confirmado = ?, sexo = ?,
         escolaridade = ?, formacao = ?, profissao = ?, nacionalidade = ?, naturalidade = ?,
         cpf = ?, email = ?, celular = ?, celular_e164 = ?, valor_sessao_centavos = ?, status = ?,
         atualizado_em = ?
       WHERE id = ? AND excluido_em IS NULL`,
      [
        c.nome,
        c.nascimento,
        c.nascimento_confirmado ? 1 : 0,
        c.sexo,
        c.escolaridade,
        c.formacao,
        c.profissao,
        c.nacionalidade,
        c.naturalidade,
        c.cpf,
        c.email,
        c.celular,
        c.celular_e164,
        c.valor_sessao_centavos,
        c.status,
        iso,
        id,
      ],
    );
    gravarContato(banco, id, d, iso);
  });
}

/** Lixeira: o paciente some das listas, mas nada é apagado (prazo de guarda do CFP). */
export function arquivarPaciente(banco: Banco, id: string, agora = new Date()) {
  const iso = agora.toISOString();
  banco.run('UPDATE pacientes SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [iso, iso, id]);
}

function colunasPaciente(d: DadosPaciente) {
  return {
    nome: d.nome,
    nascimento: d.nascimento,
    // Quem digita a data no app novo está confirmando a data.
    nascimento_confirmado: d.nascimento !== null,
    sexo: d.sexo,
    escolaridade: d.escolaridade,
    formacao: d.formacao,
    profissao: d.profissao,
    nacionalidade: d.nacionalidade,
    naturalidade: d.naturalidade,
    cpf: d.cpf,
    email: d.email,
    celular: d.celular,
    celular_e164: d.celular ? normalizarCelular(d.celular) : null,
    valor_sessao_centavos: d.valor_sessao_centavos,
    status: d.status,
  };
}

function gravarContato(banco: Banco, pacienteId: string, d: DadosPaciente, iso: string) {
  const existente = valor<string>(
    banco,
    'SELECT id FROM contatos_emergencia WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY criado_em LIMIT 1',
    [pacienteId],
  );
  if (existente) {
    banco.run(
      'UPDATE contatos_emergencia SET nome = ?, telefone = ?, atualizado_em = ? WHERE id = ?',
      [d.contato_nome, d.contato_telefone, iso, existente],
    );
  } else if (d.contato_nome || d.contato_telefone) {
    inserir(banco, schema.contatos_emergencia, {
      id: uuidv7(),
      criado_em: iso,
      atualizado_em: iso,
      paciente_id: pacienteId,
      nome: d.contato_nome,
      telefone: d.contato_telefone,
    });
  }
}

export function obterPaciente(banco: Banco, id: string): FichaPaciente | null {
  const p = banco.all<Record<string, string | number | null>>(
    `SELECT id, codigo, nome, nascimento, nascimento_confirmado, sexo, escolaridade, formacao,
            profissao, nacionalidade, naturalidade, cpf, email, celular, celular_e164,
            valor_sessao_centavos, status, cadastrado_em
       FROM pacientes WHERE id = ? AND excluido_em IS NULL`,
    [id],
  )[0];
  if (!p) return null;
  const contato = banco.all<{ nome: string | null; telefone: string | null }>(
    'SELECT nome, telefone FROM contatos_emergencia WHERE paciente_id = ? AND excluido_em IS NULL ORDER BY criado_em LIMIT 1',
    [id],
  )[0];
  const sessoes = banco
    .all<Record<string, string | number | null>>(
      `SELECT id, data, hora_inicio, duracao_min, presenca, paga, valor_centavos, objetivo,
              evolucao, observacoes
         FROM sessoes WHERE paciente_id = ? AND excluido_em IS NULL
        ORDER BY data DESC, hora_inicio DESC`,
      [id],
    )
    .map(
      (s): SessaoCompleta => ({
        id: String(s.id),
        paciente_id: id,
        data: (s.data as string | null) ?? null,
        hora_inicio: (s.hora_inicio as string | null) ?? null,
        duracao_min: s.duracao_min === null ? null : Number(s.duracao_min),
        presenca: (s.presenca as SessaoCompleta['presenca']) ?? null,
        paga: s.paga === null ? null : Number(s.paga) === 1,
        valor_centavos: s.valor_centavos === null ? null : Number(s.valor_centavos),
        objetivo: (s.objetivo as string | null) ?? null,
        evolucao: (s.evolucao as string | null) ?? null,
        observacoes: (s.observacoes as string | null) ?? null,
      }),
    );
  const texto = (k: string) => (p[k] === null || p[k] === undefined ? null : String(p[k]));
  return {
    id,
    codigo: String(p.codigo),
    nome: String(p.nome),
    nascimento: texto('nascimento'),
    nascimento_confirmado: Number(p.nascimento_confirmado) === 1,
    sexo: texto('sexo'),
    escolaridade: texto('escolaridade'),
    formacao: texto('formacao'),
    profissao: texto('profissao'),
    nacionalidade: texto('nacionalidade'),
    naturalidade: texto('naturalidade'),
    cpf: texto('cpf'),
    email: texto('email'),
    celular: texto('celular'),
    celular_e164: texto('celular_e164'),
    valor_sessao_centavos:
      p.valor_sessao_centavos === null ? null : Number(p.valor_sessao_centavos),
    status: p.status as StatusPaciente,
    cadastrado_em: texto('cadastrado_em'),
    contato_nome: contato?.nome ?? null,
    contato_telefone: contato?.telefone ?? null,
    sessoes,
    prontuario: lerProntuario(banco, id),
  };
}

/** Anamnese e histórico (importados do app antigo), só para leitura até a Fase 4. */
function lerProntuario(banco: Banco, pacienteId: string): ItemProntuario[] {
  const linhas = banco.all<{
    modelo: string;
    tipo: string;
    secao: string | null;
    rotulo: string;
    tipo_campo: string;
    valor_texto: string | null;
    valor_numero: number | null;
    valor_bool: number | null;
    valor_data: string | null;
    preenchido_em: string | null;
  }>(
    `SELECT m.nome AS modelo, m.tipo, s.titulo AS secao, c.rotulo, c.tipo AS tipo_campo,
            v.valor_texto, v.valor_numero, v.valor_bool, v.valor_data, r.preenchido_em
       FROM respostas_formulario r
       JOIN modelos_formulario m ON m.id = r.modelo_id
       JOIN valores_resposta v ON v.resposta_id = r.id AND v.excluido_em IS NULL
       JOIN campos_formulario c ON c.id = v.campo_id
       LEFT JOIN secoes_formulario s ON s.id = c.secao_id
      WHERE r.paciente_id = ? AND r.excluido_em IS NULL
      ORDER BY m.tipo, r.preenchido_em, s.ordem, c.ordem`,
    [pacienteId],
  );
  const itens: ItemProntuario[] = [];
  for (const l of linhas) {
    let v: string | null = null;
    if (l.valor_bool !== null) v = Number(l.valor_bool) === 1 ? 'Sim' : 'Não';
    if (l.valor_texto) v = v ? `${v}. ${l.valor_texto}` : l.valor_texto;
    if (v === null && l.valor_numero !== null) v = String(l.valor_numero);
    if (v === null && l.valor_data) v = l.valor_data;
    if (v === null) continue;
    itens.push({
      modelo: l.modelo,
      tipo: l.tipo,
      secao: l.secao,
      rotulo: l.rotulo,
      valor: v,
      preenchidoEm: l.preenchido_em,
    });
  }
  return itens;
}
