// Tipos de paciente e o cadastro de convênios e plataformas (pedido do Bruno, 28/10). O tipo diz por
// onde o paciente chegou: Particular, Convênio, Plataforma, Outro ou um que a psicóloga criar. Os
// tipos "com cadastro" têm a lista de convênios ou plataformas, cada um com a mensalidade e o
// desconto sobre a sessão: é o custo de aquisição de cliente que o Financeiro e o Painel mostram.
//
// A lista de tipos é uma configuração (sincroniza como as outras); cada convênio é uma linha da
// tabela `convenios`, para dois aparelhos poderem cadastrar convênios diferentes sem internet.
import { type Banco, inserir, schema, uuidv7, valor } from '@psixia/db';
import { ErroValidacao } from './pacientes';

export type TipoPaciente = {
  /** Gravado no paciente. Os padrões têm id fixo; os criados, um id novo. */
  id: string;
  nome: string;
  /** Tem cadastro de convênios ou plataformas (mensalidade e desconto). */
  cadastro: boolean;
};

/** Paciente sem tipo (todos os que vieram do app antigo) é Particular. */
export const TIPO_PADRAO = 'particular';

export const TIPOS_PADRAO: readonly TipoPaciente[] = [
  { id: 'particular', nome: 'Particular', cadastro: false },
  { id: 'convenio', nome: 'Convênio', cadastro: true },
  { id: 'plataforma', nome: 'Plataforma', cadastro: true },
  { id: 'outro', nome: 'Outro', cadastro: false },
];

/** Chave em `configuracoes` com a lista de tipos (JSON). Sem ela, valem os padrões. */
export const CHAVE_TIPOS = 'pacientes.tipos';

export type DadosConvenio = {
  nome: string;
  tipo: string;
  mensalidade_centavos: number | null;
  /** Em %, de 0 a 100 (ex.: 12.5). */
  desconto_percentual: number | null;
  /** `AAAA-MM-DD` */
  inicio: string;
  fim: string | null;
  /** Grupo F (06/11), para a guia TISS: registro da operadora na ANS e o código do prestador. */
  registro_ans?: string | null;
  codigo_prestador?: string | null;
};

export type Convenio = DadosConvenio & {
  id: string;
  /** Pacientes (fora da lixeira) ligados a este convênio. */
  pacientes: number;
};

export type Atendimento = {
  tipos: TipoPaciente[];
  convenios: Convenio[];
  /** Pacientes de cada tipo (os sem tipo contam em Particular). */
  pacientesPorTipo: Record<string, number>;
};

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function listarTipos(banco: Banco): TipoPaciente[] {
  const v = valor<string>(
    banco,
    'SELECT valor FROM configuracoes WHERE chave = ? AND excluido_em IS NULL',
    [CHAVE_TIPOS],
  );
  if (!v) return TIPOS_PADRAO.map((t) => ({ ...t }));
  try {
    const lista = JSON.parse(v) as unknown;
    if (!Array.isArray(lista)) throw new Error('lista');
    const tipos = lista
      .filter(
        (t): t is TipoPaciente =>
          typeof t?.id === 'string' && typeof t?.nome === 'string' && t.nome.trim() !== '',
      )
      .map((t) => ({ id: t.id, nome: t.nome, cadastro: t.cadastro === true }));
    // Particular nunca some: é o tipo de quem não tem tipo.
    if (!tipos.some((t) => t.id === TIPO_PADRAO))
      tipos.unshift({ id: TIPO_PADRAO, nome: 'Particular', cadastro: false });
    return tipos;
  } catch {
    return TIPOS_PADRAO.map((t) => ({ ...t }));
  }
}

export function listarConvenios(banco: Banco): Convenio[] {
  return banco
    .all<{
      id: string;
      nome: string;
      tipo: string;
      mensalidade_centavos: number | null;
      desconto_percentual: number | null;
      inicio: string;
      fim: string | null;
      registro_ans: string | null;
      codigo_prestador: string | null;
      pacientes: number;
    }>(
      `SELECT c.id, c.nome, c.tipo, c.mensalidade_centavos, c.desconto_percentual, c.inicio, c.fim,
              c.registro_ans, c.codigo_prestador,
              (SELECT count(*) FROM pacientes p
                WHERE p.convenio_id = c.id AND p.excluido_em IS NULL) AS pacientes
         FROM convenios c WHERE c.excluido_em IS NULL
        ORDER BY c.nome COLLATE NOCASE`,
    )
    .map((c) => ({
      ...c,
      mensalidade_centavos: c.mensalidade_centavos === null ? null : Number(c.mensalidade_centavos),
      desconto_percentual: c.desconto_percentual === null ? null : Number(c.desconto_percentual),
      pacientes: Number(c.pacientes),
    }));
}

export function obterAtendimento(banco: Banco): Atendimento {
  const tipos = listarTipos(banco);
  const pacientesPorTipo: Record<string, number> = {};
  for (const l of banco.all<{ tipo: string | null; n: number }>(
    'SELECT tipo, count(*) AS n FROM pacientes WHERE excluido_em IS NULL GROUP BY tipo',
  )) {
    const id = l.tipo ?? TIPO_PADRAO;
    pacientesPorTipo[id] = (pacientesPorTipo[id] ?? 0) + Number(l.n);
  }
  return { tipos, convenios: listarConvenios(banco), pacientesPorTipo };
}

/**
 * Grava a lista de tipos. Não deixa sumir um tipo que algum paciente usa, nem tirar o cadastro de
 * um tipo que ainda tem convênios: o que já está gravado precisa continuar com nome.
 */
export function salvarTipos(banco: Banco, tipos: readonly TipoPaciente[], agora = new Date()) {
  const limpos = tipos.map((t) => ({
    id: t.id.trim() || uuidv7(),
    nome: t.nome.trim().replace(/\s+/g, ' '),
    cadastro: t.cadastro,
  }));
  const erros: Record<string, string> = {};
  if (!limpos.some((t) => t.id === TIPO_PADRAO))
    erros.tipos = 'Particular não pode sair: é o tipo de quem não tem outro.';
  const nomes = new Set<string>();
  for (const t of limpos) {
    const n = t.nome.toLocaleLowerCase('pt-BR');
    if (!n) erros.tipos = 'Todo tipo precisa de nome.';
    else if (nomes.has(n)) erros.tipos = `O tipo "${t.nome}" está repetido.`;
    nomes.add(n);
  }
  const atendimento = obterAtendimento(banco);
  for (const antigo of atendimento.tipos) {
    const novo = limpos.find((t) => t.id === antigo.id);
    const usados = atendimento.pacientesPorTipo[antigo.id] ?? 0;
    if (!novo && usados)
      erros.tipos = `${usados} ${usados === 1 ? 'paciente é' : 'pacientes são'} do tipo "${antigo.nome}": mude ${usados === 1 ? 'o paciente' : 'os pacientes'} de tipo antes de apagar.`;
    const convenios = atendimento.convenios.filter((c) => c.tipo === antigo.id).length;
    if (convenios && !novo?.cadastro)
      erros.tipos = `"${antigo.nome}" tem ${convenios} ${convenios === 1 ? 'cadastro' : 'cadastros'}: apague ${convenios === 1 ? 'o cadastro' : 'os cadastros'} antes.`;
  }
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  const iso = agora.toISOString();
  banco.run(
    `INSERT INTO configuracoes (id, criado_em, atualizado_em, chave, valor) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em,
       excluido_em = NULL`,
    [uuidv7(), iso, iso, CHAVE_TIPOS, JSON.stringify(limpos)],
  );
}

export function validarConvenio(banco: Banco, d: DadosConvenio): DadosConvenio {
  const erros: Record<string, string> = {};
  const nome = d.nome.trim().replace(/\s+/g, ' ');
  if (!nome) erros.nome = 'Digite o nome.';
  const tipo = listarTipos(banco).find((t) => t.id === d.tipo);
  if (!tipo?.cadastro) erros.tipo = 'Escolha um tipo com cadastro (Convênio ou Plataforma).';
  if (d.mensalidade_centavos !== null && d.mensalidade_centavos < 0)
    erros.mensalidade_centavos = 'Mensalidade inválida.';
  const p = d.desconto_percentual;
  if (p !== null && !(p >= 0 && p <= 100))
    erros.desconto_percentual = 'O desconto vai de 0 a 100%.';
  if (!DATA.test(d.inicio)) erros.inicio = 'Diga desde quando.';
  if (d.fim && !DATA.test(d.fim)) erros.fim = 'Data inválida.';
  else if (d.fim && d.fim < d.inicio) erros.fim = 'Termina antes de começar.';
  const ans = d.registro_ans?.replace(/\D/g, '') || null;
  if (ans && ans.length !== 6) erros.registro_ans = 'O registro na ANS tem 6 números.';
  const prestador = d.codigo_prestador?.trim() || null;
  if (Object.keys(erros).length) throw new ErroValidacao(erros);
  return {
    nome,
    tipo: d.tipo,
    mensalidade_centavos: d.mensalidade_centavos || null,
    desconto_percentual: p ? Math.round(p * 100) / 100 : null,
    inicio: d.inicio,
    fim: d.fim || null,
    registro_ans: ans,
    codigo_prestador: prestador,
  };
}

/** Cria (`id` nulo) ou edita um convênio; devolve o id. */
export function salvarConvenio(
  banco: Banco,
  id: string | null,
  dados: DadosConvenio,
  agora = new Date(),
): string {
  const d = validarConvenio(banco, dados);
  const iso = agora.toISOString();
  if (id) {
    banco.run(
      `UPDATE convenios SET nome = ?, tipo = ?, mensalidade_centavos = ?, desconto_percentual = ?,
         inicio = ?, fim = ?, registro_ans = ?, codigo_prestador = ?, atualizado_em = ?
       WHERE id = ? AND excluido_em IS NULL`,
      [
        d.nome,
        d.tipo,
        d.mensalidade_centavos,
        d.desconto_percentual,
        d.inicio,
        d.fim,
        d.registro_ans ?? null,
        d.codigo_prestador ?? null,
        iso,
        id,
      ],
    );
    // Mudou de tipo (ex.: era Convênio, é Plataforma): os pacientes ligados acompanham.
    banco.run(
      'UPDATE pacientes SET tipo = ?, atualizado_em = ? WHERE convenio_id = ? AND tipo IS NOT ?',
      [d.tipo, iso, id, d.tipo],
    );
    return id;
  }
  const novo = uuidv7();
  inserir(banco, schema.convenios, { id: novo, criado_em: iso, atualizado_em: iso, ...d });
  return novo;
}

/** Vai para a lixeira só sem pacientes ligados; com pacientes, o certo é dizer até quando valeu. */
export function excluirConvenio(banco: Banco, id: string, agora = new Date()) {
  const n = Number(
    valor<number>(
      banco,
      'SELECT count(*) FROM pacientes WHERE convenio_id = ? AND excluido_em IS NULL',
      [id],
    ) ?? 0,
  );
  const sessoes = Number(
    valor<number>(
      banco,
      'SELECT count(*) FROM sessoes WHERE convenio_id = ? AND excluido_em IS NULL',
      [id],
    ) ?? 0,
  );
  if (!n && sessoes)
    throw new ErroValidacao({
      convenio: `${sessoes} ${sessoes === 1 ? 'sessão foi registrada' : 'sessões foram registradas'} por este cadastro. Se você saiu, preencha "Até" em vez de apagar: o histórico do Financeiro continua certo.`,
    });
  if (n)
    throw new ErroValidacao({
      convenio: `${n} ${n === 1 ? 'paciente está ligado' : 'pacientes estão ligados'} a este cadastro. Se você saiu, preencha "Até" em vez de apagar: o histórico do Financeiro continua certo.`,
    });
  const iso = agora.toISOString();
  banco.run('UPDATE convenios SET excluido_em = ?, atualizado_em = ? WHERE id = ?', [iso, iso, id]);
}

/**
 * Confere o tipo e o convênio de um paciente: o tipo precisa existir; o convênio só vale num tipo
 * com cadastro e precisa ser desse tipo.
 */
export function conferirTipoDoPaciente(
  banco: Banco,
  tipo: string | null,
  convenioId: string | null,
): { tipo: string | null; convenio_id: string | null } {
  if (!tipo) return { tipo: null, convenio_id: null };
  const t = listarTipos(banco).find((x) => x.id === tipo);
  if (!t) throw new ErroValidacao({ tipo: 'Tipo de paciente desconhecido.' });
  if (!t.cadastro || !convenioId) return { tipo, convenio_id: null };
  const doTipo = valor<string>(
    banco,
    'SELECT tipo FROM convenios WHERE id = ? AND excluido_em IS NULL',
    [convenioId],
  );
  if (doTipo !== tipo)
    throw new ErroValidacao({ convenio_id: `Escolha um(a) ${t.nome} da lista.` });
  return { tipo, convenio_id: convenioId };
}
