// Cadastro de pacientes: ficha completa, criar, editar e mandar para a lixeira.
import {
  cpfValido,
  digitos,
  emailSeguro,
  emailValido,
  hojeLocal,
  LIMITES,
  lerNaturalidade,
  NACIONALIDADES,
  nacionalidadeDoPais,
  nomeValido,
  normalizarCelular,
  telefoneValido,
  textoValido,
  UFS,
} from '@psixia/core';
import { type Banco, emTransacao, inserir, schema, uuidv7, valor } from '@psixia/db';
import type { StatusPaciente } from './consultas';
import { conferirTipoDoPaciente } from './convenios';
import { planoTerapeutico } from './formularios';
import { marcarReativado } from './inativacao';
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
  /**
   * Tipo de paciente (Configurações > Tipos de paciente e convênios) e o convênio ou a plataforma.
   * `undefined` = não mexer (quem grava sem conhecer o tipo, como a planilha, não o apaga).
   */
  tipo?: string | null;
  convenio_id?: string | null;
  /**
   * Quem paga as sessões quando não é o próprio paciente (o responsável, por exemplo): sai no
   * recibo do Receita Saúde como pagador. `undefined` = não mexer.
   */
  pagador_nome?: string | null;
  pagador_cpf?: string | null;
};

export type FichaPaciente = DadosPaciente & {
  id: string;
  codigo: string;
  /** `false` quando a data veio do 01/01/2000 padrão do app antigo. */
  nascimento_confirmado: boolean;
  cadastrado_em: string | null;
  celular_e164: string | null;
  sessoes: SessaoCompleta[];
  /** Da anamnese, mostrado no topo da ficha. */
  planoTerapeutico: string | null;
};

export class ErroValidacao extends Error {
  constructor(readonly erros: Record<string, string>) {
    super(Object.values(erros).join(' '));
    this.name = 'ErroValidacao';
  }
}

// Quebras de linha, tabulações e outros caracteres de controle nunca entram no cadastro.
// biome-ignore lint/suspicious/noControlCharactersInRegex: é justamente o que se quer tirar.
const CONTROLE = /[\u0000-\u001f\u007f]/g;

const limpo = (s: string | null | undefined) => {
  const t = s?.replace(CONTROLE, ' ').trim() ?? '';
  return t === '' ? null : t;
};

/** Os campos de texto que já estavam gravados (para não travar o que veio do app antigo). */
export type CadastroAnterior = Partial<
  Pick<
    DadosPaciente,
    | 'nome'
    | 'nascimento'
    | 'formacao'
    | 'profissao'
    | 'nacionalidade'
    | 'naturalidade'
    | 'cpf'
    | 'email'
    | 'celular'
    | 'contato_nome'
    | 'contato_telefone'
  >
>;

/**
 * Confere e normaliza. CPF e celular vazios são aceitos; preenchidos, precisam estar certos.
 * Formatos fixos (01/11): nome, naturalidade, profissão, formação, nacionalidade, e-mail e
 * telefones só com os caracteres e o tamanho de cada formato. Um valor que já estava gravado
 * igual (do app antigo) não é recusado: só o que a psicóloga digita agora passa pela regra. Vale
 * também para CPF, e-mail e celular: o app antigo deixava gravar CPF com os dígitos errados e
 * e-mail ou celular fora do formato, e isso não pode travar a edição do resto do cadastro.
 */
/**
 * CPF obrigatório no cadastro feito na tela (Bruno, 03/11), menos para estrangeiros (nacionalidade
 * escolhida e diferente de Brasileira). Paciente já gravado sem CPF (app antigo) continua podendo ser
 * editado sem ele, e o CPF errado que veio do app antigo pode ser apagado (quando a psicóloga não
 * sabe o certo). Fica fora de validarPaciente para não valer na planilha nem no app antigo.
 */
export function exigirCpf(d: DadosPaciente, cpfAnterior?: string | null): void {
  if (limpo(d.cpf)) return;
  const nacionalidade = limpo(d.nacionalidade);
  // "Brasil" é o que o app antigo gravava para brasileiros (o país, não a nacionalidade).
  if (nacionalidade && nacionalidadeDoPais(nacionalidade) !== 'Brasileira') return;
  if (cpfAnterior === null) return;
  if (cpfAnterior !== undefined && !cpfValido(cpfAnterior)) return;
  throw new ErroValidacao({ cpf: 'Digite o CPF (só estrangeiros podem ficar sem).' });
}

/**
 * E-mail e celular obrigatórios no cadastro feito na tela (cadastro rápido, Bruno 06/11). Como o
 * CPF, fica fora de validarPaciente: a planilha e o app antigo continuam entrando sem eles, e quem
 * já está gravado sem e-mail ou sem celular continua podendo ser editado assim. Quem tinha e apagou
 * precisa preencher de novo.
 */
export function exigirContato(
  d: DadosPaciente,
  anterior?: { email: string | null; celular: string | null },
): void {
  const erros: Record<string, string> = {};
  if (!limpo(d.email) && (!anterior || limpo(anterior.email))) erros.email = 'Digite o e-mail.';
  if (!limpo(d.celular) && (!anterior || limpo(anterior.celular)))
    erros.celular = 'Digite o celular. Ex.: (11) 98888-7777';
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
}

export function validarPaciente(d: DadosPaciente, anterior: CadastroAnterior = {}): DadosPaciente {
  const erros: Record<string, string> = {};
  const novo = (k: keyof CadastroAnterior, v: string | null) =>
    v !== null && v !== (limpo(anterior[k]) ?? null);
  const nome = limpo(d.nome);
  if (!nome) erros.nome = 'Digite o nome.';
  else if (novo('nome', nome) && !nomeValido(nome))
    erros.nome = `Use só letras, espaços, ponto, hífen e apóstrofo (até ${LIMITES.nome}).`;
  // Nascimento no futuro é erro de digitação (o que já veio gravado assim do app antigo passa).
  const nascimento = limpo(d.nascimento);
  if (nascimento && novo('nascimento', nascimento) && nascimento > hojeLocal())
    erros.nascimento = 'O nascimento não pode ser depois de hoje.';
  // O CPF é gravado só com os números, e a tela mostra com a pontuação: compara os números.
  const cpf = limpo(d.cpf);
  const cpfAnterior = limpo(anterior.cpf);
  if (cpf && digitos(cpf) !== (cpfAnterior && digitos(cpfAnterior)) && !cpfValido(cpf))
    erros.cpf = 'CPF inválido: confira os números.';
  const email = limpo(d.email);
  if (email && novo('email', email) && (!emailValido(email) || !emailSeguro(email)))
    erros.email = 'E-mail inválido.';
  const celular = limpo(d.celular);
  if (
    celular &&
    novo('celular', celular) &&
    (!normalizarCelular(celular) || !telefoneValido(celular))
  )
    erros.celular = 'Celular inválido. Ex.: (11) 98888-7777';
  // O app antigo gravava "() -" quando o telefone ficava em branco.
  const contatoTelefone = digitos(d.contato_telefone ?? '') ? limpo(d.contato_telefone) : null;
  if (novo('contato_telefone', contatoTelefone) && !telefoneValido(contatoTelefone ?? ''))
    erros.contato_telefone = 'Telefone inválido. Ex.: (11) 98888-7777';
  const contatoNome = limpo(d.contato_nome);
  if (novo('contato_nome', contatoNome) && !nomeValido(contatoNome ?? ''))
    erros.contato_nome = 'Use só letras, espaços, ponto, hífen e apóstrofo.';
  for (const k of ['formacao', 'profissao'] as const) {
    const v = limpo(d[k]);
    if (novo(k, v) && !textoValido(v ?? ''))
      erros[k] = `Use letras, números e pontuação simples (até ${LIMITES.texto}).`;
  }
  const nacionalidade = limpo(d.nacionalidade);
  if (
    novo('nacionalidade', nacionalidade) &&
    !(NACIONALIDADES as readonly string[]).includes(nacionalidade ?? '')
  )
    erros.nacionalidade = 'Escolha uma nacionalidade da lista.';
  const naturalidade = limpo(d.naturalidade);
  if (novo('naturalidade', naturalidade)) {
    const { cidade, uf } = lerNaturalidade(naturalidade);
    if (!nomeValido(cidade, LIMITES.texto) || (uf && !(UFS as readonly string[]).includes(uf)))
      erros.naturalidade = 'Digite só o nome da cidade e escolha o estado.';
  }
  if (d.valor_sessao_centavos !== null && d.valor_sessao_centavos < 0)
    erros.valor_sessao_centavos = 'Valor inválido.';
  const pagadorCpf = limpo(d.pagador_cpf);
  if (pagadorCpf && !cpfValido(pagadorCpf)) erros.pagador_cpf = 'CPF inválido: confira os números.';
  else if (pagadorCpf && cpf && digitos(pagadorCpf) === digitos(cpf))
    erros.pagador_cpf = 'É o CPF do próprio paciente: deixe em branco.';
  const pagadorNome = limpo(d.pagador_nome);
  if (pagadorNome && !nomeValido(pagadorNome))
    erros.pagador_nome = 'Use só letras, espaços, ponto, hífen e apóstrofo.';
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
    contato_nome: contatoNome,
    contato_telefone: contatoTelefone,
    ...(d.tipo === undefined ? {} : { tipo: limpo(d.tipo) }),
    ...(d.convenio_id === undefined ? {} : { convenio_id: limpo(d.convenio_id) }),
    ...(d.pagador_nome === undefined ? {} : { pagador_nome: pagadorNome }),
    ...(d.pagador_cpf === undefined
      ? {}
      : { pagador_cpf: pagadorCpf ? digitos(pagadorCpf) : null }),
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

/**
 * Dois pacientes não podem ter o mesmo CPF (pedido do Bruno, 2026-10-23). Conta também quem está
 * na lixeira: restaurar depois criaria a duplicata. Na edição, só confere se o CPF mudou, para um
 * banco antigo que já tenha CPF repetido continuar editável.
 */
function conferirCpfUnico(banco: Banco, cpf: string | null, id: string | null) {
  if (!cpf) return;
  if (id) {
    const atual = valor<string | null>(banco, 'SELECT cpf FROM pacientes WHERE id = ?', [id]);
    if (atual === cpf) return;
  }
  const outro = banco.all<{ nome: string; codigo: string; excluido_em: string | null }>(
    'SELECT nome, codigo, excluido_em FROM pacientes WHERE cpf = ? AND id <> ? LIMIT 1',
    [cpf, id ?? ''],
  )[0];
  if (outro)
    throw new ErroValidacao({
      cpf: `CPF já cadastrado para ${outro.nome} (${outro.codigo})${outro.excluido_em ? ', que está na lixeira: restaure esse cadastro em vez de criar outro' : ''}.`,
    });
}

/** Cria o paciente e devolve o id. */
export function criarPaciente(banco: Banco, dados: DadosPaciente, agora = new Date()): string {
  const d = validarPaciente(dados);
  const iso = agora.toISOString();
  const id = uuidv7();
  emTransacao(banco, () => {
    conferirCpfUnico(banco, d.cpf, null);
    const tipo = conferirTipoDoPaciente(banco, d.tipo ?? null, d.convenio_id ?? null);
    inserir(banco, schema.pacientes, {
      id,
      criado_em: iso,
      atualizado_em: iso,
      codigo: proximoCodigo(banco),
      ...colunasPaciente(d),
      ...tipo,
      pagador_nome: d.pagador_nome ?? null,
      pagador_cpf: d.pagador_cpf ?? null,
      // Data do aparelho: depois das 21h o UTC já é o dia seguinte.
      cadastrado_em: hojeLocal(agora),
    });
    gravarContato(banco, id, d, iso);
  });
  return id;
}

/** O que está gravado agora, para a regra dos formatos só valer para o que mudou. */
export function cadastroGravado(banco: Banco, id: string): CadastroAnterior {
  const [p] = banco.all<CadastroAnterior>(
    `SELECT p.nome, p.nascimento, p.formacao, p.profissao, p.nacionalidade, p.naturalidade, p.cpf, p.email, p.celular,
            c.nome AS contato_nome, c.telefone AS contato_telefone
       FROM pacientes p
       LEFT JOIN contatos_emergencia c
         ON c.id = (SELECT id FROM contatos_emergencia
                     WHERE paciente_id = p.id AND excluido_em IS NULL ORDER BY criado_em LIMIT 1)
      WHERE p.id = ?`,
    [id],
  );
  return p ?? {};
}

/**
 * Mudou o tipo ou o convênio do paciente: as sessões que já aconteceram (ou sem data, do app
 * antigo) e não têm origem própria ficam com a que o paciente tinha até agora, para o desconto do
 * convênio não valer para trás. As sessões futuras sem origem seguem o paciente. É uma edição
 * normal (`atualizado_em`), então vai para os outros aparelhos como qualquer outra.
 */
function carimbarOrigemAnterior(
  banco: Banco,
  id: string,
  novo: { tipo: string | null; convenio_id: string | null },
  hoje: string,
  iso: string,
) {
  const [atual] = banco.all<{ tipo: string | null; convenio_id: string | null }>(
    'SELECT tipo, convenio_id FROM pacientes WHERE id = ?',
    [id],
  );
  if (!atual) return;
  const tipoAtual = atual.tipo || 'particular';
  if (tipoAtual === (novo.tipo || 'particular') && atual.convenio_id === novo.convenio_id) return;
  banco.run(
    `UPDATE sessoes SET tipo = ?, convenio_id = ?, atualizado_em = ?
     WHERE paciente_id = ? AND tipo IS NULL AND (data IS NULL OR data <= ?)`,
    [tipoAtual, atual.convenio_id, iso, id, hoje],
  );
}

export function editarPaciente(banco: Banco, id: string, dados: DadosPaciente, agora = new Date()) {
  const d = validarPaciente(dados, cadastroGravado(banco, id));
  const iso = agora.toISOString();
  const c = colunasPaciente(d);
  emTransacao(banco, () => {
    conferirCpfUnico(banco, d.cpf, id);
    const antes = valor<string>(banco, 'SELECT status FROM pacientes WHERE id = ?', [id]);
    // Posto de volta em ativo à mão: a regra dos 90 dias recomeça a contar de hoje.
    if (antes && antes !== 'ativo' && d.status === 'ativo')
      marcarReativado(banco, id, hojeLocal(agora), agora);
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
    if (d.tipo !== undefined) {
      const t = conferirTipoDoPaciente(banco, d.tipo, d.convenio_id ?? null);
      carimbarOrigemAnterior(banco, id, t, hojeLocal(agora), iso);
      banco.run('UPDATE pacientes SET tipo = ?, convenio_id = ? WHERE id = ?', [
        t.tipo,
        t.convenio_id,
        id,
      ]);
    }
    if (d.pagador_nome !== undefined || d.pagador_cpf !== undefined)
      banco.run('UPDATE pacientes SET pagador_nome = ?, pagador_cpf = ? WHERE id = ?', [
        d.pagador_nome ?? null,
        d.pagador_cpf ?? null,
        id,
      ]);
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
            valor_sessao_centavos, status, cadastrado_em, tipo, convenio_id, pagador_nome,
            pagador_cpf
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
              evolucao, observacoes, tipo, convenio_id, online, link_reuniao, convite_email,
              transcricao, pago_em, receita_saude_em, pacote_id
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
        tipo: (s.tipo as string | null) ?? null,
        convenio_id: (s.convenio_id as string | null) ?? null,
        online: Number(s.online) === 1,
        link_reuniao: (s.link_reuniao as string | null) ?? null,
        convite_email: (s.convite_email as string | null) ?? null,
        transcricao: (s.transcricao as string | null) ?? null,
        pago_em: (s.pago_em as string | null) ?? null,
        receita_saude_em: (s.receita_saude_em as string | null) ?? null,
        pacote_id: (s.pacote_id as string | null) ?? null,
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
    tipo: texto('tipo'),
    convenio_id: texto('convenio_id'),
    pagador_nome: texto('pagador_nome'),
    pagador_cpf: texto('pagador_cpf'),
    sessoes,
    planoTerapeutico: planoTerapeutico(banco, id),
  };
}
