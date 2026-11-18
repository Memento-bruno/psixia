import { aplicarMigracoes } from '@psixia/db';
import { abrirBancoNode } from '@psixia/db/node';
import { describe, expect, it } from 'vitest';
import {
  apagarCampanha,
  definirNaoContatar,
  obterCampanhas,
  registrarContatos,
  restaurarSugeridas,
  salvarCampanha,
  salvarCategorias,
} from '../banco/campanhas';
import type { PacienteLista, SessaoResumo, StatusPaciente } from '../banco/consultas';
import { ErroValidacao } from '../banco/pacientes';
import { mensagemMime } from '../nuvem/email';
import { devedoresDoMes, somarDias } from './analises';
import {
  agruparPorCategoria,
  alertaEtico,
  assuntoPreenchido,
  CAMPANHAS_PADRAO,
  CATEGORIAS_PADRAO,
  type Campanha,
  campanhaDeCobranca,
  FILTRO_VAZIO,
  filtrarPublico,
  listaDaCampanha,
  preencher,
  publicoDe,
  resultado,
} from './campanhas';
import { linkEmail, linkWhatsApp } from './mensagens';

const HOJE = '2026-10-29';
let n = 0;
const sessao = (diasAtras: number, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
  id: `s${n++}`,
  data: somarDias(HOJE, -diasAtras),
  hora_inicio: '14:00',
  presenca: diasAtras < 0 ? null : 'presente',
  paga: true,
  valor_centavos: 15000,
  ...extra,
});
const paciente = (
  id: string,
  status: StatusPaciente,
  sessoes: SessaoResumo[],
  extra: Partial<PacienteLista> = {},
): PacienteLista => ({
  id,
  codigo: `P${id}`,
  nome: `${id} Silva`,
  cpf: null,
  status,
  nascimento: null,
  alertas: [],
  sessoes,
  celular: '+5511999990000',
  email: null,
  ...extra,
});
const semanal = (desde: number, ate: number) => {
  const r: SessaoResumo[] = [];
  for (let d = desde; d >= ate; d -= 7) r.push(sessao(d));
  return r;
};

const PACIENTES = [
  // Vinha toda semana e sumiu há 40 dias: se afastando.
  paciente('Afastada', 'ativo', semanal(110, 40)),
  // Igual, mas já marcou a próxima: não entra.
  paciente('Marcada', 'ativo', [...semanal(110, 40), sessao(-3)]),
  // Veio há 10 dias e não tem a próxima.
  paciente('Solta', 'ativo', [sessao(17), sessao(10)]),
  // Inativos: um recente, um antigo demais, e um de alta (nunca entra).
  paciente('Recente', 'inativo', [sessao(120)]),
  paciente('Antigo', 'inativo', [sessao(900)]),
  paciente('Alta', 'alta', [sessao(60)]),
  // Aniversário daqui a 3 dias.
  paciente('Aniversario', 'ativo', [sessao(7), sessao(-7)], {
    nascimento: `1990-${somarDias(HOJE, 3).slice(5)}`,
  }),
];

const campanha = (id: string) => CAMPANHAS_PADRAO.find((c) => c.id === id) as Campanha;
const nomes = (xs: { paciente: PacienteLista }[]) => xs.map((x) => x.paciente.id);

describe('quem cada campanha alcança', () => {
  it('se afastando: ativo em risco e sem sessão marcada', () => {
    const r = publicoDe('se_afastando', PACIENTES, HOJE);
    expect(nomes(r)).toEqual(['Afastada']);
    expect(r[0]?.motivo).toMatch(/dias sem vir/);
  });

  it('sem próxima: veio há pouco e nada marcado, sem repetir quem está se afastando', () => {
    expect(nomes(publicoDe('sem_proxima', PACIENTES, HOJE))).toEqual(['Solta']);
  });

  it('inativos dos últimos 2 anos; alta nunca entra', () => {
    const r = publicoDe('inativos', PACIENTES, HOJE);
    expect(nomes(r)).toEqual(['Recente']);
    expect(r[0]?.motivo).toMatch(/parou de vir em jul\/2026 \(há 4 meses\)/);
    for (const p of [
      'se_afastando',
      'sem_proxima',
      'inativos',
      'aniversariantes',
      'ativos',
    ] as const)
      expect(nomes(publicoDe(p, PACIENTES, HOJE))).not.toContain('Alta');
  });

  it('aniversariantes dos próximos 7 dias', () => {
    const r = publicoDe('aniversariantes', PACIENTES, HOJE);
    expect(nomes(r)).toEqual(['Aniversario']);
    expect(r[0]?.motivo).toBe(`faz aniversário em ${somarDias(HOJE, 3).slice(8, 10)}/11`);
  });

  it('aniversário de inativos: só inativos, sem alta, e fora dos aniversariantes ativos', () => {
    const nasc = { nascimento: `1980-${somarDias(HOJE, 2).slice(5)}` };
    const l = [
      paciente('Parou', 'inativo', [sessao(300)], nasc),
      paciente('Ativa', 'ativo', [sessao(7), sessao(-7)], nasc),
      paciente('Alta', 'alta', [sessao(300)], nasc),
      paciente('SemData', 'inativo', [sessao(300)]),
    ];
    expect(nomes(publicoDe('aniversario_inativos', l, HOJE))).toEqual(['Parou']);
    expect(nomes(publicoDe('aniversariantes', l, HOJE))).toEqual(['Ativa']);
  });
});

describe('lista, pausa depois do contato e resultado', () => {
  it('contatado sai da lista por um tempo; quem pediu para não receber fica de fora', () => {
    const c = campanha('inativos');
    const contato = { paciente: 'Recente', campanha: c.id, canal: 'whatsapp' as const, em: HOJE };
    let l = listaDaCampanha(c, PACIENTES, { contatos: [contato], naoContatar: {} }, HOJE);
    expect(l.contatar).toEqual([]);
    expect(l.contatados.map((a) => a.id)).toEqual(['Recente']);
    expect(l.contatados[0]?.voltou).toBe(false);

    // 180 dias depois, volta para a lista.
    const depois = somarDias(HOJE, 181);
    l = listaDaCampanha(c, PACIENTES, { contatos: [contato], naoContatar: {} }, depois);
    expect(l.contatar.map((a) => a.id)).toEqual(['Recente']);
    l = listaDaCampanha(c, PACIENTES, { contatos: [], naoContatar: { Recente: HOJE } }, HOJE);
    expect(l.contatar).toEqual([]);
    expect(l.naoQuerem.map((a) => a.id)).toEqual(['Recente']);
  });

  it('voltou: marcou ou veio depois do contato, e conta no resultado', () => {
    const c = campanha('inativos');
    const contatos = [
      { paciente: 'Recente', campanha: c.id, canal: 'email' as const, em: somarDias(HOJE, -20) },
    ];
    const voltou = PACIENTES.map((p) =>
      p.id === 'Recente'
        ? { ...p, status: 'ativo' as const, sessoes: [...p.sessoes, sessao(-2)] }
        : p,
    );
    const l = listaDaCampanha(c, voltou, { contatos, naoContatar: {} }, HOJE);
    expect(l.contatados[0]).toMatchObject({ id: 'Recente', voltou: true });
    expect(resultado(c.id, contatos, voltou)).toEqual({ contatados: 1, voltaram: 1 });
    expect(resultado(c.id, contatos, PACIENTES)).toEqual({ contatados: 1, voltaram: 0 });
  });
});

describe('texto e links', () => {
  it('preenche o primeiro nome e o nome da psicóloga', () => {
    expect(preencher('Olá, {nome}!\n\n{profissional}', 'Ana Beatriz Lopes', 'Dra. Paula')).toBe(
      'Olá, Ana!\n\nDra. Paula',
    );
    expect(preencher('Olá, {nome}!\n\n{profissional}', 'Ana', '')).toBe('Olá, Ana!');
  });

  it('avisa quando o texto usa preço ou desconto como propaganda', () => {
    expect(alertaEtico('Volte com 20% de desconto!')).toMatch(/art\. 20/);
    expect(alertaEtico('Sessão por R$ 100')).not.toBeNull();
    for (const c of CAMPANHAS_PADRAO) expect(alertaEtico(c.texto)).toBeNull();
  });

  it('WhatsApp e e-mail com o texto pronto, um destinatário por vez', () => {
    expect(linkWhatsApp('+55 11 99999-0000', 'Oi, tudo bem?')).toBe(
      'https://wa.me/5511999990000?text=Oi%2C%20tudo%20bem%3F',
    );
    expect(linkEmail('ana@exemplo.com', 'Oi', 'Linha 1\nLinha 2')).toBe(
      'mailto:ana@exemplo.com?subject=Oi&body=Linha%201%0ALinha%202',
    );
  });
});

describe('guardado no banco', () => {
  it('textos, contatos e pedidos de não receber', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    expect(obterCampanhas(b).campanhas).toEqual(CAMPANHAS_PADRAO);

    const id = salvarCampanha(b, {
      id: '',
      nome: 'Férias',
      publico: 'ativos',
      assunto: '',
      texto: 'Olá, {nome}! Estarei de férias.',
    });
    salvarCampanha(b, { ...campanha('inativos'), texto: 'Novo texto' });
    const { campanhas } = obterCampanhas(b);
    expect(campanhas).toHaveLength(CAMPANHAS_PADRAO.length + 1);
    expect(campanhas.find((c) => c.id === id)).toMatchObject({ assunto: 'Férias' });
    expect(campanhas.find((c) => c.id === 'inativos')?.texto).toBe('Novo texto');
    expect(() =>
      salvarCampanha(b, { id: '', nome: ' ', publico: 'ativos', assunto: '', texto: '' }),
    ).toThrow(ErroValidacao);

    registrarContatos(b, [{ paciente: 'p1', campanha: id, canal: 'whatsapp', em: HOJE }]);
    definirNaoContatar(b, 'p2', HOJE);
    expect(obterCampanhas(b).contatos).toHaveLength(1);
    expect(obterCampanhas(b).naoContatar).toEqual({ p2: HOJE });
    definirNaoContatar(b, 'p2', null);
    expect(obterCampanhas(b).naoContatar).toEqual({});
  });
});

describe('mais públicos (30/10)', () => {
  const lista = [
    // Faltou há 5 dias e não remarcou.
    paciente('Faltou', 'ativo', [...semanal(40, 12), sessao(5, { presenca: 'falta' })]),
    // Faltou, mas já remarcou.
    paciente('Remarcou', 'ativo', [sessao(12), sessao(5, { presenca: 'falta' }), sessao(-2)]),
    // Veio 2 vezes e sumiu há 20 dias (mesmo já inativo).
    paciente('Comecou', 'inativo', [sessao(27), sessao(20)]),
    // Veio 2 vezes há 3 dias: cedo demais para chamar.
    paciente('Cedo', 'ativo', [sessao(10), sessao(3)]),
    // Inativo há 3 anos.
    paciente('Antigo', 'inativo', [sessao(1100)]),
    // 2 anos de terapia daqui a 2 dias.
    paciente('Veterana', 'ativo', [sessao(365 * 2 - 2), sessao(7), sessao(-7)]),
    paciente('Alta', 'alta', [sessao(20)]),
  ];

  it('faltou e não remarcou', () => {
    const r = publicoDe('faltou_sem_remarcar', lista, HOJE);
    expect(nomes(r)).toEqual(['Faltou']);
    expect(r[0]?.motivo).toMatch(/^faltou em \d\d\/\d\d/);
  });

  it('não voltou depois do início: 1 a 3 vindas, a última há mais de 10 dias; alta não entra', () => {
    const r = publicoDe('nao_voltou_inicio', lista, HOJE);
    expect(nomes(r)).toEqual(['Comecou']);
    expect(r[0]?.motivo).toBe('veio 2 vezes, a última há 20 dias');
  });

  it('inativos de 2 a 5 anos ficam numa campanha à parte', () => {
    expect(nomes(publicoDe('inativos_antigos', lista, HOJE))).toEqual(['Antigo']);
    expect(nomes(publicoDe('inativos', lista, HOJE))).not.toContain('Antigo');
  });

  it('perto do tempo médio em terapia de quem já saiu', () => {
    const comSaidas = [
      // Saíram depois de ~4 meses: o tempo médio é ~4 meses.
      paciente('Saiu1', 'inativo', semanal(200, 80)),
      paciente('Saiu2', 'inativo', semanal(220, 100)),
      // Há ~3,5 meses vindo toda semana: perto do tempo médio.
      paciente('Perto', 'ativo', semanal(105, 0)),
      // Começou há 1 mês: ainda longe.
      paciente('Longe', 'ativo', semanal(30, 0)),
    ];
    const r = publicoDe('tempo_medio', comSaidas, HOJE);
    expect(nomes(r)).toEqual(['Perto']);
    expect(r[0]?.motivo).toMatch(/meses em terapia; quem sai fica, em média, 3,9 meses/);
  });

  it('aniversário de terapia', () => {
    const r = publicoDe('aniversario_terapia', lista, HOJE);
    expect(nomes(r)).toEqual(['Veterana']);
    expect(r[0]?.motivo).toMatch(/^2 anos de terapia em /);
  });

  it('avisa quando outra campanha contatou há pouco', () => {
    const c = campanha('faltou_sem_remarcar');
    const l = listaDaCampanha(
      c,
      lista,
      {
        contatos: [{ paciente: 'Faltou', campanha: 'se_afastando', canal: 'email', em: HOJE }],
        naoContatar: {},
      },
      HOJE,
    );
    expect(l.contatar[0]?.motivo).toMatch(/contatado por outra campanha em/);
  });
});

describe('campanhas sugeridas no banco', () => {
  it('as novas sugeridas aparecem mesmo depois de editar; apagada não volta sozinha', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    salvarCampanha(b, { ...campanha('inativos'), texto: 'Meu texto' });
    // Uma lista gravada antes das campanhas novas: só com a editada.
    b.run("UPDATE configuracoes SET valor = ? WHERE chave = 'campanhas.lista'", [
      JSON.stringify([{ ...campanha('inativos'), texto: 'Meu texto' }]),
    ]);
    let todas = obterCampanhas(b).campanhas;
    expect(todas.map((c) => c.id)).toEqual(CAMPANHAS_PADRAO.map((c) => c.id));
    expect(todas.find((c) => c.id === 'inativos')?.texto).toBe('Meu texto');

    apagarCampanha(b, 'ferias');
    todas = obterCampanhas(b).campanhas;
    expect(todas.map((c) => c.id)).not.toContain('ferias');
    restaurarSugeridas(b);
    expect(obterCampanhas(b).campanhas.map((c) => c.id)).toContain('ferias');
  });
});

describe('e-mail pela conta', () => {
  it('monta a mensagem com acentos no assunto e no corpo', () => {
    const m = mensagemMime('ana@exemplo.com', 'Olá', 'Oi, Ana!\nAbraço');
    expect(m).toContain('To: ana@exemplo.com\r\n');
    expect(m).toContain(`Subject: =?UTF-8?B?${Buffer.from('Olá').toString('base64')}?=`);
    const corpo = m.split('\r\n\r\n')[1]?.replace(/\r\n/g, '') ?? '';
    expect(Buffer.from(corpo, 'base64').toString('utf8')).toBe('Oi, Ana!\r\nAbraço');
  });
});

describe('público escolhido pela psicóloga (30/10)', () => {
  const ids = (f: Partial<typeof FILTRO_VAZIO>) =>
    nomes(filtrarPublico({ ...FILTRO_VAZIO, ...f }, PACIENTES, HOJE));
  const extras = [
    ...PACIENTES,
    paciente(
      'Convenio',
      'ativo',
      [sessao(30, { presenca: 'falta' }), sessao(20, { presenca: 'falta' })],
      {
        tipo: 'convenio',
        convenio_id: 'c1',
        nascimento: '2000-01-15',
      },
    ),
  ];
  const de = (f: Partial<typeof FILTRO_VAZIO>) =>
    nomes(filtrarPublico({ ...FILTRO_VAZIO, ...f }, extras, HOJE));

  it('filtros se somam, em ordem alfabética, e alta nunca entra', () => {
    expect(ids({})).toEqual(['Afastada', 'Aniversario', 'Marcada', 'Solta']);
    expect(ids({ situacao: 'inativos' })).toEqual(['Antigo', 'Recente']);
    expect(ids({ situacao: 'todos' })).not.toContain('Alta');
    expect(ids({ semVirMin: 30, semVirMax: 60 })).toEqual(['Afastada', 'Marcada']);
    expect(ids({ semVirMin: 30, semMarcada: true })).toEqual(['Afastada']);
    expect(ids({ aniversarioDias: 7 })).toEqual(['Aniversario']);
    expect(ids({ sessoesMax: 2 })).toEqual(['Aniversario', 'Solta']);
    expect(de({ tipos: ['convenio'] })).toEqual(['Convenio']);
    expect(de({ tipos: ['particular'] })).not.toContain('Convenio');
    expect(de({ convenios: ['c1'] })).toEqual(['Convenio']);
    expect(de({ faltasMin: 2 })).toEqual(['Convenio']);
    expect(de({ idadeMin: 20, idadeMax: 30 })).toEqual(['Convenio']);
    const [conv] = filtrarPublico({ ...FILTRO_VAZIO, faltasMin: 2, idadeMin: 18 }, extras, HOJE);
    expect(conv?.motivo).toBe('nunca veio · 26 anos · 2 faltas em 90 dias');
  });

  it('escolhidos e tirados à mão', () => {
    expect(ids({ incluir: ['Recente'], excluir: ['Solta'] })).toEqual([
      'Afastada',
      'Aniversario',
      'Marcada',
      'Recente',
    ]);
    expect(ids({ soEscolhidos: true, incluir: ['Recente', 'Alta'] })).toEqual(['Recente']);
    const lista = listaDaCampanha(
      {
        ...campanha('ferias'),
        id: 'minha',
        publico: 'personalizado',
        filtro: { ...FILTRO_VAZIO, soEscolhidos: true, incluir: ['Solta'] },
      },
      PACIENTES,
      { contatos: [], naoContatar: {} },
      HOJE,
    );
    expect(lista.contatar.map((a) => a.id)).toEqual(['Solta']);
    expect(lista.contatar[0]?.motivo).toMatch(/^escolhido por você/);
  });

  it('guarda o público e confere os números', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    const base = {
      id: '',
      nome: 'Grupo',
      publico: 'personalizado' as const,
      assunto: '',
      texto: 'Oi',
    };
    const id = salvarCampanha(b, {
      ...base,
      filtro: { ...FILTRO_VAZIO, idadeMin: 18 },
      objetivo: 'reter',
    });
    expect(obterCampanhas(b).campanhas.find((c) => c.id === id)).toMatchObject({
      filtro: { idadeMin: 18 },
      objetivo: 'reter',
    });
    expect(() =>
      salvarCampanha(b, { ...base, filtro: { ...FILTRO_VAZIO, idadeMin: 40, idadeMax: 20 } }),
    ).toThrow(ErroValidacao);
    expect(() =>
      salvarCampanha(b, { ...base, filtro: { ...FILTRO_VAZIO, soEscolhidos: true } }),
    ).toThrow(ErroValidacao);
  });
});

describe('lembrete da sessão de amanhã (30/10)', () => {
  const lembrete = campanha('sessao_amanha');
  const marcada = (extra: Partial<SessaoResumo> = {}) => sessao(-1, { presenca: null, ...extra });
  const pacientes = [
    paciente('Ana', 'ativo', [sessao(6), marcada({ hora_inicio: '16:30:00' })]),
    paciente('Bia', 'ativo', [
      marcada({ hora_inicio: '09:00', online: true, link_reuniao: 'https://meet.google.com/abc' }),
    ]),
    paciente('Caio', 'ativo', [sessao(-2, { presenca: null })]),
    paciente('Duda', 'alta', [marcada()]),
    paciente('Eva', 'inativo', [marcada({ hora_inicio: '11:00' })]),
  ];

  it('só quem tem sessão amanhã, na ordem do horário; alta não entra', () => {
    const r = publicoDe('sessao_amanha', pacientes, HOJE);
    expect(r.map((a) => a.paciente.id)).toEqual(['Bia', 'Eva', 'Ana']);
    expect(r[0]?.motivo).toBe('sessão amanhã às 09:00 (online)');
    expect(r[2]?.sessao).toEqual({ data: '30/10', horario: '16:30', link: '' });
  });

  it('o texto leva dia, horário e o link só na sessão online', () => {
    const [bia, , ana] = listaDaCampanha(
      lembrete,
      pacientes,
      { contatos: [], naoContatar: {} },
      HOJE,
    ).contatar;
    const online = preencher(lembrete.texto, 'Bia Silva', 'Dra. Ana', bia?.sessao);
    expect(online).toContain('amanhã, 30/10, às 09:00.');
    expect(online).toContain('O link da chamada: https://meet.google.com/abc\nSe precisar');
    const presencial = preencher(lembrete.texto, 'Ana Silva', 'Dra. Ana', ana?.sessao);
    expect(presencial).toContain('às 16:30.\nSe precisar remarcar');
    expect(presencial).not.toContain('{link}');
  });

  it('avisado hoje sai da lista; amanhã volta se tiver outra sessão no dia seguinte', () => {
    const contatos = [
      { paciente: 'Ana', campanha: lembrete.id, canal: 'whatsapp' as const, em: HOJE },
    ];
    const hoje = listaDaCampanha(lembrete, pacientes, { contatos, naoContatar: {} }, HOJE);
    expect(hoje.contatados.map((a) => a.id)).toEqual(['Ana']);
    const ana = paciente('Ana', 'ativo', [
      sessao(-1, { presenca: null }),
      sessao(-2, { presenca: null }),
    ]);
    const amanha = listaDaCampanha(
      lembrete,
      [ana],
      { contatos, naoContatar: {} },
      somarDias(HOJE, 1),
    );
    expect(amanha.contatar.map((a) => a.id)).toEqual(['Ana']);
  });

  it('resultado: veio à sessão lembrada; o lembrete não conta como contato de outra campanha', () => {
    const contatos = [
      { paciente: 'Ana', campanha: lembrete.id, canal: 'email' as const, em: HOJE },
    ];
    const veio = [paciente('Ana', 'ativo', [sessao(-1, { presenca: 'presente' })])];
    const faltou = [paciente('Ana', 'ativo', [sessao(-1, { presenca: 'falta' })])];
    expect(resultado(lembrete.id, contatos, veio, 'sessao_amanha')).toEqual({
      contatados: 1,
      voltaram: 1,
    });
    expect(resultado(lembrete.id, contatos, faltou, 'sessao_amanha').voltaram).toBe(0);
    const outra = listaDaCampanha(
      campanha('boas_festas'),
      pacientes,
      { contatos, naoContatar: {}, campanhas: [...CAMPANHAS_PADRAO] },
      HOJE,
    );
    expect(outra.contatar.find((a) => a.id === 'Ana')?.motivo).toBe('ativo');
  });
});

describe('categorias das campanhas (31/10)', () => {
  it('começa nos objetivos, cria, move, recolhe e apaga', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    const inicio = obterCampanhas(b);
    expect(inicio.categorias).toEqual(CATEGORIAS_PADRAO);
    const grupos = agruparPorCategoria(inicio.campanhas, inicio.categorias);
    expect(grupos.map((g) => g.categoria.id)).toEqual(CATEGORIAS_PADRAO.map((c) => c.id));
    expect(grupos[0]?.campanhas.map((c) => c.id)).toEqual(['sessao_amanha']);

    const [festas] = salvarCategorias(b, [
      { id: '', nome: ' Datas festivas ' },
      ...inicio.categorias,
    ]);
    expect(festas?.nome).toBe('Datas festivas');
    const aniversario = inicio.campanhas.find((c) => c.publico === 'aniversariantes');
    if (!aniversario || !festas) throw new Error('sem campanha');
    salvarCampanha(b, { ...aniversario, categoria: festas.id });
    let estado = obterCampanhas(b);
    let g = agruparPorCategoria(estado.campanhas, estado.categorias);
    expect(g[0]?.categoria.nome).toBe('Datas festivas');
    expect(g[0]?.campanhas.map((c) => c.id)).toEqual([aniversario.id]);

    // Recolhida fica guardada.
    salvarCategorias(
      b,
      estado.categorias.map((c) => (c.id === festas.id ? { ...c, recolhida: true } : c)),
    );
    expect(obterCampanhas(b).categorias[0]).toMatchObject({ recolhida: true });

    // Apagar a categoria devolve a campanha à do objetivo; sem ela, "Sem categoria".
    salvarCategorias(
      b,
      CATEGORIAS_PADRAO.filter((c) => c.id !== 'relacionamento'),
    );
    estado = obterCampanhas(b);
    g = agruparPorCategoria(estado.campanhas, estado.categorias);
    const sem = g.find((x) => x.categoria.id === '');
    expect(sem?.categoria.nome).toBe('Sem categoria');
    expect(sem?.campanhas.map((c) => c.id)).toContain(aniversario.id);

    expect(() => salvarCategorias(b, [{ id: '', nome: '  ' }])).toThrow(ErroValidacao);
    expect(() =>
      salvarCategorias(b, [
        { id: '', nome: 'Grupo' },
        { id: '', nome: 'grupo' },
      ]),
    ).toThrow(ErroValidacao);
  });
});

describe('cobrança de um mês (detalhe do mês no Financeiro, 02/11)', () => {
  const s = (data: string, extra: Partial<SessaoResumo> = {}): SessaoResumo => ({
    id: `c${n++}`,
    data,
    hora_inicio: '10:00',
    presenca: 'presente',
    paga: false,
    valor_centavos: 20000,
    ...extra,
  });
  const lista = [
    paciente('Deve', 'ativo', [s('2026-09-03'), s('2026-09-10'), s('2026-10-01')]),
    paciente('Pagou', 'ativo', [s('2026-09-03', { paga: true })]),
    paciente('Justificou', 'inativo', [s('2026-09-17', { presenca: 'falta_justificada' })]),
    paciente('Faltou', 'inativo', [s('2026-09-24', { presenca: 'falta', valor_centavos: 15000 })]),
    paciente('Alta', 'alta', [s('2026-09-05')]),
    paciente('Outubro', 'ativo', [s('2026-10-02')]),
  ];

  it('devedoresDoMes: só as sessões a receber do mês, do maior valor para o menor', () => {
    const d = devedoresDoMes(lista, '2026-09');
    expect(d.map((x) => [x.paciente.id, x.sessoes.length, x.centavos])).toEqual([
      ['Deve', 2, 40000],
      ['Alta', 1, 20000],
      ['Faltou', 1, 15000],
    ]);
  });

  it('a campanha do mês alcança ativos e inativos que devem, nunca a alta', () => {
    const c = campanhaDeCobranca('2026-09');
    expect(c.nome).toBe('Cobrança de setembro de 2026');
    expect(alertaEtico(`${c.assunto} ${c.texto}`)).toBeNull();
    const r = filtrarPublico(c.filtro ?? FILTRO_VAZIO, lista, HOJE);
    expect(r.map((x) => x.paciente.id)).toEqual(['Deve', 'Faltou']);
    expect(r[0]?.motivo).toContain('deve R$ 400,00 de setembro de 2026');
  });

  it('grava a campanha com o mês e recusa um mês inválido', () => {
    const b = abrirBancoNode();
    aplicarMigracoes(b);
    const id = salvarCampanha(b, campanhaDeCobranca('2026-09'));
    const gravada = obterCampanhas(b).campanhas.find((x) => x.id === id);
    expect(gravada?.filtro?.devendoMes).toBe('2026-09');
    const ruim = campanhaDeCobranca('2026-09');
    expect(() =>
      salvarCampanha(b, { ...ruim, filtro: { ...FILTRO_VAZIO, devendoMes: '2026-13' } }),
    ).toThrow(ErroValidacao);
  });
});

describe('assunto do e-mail da campanha', () => {
  it('troca {nome}, {profissional} e as variáveis de sessão como no texto', () => {
    expect(assuntoPreenchido('Feliz aniversário, {nome}!', 'Ana Souza', 'Joana')).toBe(
      'Feliz aniversário, Ana!',
    );
    expect(
      assuntoPreenchido('{nome}, sua sessão: {data}', 'Ana Souza', 'Joana', {
        data: 'terça, 12/11',
        horario: '14:00',
        link: '',
      }),
    ).toBe('Ana, sua sessão: terça, 12/11');
  });
});
