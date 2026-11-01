// Bancos da versão antiga (1.x) INVENTADOS. Nada aqui vem do banco real: os formatos (datas DD/MM/AAAA,
// valores "150,00" em texto, horas "14h", máscaras vazias "() -", 01/01/2000…) foram copiados das
// contagens do mapa do banco, nunca do conteúdo. Servem para provar que o migrador não perde nada.
//
// O schema aqui é uma cópia independente do que o app antigo cria (modules/conexao.py): é o
// "oráculo" dos testes, de propósito separado do código do migrador.
import fc from 'fast-check';
import {
  type BancoLegado,
  COLUNAS_1_0_6_0,
  type Linha,
  nomeColuna,
  type Variante,
} from './esquema';

export * from './esquema';

// ─── Geradores de valores, com os formatos encontrados no banco real ────────────────────────

const NOMES = [
  'Ana',
  'Bruno',
  'Carla',
  'Davi',
  'Élida',
  'Fábio',
  'Gisele',
  'Hugo',
  'Íris',
  'Joaquim',
];
const SOBRENOMES = ['Souza', "D'Ávila", 'Conceição', 'Müller', 'Nóbrega', 'Ishikawa', 'Silva'];

const umDe = <T>(...v: T[]) => fc.constantFrom(...v);
const dd = (n: number) => String(n).padStart(2, '0');

/** Data válida no formato do app antigo (DD/MM/AAAA) ou ISO, conforme a variante. */
const dataArb = (iso: boolean, anoMin = 2023, anoMax = 2026) =>
  fc
    .record({
      a: fc.integer({ min: anoMin, max: anoMax }),
      m: fc.integer({ min: 1, max: 12 }),
      d: fc.integer({ min: 1, max: 28 }),
    })
    .map(({ a, m, d }) => (iso ? `${a}-${dd(m)}-${dd(d)}` : `${dd(d)}/${dd(m)}/${a}`));

/** Texto clínico: acentos, aspas, emoji, quebras de linha, textos longos e o caso vazio. */
const textoClinico = fc.oneof(
  { weight: 3, arbitrary: fc.constant('') },
  { weight: 4, arbitrary: fc.string({ minLength: 1, maxLength: 60 }) },
  {
    weight: 3,
    arbitrary: umDe(
      'Relato inventado: "dorme mal", ansiedade; café ☕ às 3h.\nSegunda linha.',
      "Texto com 'aspas' e acentuação: ção, ã, é, ü, ñ.",
      '   espaços nas pontas   ',
      '😀 emoji e símbolos ✓ → ₢',
      'x'.repeat(7000),
    ),
  },
);

const cpfArb = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: 0, max: 999_999_999 }).map(formatarCpfValido) },
  {
    weight: 2,
    arbitrary: umDe('000.000.000-00', '12345678900', '123.456.789-0', '', '..-', '111.111.111-11'),
  },
);

function formatarCpfValido(base: number): string {
  const d = String(base).padStart(9, '0').split('').map(Number);
  for (const n of [9, 10]) {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += (d[i] ?? 0) * (n + 1 - i);
    const r = (soma * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  const s = d.join('');
  return `${s.slice(0, 3)}.${s.slice(3, 6)}.${s.slice(6, 9)}-${s.slice(9)}`;
}

/** Os 8 formatos de celular vistos no banco. */
const celularArb = fc
  .tuple(fc.integer({ min: 11, max: 99 }), fc.integer({ min: 10_000_000, max: 99_999_999 }))
  .chain(([ddd, n]) => {
    const s = String(n);
    return umDe(
      `(${ddd}) 9${s.slice(0, 4)}-${s.slice(4)}`,
      `${ddd}9${s}`,
      `+55 ${ddd} 9${s.slice(0, 4)}-${s.slice(4)}`,
      `(${ddd}) ${s.slice(0, 4)}-${s.slice(4)}`,
      `55${ddd}9${s}`,
      `0${ddd}9${s}`,
      `+351 912 345 678`,
      '() -',
    );
  });

/** Valor da sessão: REAL na maior parte, texto "150,00" (tela de edição), e casos raros. */
const valorSessaoArb = fc.oneof(
  { weight: 10, arbitrary: umDe(0, 80, 100, 120, 150, 150.5, 99.99) },
  { weight: 3, arbitrary: umDe('150,00', '120,5', '1.500,00', '80', '150.00', '0,99') },
  { weight: 1, arbitrary: umDe(null, '', 'R$ 150,00') },
);

const horaArb = fc.oneof(
  { weight: 12, arbitrary: fc.integer({ min: 7, max: 21 }).map((h) => `${dd(h)}h`) },
  { weight: 2, arbitrary: umDe('09H', '07h-08h', '8h30', '14:00', '19', '', 'manhã') },
);

const pacienteArb = (opts: { iso: boolean; idNumerico: boolean }) =>
  fc.record({
    nome: fc.tuple(umDe(...NOMES), umDe(...SOBRENOMES)).map(([n, s]) => `${n} ${s} (inventado)`),
    data_nascimento: fc.oneof(
      { weight: 9, arbitrary: dataArb(opts.iso, 1940, 2015) },
      { weight: 1, arbitrary: fc.constant(opts.iso ? '2000-01-01' : '01/01/2000') },
      { weight: 1, arbitrary: umDe('31/02/1990', '', null) },
    ),
    idade: fc.option(fc.integer({ min: 5, max: 90 })),
    sexo: fc.option(umDe('Masculino', 'Feminino', 'Não-binário', 'Outro', 'Prefere não dizer')),
    escolaridade: umDe(
      'Fundamental',
      'Médio',
      'Superior',
      'Pós-graduação',
      'Mestrado',
      'Doutorado',
    ),
    profissao: fc.option(umDe('', 'Professora', 'Engenheiro', 'Estudante')),
    nacionalidade: umDe('Brasil', 'Portugal', 'Argentina'),
    naturalidade: fc.option(umDe('', 'São Paulo', 'Belo Horizonte', 'Lisboa')),
    cpf: cpfArb,
    email: fc.option(umDe('', 'pessoa@example.com', 'sem-arroba')),
    celular: celularArb,
    contato_emergencia: fc.option(umDe('() -', '', '(31) 98888-7777')),
    valor: umDe(0, 100, 120, 150),
    data_cadastro: dataArb(opts.iso),
    data_primeira_sessao: fc.constant(null),
    data_ultima_sessao: fc.constant(null),
    formacao: fc.option(umDe('', 'Psicologia', 'Direito')),
    nome_contato_emergencia: fc.option(umDe('', 'Contato Inventado')),
    status: umDe('Ativo', 'Inativo', 'Inativo', 'Recebeu Alta', null),
  });

const sessaoArb = (iso: boolean) =>
  fc.record({
    data: fc.oneof(
      { weight: 20, arbitrary: dataArb(iso) },
      { weight: 1, arbitrary: umDe('', '2024/13/01') },
    ),
    hora: horaArb,
    objetivo: fc.oneof(
      { weight: 9, arbitrary: textoClinico },
      { weight: 1, arbitrary: fc.constant('') },
    ),
    descricao: textoClinico,
    observacoes: fc.oneof(
      { weight: 19, arbitrary: fc.constant('') },
      { weight: 1, arbitrary: textoClinico },
    ),
    paga: fc.oneof(
      { weight: 30, arbitrary: fc.constant(1) },
      { weight: 1, arbitrary: umDe(0, null) },
    ),
    valor: valorSessaoArb,
    presenca: fc.oneof(
      { weight: 11, arbitrary: fc.constant(1) },
      { weight: 1, arbitrary: fc.constant(0) },
    ),
  });

const boolArb = fc.oneof(
  { weight: 10, arbitrary: umDe(0, 1) },
  { weight: 1, arbitrary: umDe(null, '1') },
);

const historicoArb = fc.record({
  toma_medicacao: boolArb,
  deficiente: boolArb,
  doencas_cronicas: boolArb,
  acompanhamento_medico: textoClinico,
  medicamentos: textoClinico,
  uso_substancias: textoClinico,
  uso_substancias_bool: boolArb,
  condicoes_clinicas: textoClinico,
  sintomas: textoClinico,
  consultou_psicologo: boolArb,
  possui_rede_apoio: boolArb,
  acompanhamento_psicologico: textoClinico,
  rede_apoio_descricao: textoClinico,
  comportamentos_risco: textoClinico,
});

const CAMPOS_ANAMNESE = COLUNAS_1_0_6_0.anamnese.map(nomeColuna).slice(2, -1);
const anamneseArb = (iso: boolean) =>
  fc
    .tuple(
      fc.array(textoClinico, {
        minLength: CAMPOS_ANAMNESE.length,
        maxLength: CAMPOS_ANAMNESE.length,
      }),
      dataArb(iso),
      fc.uuid({ version: 4 }),
    )
    .map(([textos, data, id]) => ({
      id,
      ...Object.fromEntries(CAMPOS_ANAMNESE.map((c, i) => [c, textos[i] ?? ''])),
      data_criacao: data,
    }));

export interface OpcoesGerador {
  variante?: Variante;
  minPacientes?: number;
  maxPacientes?: number;
  maxSessoesPorPaciente?: number;
}

/** Banco antigo inteiro, aleatório (para testes de propriedade com fast-check). */
export function bancoLegadoArb(opcoes: OpcoesGerador = {}): fc.Arbitrary<BancoLegado> {
  const variante = opcoes.variante ?? 'v1.0.6.0';
  const iso = variante === 'datas-iso';
  const idNumerico = variante === 'ids-numericos';
  const maxP = opcoes.maxPacientes ?? 12;
  const maxS = opcoes.maxSessoesPorPaciente ?? 6;
  const fichaArb = fc.record({
    paciente: pacienteArb({ iso, idNumerico }),
    sessoes: fc.array(sessaoArb(iso), { maxLength: maxS }),
    historico: fc.option(historicoArb, { freq: 3 }),
    anamnese: fc.array(anamneseArb(iso), { maxLength: 2 }),
  });
  return fc
    .record({
      fichas: fc.array(fichaArb, { minLength: opcoes.minPacientes ?? 0, maxLength: maxP }),
      orfas: fc.array(sessaoArb(iso), { maxLength: 2 }),
      profissional: fc.option(
        fc.record({
          nome: umDe('Profissional Inventada', ''),
          nascimento: umDe('//', '10/10/1980', ''),
          cpf: umDe('..-', '123.456.789-09'),
          cnpj: umDe('../-', '12.345.678/0001-90'),
          crp: umDe('04/123456', '/'),
          email: umDe('', 'clinica@example.com'),
          telefone: umDe('() -', '(31) 3333-4444'),
          logradouro: umDe('', 'Rua Inventada'),
          numero: umDe('', '100'),
          cidade: umDe('', 'Cidade Inventada'),
          estado: umDe('', 'MG'),
          cep: umDe('-', '30000-000'),
        }),
      ),
      eventos: fc.array(
        fc.record({
          titulo: umDe('Supervisão', 'Retorno'),
          descricao: textoClinico,
          data: dataArb(iso),
          hora: horaArb,
          duracao: umDe('50', '1h', '50 min', '', null),
          recorrencia_id: fc.option(fc.uuid({ version: 4 })),
        }),
        { maxLength: 2 },
      ),
    })
    .map(({ fichas, orfas, profissional, eventos }) =>
      montar(fichas, orfas, profissional, eventos, idNumerico),
    );
}

function montar(
  fichas: {
    paciente: Linha;
    sessoes: Linha[];
    historico: Linha | null;
    anamnese: Linha[];
  }[],
  orfas: Linha[],
  profissional: Linha | null,
  eventos: Linha[],
  idNumerico: boolean,
): BancoLegado {
  const banco: BancoLegado = {
    pacientes: [],
    sessoes: [],
    historico_medico: [],
    anamnese: [],
    eventos: [],
    recibos: [],
    profissional_cadastrado: [],
  };
  let sessaoId = 0;
  let historicoId = 0;
  const vistos = new Set<string>();
  fichas.forEach((f, i) => {
    const codigo = idNumerico ? String(i + 1) : `P${String(i + 1).padStart(6, '0')}`;
    banco.pacientes.push({ ...f.paciente, id: codigo });
    for (const s of f.sessoes) {
      sessaoId += 1 + (sessaoId % 7 === 3 ? 2 : 0); // buracos na sequência, como no real
      banco.sessoes.push({ ...s, id: sessaoId, paciente_id: codigo });
    }
    if (f.historico)
      banco.historico_medico.push({ ...f.historico, id: ++historicoId, id_paciente: codigo });
    for (const a of f.anamnese) {
      if (vistos.has(String(a.id))) continue;
      vistos.add(String(a.id));
      banco.anamnese.push({ ...a, paciente_id: codigo });
    }
    if (i % 5 === 1 && f.sessoes[0]) {
      banco.recibos.push({
        paciente_id: codigo,
        data_sessao: f.sessoes[0].data ?? '',
        hora_sessao: f.sessoes[0].hora ?? '',
        valor: 150,
        data_emissao: f.sessoes[0].data ?? '',
      });
    }
  });
  // Sessões de um código que não existe (o app antigo não tinha chave estrangeira ligada).
  for (const s of orfas) banco.sessoes.push({ ...s, id: ++sessaoId, paciente_id: 'P999999' });
  if (profissional) banco.profissional_cadastrado.push({ ...profissional, id: 1 });
  eventos.forEach((e, i) => {
    banco.eventos.push({ ...e, paciente_id: banco.pacientes[i]?.id ?? null });
  });
  return banco;
}

/**
 * Banco inventado fixo (mesma semente sempre), maior, com cada formato esquisito garantido pelo
 * menos uma vez. É o "banco de exemplo" dos testes e da página do verificador.
 */
export function bancoLegadoPadrao(variante: Variante = 'v1.0.6.0', pacientes = 150): BancoLegado {
  const [banco] = fc.sample(
    bancoLegadoArb({
      variante,
      minPacientes: pacientes,
      maxPacientes: pacientes,
      maxSessoesPorPaciente: 8,
    }),
    { seed: 20261020, numRuns: 1 },
  );
  if (!banco) throw new Error('gerador não produziu banco');
  // Garante os casos raros do mapa do banco, mesmo que o sorteio não tenha produzido.
  const p0 = banco.pacientes[0];
  if (p0) {
    const iso = variante === 'datas-iso';
    const iso2000 = iso ? '2000-01-01' : '01/01/2000';
    banco.pacientes.push({
      ...p0,
      id: proximoCodigo(banco, variante),
      data_nascimento: iso2000,
      contato_emergencia: '() -',
      cpf: '..-',
    });
    // Mesmo CPF de outro paciente (o banco real tem 2 repetidos).
    banco.pacientes.push({
      ...p0,
      id: proximoCodigo(banco, variante),
      celular: '+55 31 99999-0000',
      status: 'Recebeu Alta',
    });
    let id = Math.max(0, ...banco.sessoes.map((s) => Number(s.id))) + 1;
    for (const [hora, valor] of [
      ['07h-08h', '150,00'],
      ['09H', '1.500,00'],
      ['8h30', 'R$ 120,00'],
      ['manhã', ''],
    ] as const) {
      banco.sessoes.push({
        id: id++,
        paciente_id: p0.id ?? null,
        data: iso ? '2025-03-10' : '10/03/2025',
        hora,
        objetivo: '',
        descricao: 'Evolução inventada.',
        observacoes: '',
        paga: 1,
        valor,
        presenca: 0,
      });
    }
  }
  garantirEvento(banco, variante === 'datas-iso');
  return banco;
}

function garantirEvento(banco: BancoLegado, iso: boolean) {
  if (banco.eventos.length > 0) return;
  banco.eventos.push({
    id: 1,
    titulo: 'Supervisão',
    descricao: 'Evento inventado',
    data: iso ? '2025-04-01' : '01/04/2025',
    hora: '14h',
    duracao: '50 min',
    recorrencia_id: null,
    paciente_id: banco.pacientes[0]?.id ?? null,
  });
}

function proximoCodigo(banco: BancoLegado, variante: Variante): string {
  const n = banco.pacientes.length + 1;
  return variante === 'ids-numericos' ? String(n) : `P${String(n).padStart(6, '0')}`;
}
