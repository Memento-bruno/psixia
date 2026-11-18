// Banco de EXEMPLO da versão antiga (1.x): um consultório inventado de 100 pacientes, no formato exato do
// minhaclinica.db (datas DD/MM/AAAA, horas "14h", alguns valores em texto "150,00", máscara vazia
// "() -"), para importar no Psixia ou abrir no app antigo.
//
// Do banco real vieram só PROPORÇÕES (quantos têm e-mail, quantas sessões por paciente, quantos
// têm anamnese, quanto cada campo costuma ser preenchido). Nenhum nome, texto, número ou valor
// real: nomes de listas comuns, e-mails em example.com (domínio reservado, não entrega), celulares
// com DDD que não existe no Brasil (20, 23, 25…), CPFs gerados com dígito válido e textos clínicos
// genéricos escritos aqui. Os 100 foram conferidos contra os pacientes do banco real: nenhum igual.
//
// Determinístico: a mesma `semente` e o mesmo `hoje` dão sempre o mesmo banco. As sessões terminam
// em `hoje`, para o exemplo parecer um consultório em andamento em qualquer dia.
import type { BancoLegado, Linha } from './esquema';

export * from './esquema';

export interface OpcoesExemplo {
  /** AAAA-MM-DD: a última data possível de sessão. */
  hoje: string;
  pacientes?: number;
  semente?: number;
  /** Consultório "cheio" e com quase 2 anos de história (a demonstração: 20 pacientes que mostram todos os gráficos). */
  demonstracao?: boolean;
}

const FEMININOS = [
  'Ana',
  'Beatriz',
  'Camila',
  'Débora',
  'Eduarda',
  'Fernanda',
  'Gabriela',
  'Heloísa',
  'Isadora',
  'Júlia',
  'Karina',
  'Letícia',
  'Manuela',
  'Natália',
  'Olívia',
  'Patrícia',
  'Raquel',
  'Sabrina',
  'Tainá',
  'Valéria',
  'Yasmin',
  'Aline',
  'Bianca',
  'Clara',
  'Daniela',
  'Elaine',
  'Flávia',
  'Giovana',
  'Helena',
  'Ingrid',
  'Jéssica',
  'Lorena',
  'Marina',
  'Nicole',
  'Priscila',
  'Rebeca',
  'Sílvia',
  'Tatiane',
  'Vitória',
  'Luana',
];
const MASCULINOS = [
  'André',
  'Bernardo',
  'Caio',
  'Davi',
  'Enzo',
  'Fábio',
  'Guilherme',
  'Heitor',
  'Ícaro',
  'Joaquim',
  'Kauã',
  'Leonardo',
  'Mateus',
  'Nicolas',
  'Otávio',
  'Paulo',
  'Renan',
  'Samuel',
  'Tiago',
  'Vítor',
  'Wagner',
  'Alexandre',
  'Breno',
  'César',
  'Diogo',
  'Emanuel',
  'Felipe',
  'Gustavo',
  'Hugo',
  'Igor',
];
const SOBRENOMES = [
  'Albuquerque',
  'Andrade',
  'Araújo',
  'Azevedo',
  'Batista',
  'Brandão',
  'Campos',
  'Cardoso',
  'Castro',
  'Correia',
  'Cunha',
  'Dias',
  'Farias',
  'Fonseca',
  'Freitas',
  'Guimarães',
  'Lacerda',
  'Leal',
  'Lopes',
  'Macedo',
  'Magalhães',
  'Medeiros',
  'Monteiro',
  'Moraes',
  'Moura',
  'Nascimento',
  'Neves',
  'Pacheco',
  'Peixoto',
  'Pinto',
  'Prado',
  'Rezende',
  'Rocha',
  'Sales',
  'Siqueira',
  'Tavares',
  'Toledo',
  'Valente',
  'Vasconcelos',
  'Viana',
];
const PROFISSOES = [
  'Professora',
  'Engenheiro',
  'Estudante',
  'Enfermeira',
  'Advogada',
  'Analista de sistemas',
  'Administrador',
  'Designer',
  'Vendedor',
  'Contadora',
  'Arquiteta',
  'Fisioterapeuta',
  'Bancário',
  'Jornalista',
  'Servidora pública',
  'Autônomo',
  'Farmacêutica',
  'Motorista',
  'Nutricionista',
  'Empresário',
];
const FORMACOES = [
  'Administração',
  'Direito',
  'Pedagogia',
  'Engenharia Civil',
  'Enfermagem',
  'Ciência da Computação',
  'Letras',
  'Contabilidade',
  'Arquitetura',
  'Comunicação Social',
  'Nutrição',
  'Fisioterapia',
];
const CIDADES = [
  'Belo Horizonte',
  'São Paulo',
  'Rio de Janeiro',
  'Curitiba',
  'Salvador',
  'Recife',
  'Fortaleza',
  'Porto Alegre',
  'Goiânia',
  'Brasília',
  'Juiz de Fora',
  'Uberlândia',
  'Campinas',
  'Vitória',
];
// DDDs que NÃO existem no Brasil: nenhum celular do exemplo pode ser de uma pessoa de verdade (o
// link do WhatsApp não chega a ninguém).
const DDDS_INEXISTENTES = [20, 23, 25, 26, 29, 36, 39, 40, 50, 56, 57, 58, 59, 60];

// Frequência de cada valor no banco real (só a proporção, nunca o conteúdo).
const ESCOLARIDADE: [string, number][] = [
  ['Superior', 50],
  ['Médio', 36],
  ['Fundamental', 8],
  ['Pós-graduação', 4],
  ['Mestrado', 2],
  ['Doutorado', 1],
];

const TEMAS = [
  'ansiedade',
  'sobrecarga no trabalho',
  'dificuldade para dormir',
  'conflitos no relacionamento',
  'autoestima',
  'relação com a família',
  'luto',
  'estresse',
  'mudança de cidade',
  'separação',
  'escolha de carreira',
  'crises de pânico',
  'maternidade',
  'sentimento de culpa',
  'medo de errar',
  'irritabilidade',
  'tristeza persistente',
  'procrastinação',
  'insegurança social',
  'perfeccionismo',
];

const OBJETIVOS = [
  'Acolher a demanda trazida e retomar os combinados da última sessão sobre {t}.',
  'Explorar os pensamentos automáticos ligados a {t} e o impacto deles na semana.',
  'Trabalhar estratégias de regulação emocional diante de {t}.',
  'Investigar a história de {t} e os momentos em que o tema se intensifica.',
  'Retomar o registro de situações da semana e discutir {t}.',
  'Fortalecer recursos pessoais e rede de apoio para lidar com {t}.',
  'Revisar o plano terapêutico e os avanços percebidos em relação a {t}.',
  'Psicoeducação sobre {t} e combinados de pequenas tarefas para a semana.',
];

const FRASES_EVOLUCAO = [
  'Paciente chegou pontualmente e relatou uma semana mais agitada que a anterior.',
  'Trouxe como tema principal {t}, descrevendo situações recentes em que se sentiu sem saída.',
  'Relata que conseguiu aplicar parte do que foi combinado, embora com dificuldade nos dias de maior cobrança.',
  'Ao falar sobre {t}, apresentou choro contido e pediu um tempo para organizar as ideias.',
  'Foi possível identificar um padrão de antecipação de cenários negativos, que foi nomeado em conjunto.',
  'Trabalhamos a diferença entre fatos e interpretações a partir de um exemplo trazido na sessão.',
  'Percebe melhora na qualidade do sono quando mantém a rotina combinada.',
  'Relata conflito com pessoa próxima e reconhece dificuldade em expressar o que sente no momento.',
  'Mostrou-se mais reflexivo(a) ao final da sessão, trazendo lembranças da infância relacionadas ao tema.',
  'Foi retomada a importância de pausas ao longo do dia e de atividades prazerosas.',
  'Combinamos registrar, durante a semana, as situações que disparam {t} e a intensidade de 0 a 10.',
  'Apresentou bom vínculo terapêutico e engajamento nas propostas.',
  'Questiona se está progredindo; foram retomados os objetivos iniciais e os ganhos já observados.',
  'Relata cansaço e falta de tempo para si, o que reforça a sobrecarga percebida.',
  'Discutimos formas de pedir ajuda e de dividir responsabilidades em casa e no trabalho.',
  'Trouxe um sonho que associou a {t}; exploramos os sentimentos presentes nele.',
  'Nota-se discurso mais organizado e menor autocrítica em comparação às primeiras sessões.',
  'Sessão focada em validar emoções e reduzir a culpa associada ao descanso.',
  'Refere episódio de ansiedade intensa durante a semana, com melhora após técnica de respiração.',
  'Percebe-se resistência em abordar o assunto; respeitado o ritmo e deixada a porta aberta para a próxima sessão.',
  'Encerramos com a síntese do que foi conversado e os combinados para a semana.',
  'Relata que voltou a praticar atividade física, com efeito positivo no humor.',
  'Fala sobre expectativas da família e o peso que sente em corresponder a elas.',
  'Identificou sozinho(a) um pensamento distorcido e conseguiu reformulá-lo, o que foi reforçado.',
];

const OBSERVACOES = [
  'Remarcou o horário da próxima semana a pedido do paciente.',
  'Pediu declaração de comparecimento para o trabalho.',
  'Sessão online por viagem.',
  'Chegou com 15 minutos de atraso.',
  'Pagamento combinado por transferência.',
];

const ANAMNESE: Record<string, { taxa: number; frases: string[] }> = {
  plano_terapia: {
    taxa: 0.44,
    frases: [
      'Abordagem cognitivo-comportamental com sessões semanais.',
      'Foco inicial no manejo de {t}, seguido de trabalho sobre autoestima e relações.',
      'Psicoeducação, registro de pensamentos e treino de habilidades de enfrentamento.',
      'Reavaliar o plano a cada três meses junto com o paciente.',
    ],
  },
  mora_com_quem: {
    taxa: 0.5,
    frases: [
      'Mora sozinho(a).',
      'Mora com o cônjuge e dois filhos.',
      'Mora com os pais.',
      'Mora com a companheira.',
      'Divide apartamento com amigos.',
    ],
  },
  contexto_e_relacoes_familiares_origem: {
    taxa: 0.77,
    frases: [
      'Filho(a) do meio de três irmãos; descreve a mãe como presente e o pai como mais distante.',
      'Pais separados desde a infância; manteve mais contato com a mãe.',
      'Família numerosa, com muitas cobranças em relação a desempenho escolar.',
      'Relação próxima com os avós, que ajudaram na criação.',
      'Refere ambiente familiar com pouco diálogo sobre emoções.',
    ],
  },
  infancia_e_adolescencia: {
    taxa: 0.28,
    frases: [
      'Infância tranquila, com poucas lembranças marcantes.',
      'Adolescência marcada por timidez e poucos amigos.',
      'Mudou de escola várias vezes por causa do trabalho dos pais.',
    ],
  },
  trajetoria_academica: {
    taxa: 0.26,
    frases: [
      'Bom desempenho escolar; concluiu a graduação no tempo previsto.',
      'Interrompeu o curso superior e pensa em retomar.',
      'Fez pós-graduação enquanto trabalhava.',
    ],
  },
  trajetoria_profissional: {
    taxa: 0.45,
    frases: [
      'Trabalha na mesma empresa há seis anos, com promoção recente.',
      'Mudou de área no último ano e ainda se adapta.',
      'Trabalha por conta própria, com renda variável.',
      'Está em busca de recolocação.',
    ],
  },
  contexto_e_relacoes_familiares_constituida: {
    taxa: 0.5,
    frases: [
      'Casado(a) há dez anos, dois filhos pequenos.',
      'Em relacionamento há três anos, sem filhos.',
      'Divorciado(a), guarda compartilhada de um filho.',
      'Solteiro(a), sem filhos.',
    ],
  },
  eventos_marcantes: {
    taxa: 0.36,
    frases: [
      'Perda de um familiar próximo há dois anos.',
      'Mudança de cidade por trabalho.',
      'Nascimento do primeiro filho.',
      'Término de relacionamento longo.',
    ],
  },
  relacoes_interpessoais: {
    taxa: 0.41,
    frases: [
      'Tem poucos amigos próximos, mas relações estáveis.',
      'Relata facilidade em fazer amizades, mas dificuldade em mantê-las.',
      'Evita conflitos e tem dificuldade em dizer não.',
    ],
  },
  animais_estimacao: { taxa: 0.11, frases: ['Um cachorro.', 'Dois gatos.', 'Não tem.'] },
  estilo_vida: {
    taxa: 0.32,
    frases: [
      'Pratica caminhada duas vezes por semana.',
      'Rotina sedentária, dorme pouco durante a semana.',
      'Gosta de ler e cozinhar nos fins de semana.',
    ],
  },
  anotacoes_extras: {
    taxa: 0.25,
    frases: [
      'Chegou por indicação de um amigo.',
      'Prefere atendimento à noite.',
      'Já fez terapia por um ano, há cinco anos.',
    ],
  },
  avaliacao_queixas: {
    taxa: 0.76,
    frases: [
      'Queixa principal: {t}, com piora nos últimos meses.',
      'Refere {t} e impacto no rendimento no trabalho e nas relações.',
      'Procura a terapia por {t}, que associa a uma fase de muitas mudanças.',
      'Relata cansaço constante, irritabilidade e dificuldade de concentração.',
    ],
  },
  avaliacao_desenvolvimento: {
    taxa: 0.46,
    frases: [
      'Sem intercorrências relevantes no desenvolvimento relatadas.',
      'Refere marcos do desenvolvimento dentro do esperado.',
      'Histórico de dificuldade de adaptação escolar na infância.',
    ],
  },
  avaliacao_funcionamento_atual: {
    taxa: 0.56,
    frases: [
      'Mantém trabalho e rotina, com sofrimento significativo.',
      'Funcionamento preservado, com prejuízo no sono.',
      'Isolamento social nas últimas semanas.',
    ],
  },
  avaliacao_recursos: {
    taxa: 0.56,
    frases: [
      'Boa capacidade de reflexão e motivação para a terapia.',
      'Conta com apoio do cônjuge e de amigos.',
      'Bom senso de humor e criatividade.',
    ],
  },
  avaliacao_condicoes: {
    taxa: 0.54,
    frases: [
      'Sem condições clínicas relevantes informadas.',
      'Em acompanhamento médico para pressão alta.',
      'Faz uso de medicação prescrita por psiquiatra.',
    ],
  },
  avaliacao_experiencias: {
    taxa: 0.53,
    frases: [
      'Experiências de rejeição na adolescência.',
      'Situações de cobrança excessiva na família de origem.',
      'Experiência positiva em terapia anterior.',
    ],
  },
  avaliacao_dinamicas: {
    taxa: 0.53,
    frases: [
      'Tendência a assumir responsabilidades dos outros.',
      'Padrão de evitação diante de conflitos.',
      'Busca constante de aprovação.',
    ],
  },
  avaliacao_dimensoes: {
    taxa: 0.43,
    frases: [
      'Afeto ansioso, pensamento organizado, sem alterações de percepção.',
      'Humor rebaixado, discurso coerente.',
    ],
  },
  avaliacao_alianca: {
    taxa: 0.3,
    frases: [
      'Boa aliança terapêutica desde o início.',
      'Vínculo em construção, com alguma desconfiança inicial.',
    ],
  },
  avaliacao_diagnostico: {
    taxa: 0.39,
    frases: [
      'Hipótese: quadro ansioso, a investigar.',
      'Sintomas compatíveis com estresse ocupacional.',
      'Sem hipótese diagnóstica fechada no momento.',
    ],
  },
  avaliacao_objetivos: {
    taxa: 0.44,
    frases: [
      'Reduzir a ansiedade e melhorar o sono.',
      'Fortalecer a autoestima e a assertividade.',
      'Elaborar o luto e retomar a rotina.',
      'Melhorar a comunicação no relacionamento.',
    ],
  },
};

const MEDICAMENTOS = [
  'Sertralina 50 mg pela manhã.',
  'Escitalopram 10 mg.',
  'Fluoxetina 20 mg.',
  'Clonazepam 0,5 mg quando necessário.',
  'Bupropiona 150 mg.',
  'Losartana 50 mg (pressão).',
  'Levotiroxina 75 mcg.',
  'Melatonina à noite.',
];

const diaIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const msDe = (iso: string) => Date.parse(`${iso}T12:00:00Z`);
const DIA = 86_400_000;

/** Sorteios repetíveis (xorshift32: igual em qualquer motor JavaScript). */
function gerador(semente: number) {
  let s = semente >>> 0 || 1;
  const sorte = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 2 ** 32;
  };
  const um = <T>(xs: readonly T[]): T => xs[Math.floor(sorte() * xs.length)] as T;
  const entre = (a: number, b: number) => a + Math.floor(sorte() * (b - a + 1));
  return { sorte, um, entre };
}

/** Escolhida para que nenhum dos 100 coincida com paciente do banco real (conferido fora do repositório). */
export const SEMENTE_IDENTIDADES = 145;

export type Identidade = {
  nome: string;
  sexo: string | null;
  nascIso: string;
  cpf: string;
  email: string | null;
  celular: string;
};

const semAcento = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/**
 * Quem são os pacientes do exemplo: nome, nascimento, CPF, e-mail e celular. Saem de um sorteio
 * próprio, que não depende da data de hoje, para serem sempre os mesmos 100 (e assim puderam ser
 * conferidos um a um contra os pacientes do banco real, sem nenhum igual). Celular com DDD que não
 * existe no Brasil e número único (90000-0001, 90000-0002…); e-mail no domínio example.com.
 */
export function identidadesDoExemplo(total = 100, semente = SEMENTE_IDENTIDADES): Identidade[] {
  const { sorte, um, entre } = gerador(semente);
  const usados = new Set<string>();
  const lista: Identidade[] = [];
  for (let i = 0; i < total; i++) {
    const r = sorte();
    const sexo = r < 0.59 ? 'Feminino' : r < 0.95 ? 'Masculino' : null;
    let nome = '';
    do {
      const primeiro =
        sexo === 'Masculino'
          ? um(MASCULINOS)
          : sexo === 'Feminino'
            ? um(FEMININOS)
            : um([...FEMININOS, ...MASCULINOS]);
      nome = `${primeiro} ${um(SOBRENOMES)} ${um(SOBRENOMES)}`;
    } while (usados.has(nome));
    usados.add(nome);
    const nascIso = `${entre(1960, 2008)}-${String(entre(1, 12)).padStart(2, '0')}-${String(entre(1, 28)).padStart(2, '0')}`;
    const d = Array.from({ length: 9 }, () => entre(0, 9));
    for (const n of [9, 10]) {
      let soma = 0;
      for (let k = 0; k < n; k++) soma += (d[k] ?? 0) * (n + 1 - k);
      const resto = (soma * 10) % 11;
      d.push(resto === 10 ? 0 : resto);
    }
    const x = d.join('');
    const [primeiroNome = '', , ultimoNome = ''] = nome.split(' ');
    const ddd = um(DDDS_INEXISTENTES);
    const numero = String(i + 1).padStart(4, '0');
    lista.push({
      nome,
      sexo,
      nascIso,
      cpf: `${x.slice(0, 3)}.${x.slice(3, 6)}.${x.slice(6, 9)}-${x.slice(9)}`,
      email:
        sorte() < 0.49
          ? `${semAcento(primeiroNome)}.${semAcento(ultimoNome)}.exemplo${i + 1}@example.com`
          : null,
      celular: sorte() < 0.8 ? `(${ddd}) 90000-${numero}` : `${ddd}90000${numero}`,
    });
  }
  return lista;
}

/** O banco de exemplo inteiro (100 pacientes por padrão). */
export function bancoDeExemplo({
  hoje,
  pacientes: total = 100,
  semente = 31102026,
  demonstracao = false,
}: OpcoesExemplo): BancoLegado {
  const { sorte, um, entre } = gerador(semente);
  const pesado = (xs: readonly [string, number][]) => {
    let r = sorte() * xs.reduce((t, [, p]) => t + p, 0);
    for (const [v, p] of xs) {
      r -= p;
      if (r < 0) return v;
    }
    return xs[0]?.[0] ?? '';
  };
  const tema = () => um(TEMAS);
  const comTema = (f: string, t: string) => f.replaceAll('{t}', t);
  const uuid = () => {
    const h = Array.from({ length: 32 }, () => Math.floor(sorte() * 16).toString(16));
    h[12] = '4';
    h[16] = ((Number.parseInt(h[16] ?? '0', 16) & 3) | 8).toString(16);
    const j = h.join('');
    return `${j.slice(0, 8)}-${j.slice(8, 12)}-${j.slice(12, 16)}-${j.slice(16, 20)}-${j.slice(20)}`;
  };
  // Sessões por paciente, na forma do banco real: muitos vêm poucas vezes, alguns ficam meses.
  const quantasSessoes = () => {
    const r = sorte();
    if (demonstracao) return r < 0.1 ? entre(2, 6) : r < 0.55 ? entre(25, 60) : entre(60, 110);
    if (r < 0.22) return 0;
    if (r < 0.5) return entre(1, 3);
    if (r < 0.72) return entre(4, 9);
    if (r < 0.86) return entre(10, 20);
    if (r < 0.99) return entre(21, 40);
    return entre(60, 80);
  };

  const hojeMs = msDe(hoje);
  const pacientes: Linha[] = [];
  const sessoes: Linha[] = [];
  const anamnese: Linha[] = [];
  const historico: Linha[] = [];
  const identidades = identidadesDoExemplo(total);
  let idSessao = 1;
  let altas = 0;

  for (let i = 0; i < total; i++) {
    const codigo = `P${String(i + 1).padStart(6, '0')}`;
    const { nome, sexo, nascIso, cpf, email, celular } = identidades[i] as Identidade;

    const n = quantasSessoes();
    const ritmo = sorte() < 0.7 ? 7 : 14;
    // Cadastro nos últimos 14 meses; quem tem muitas sessões começou mais cedo.
    // Um terço está em terapia agora: as sessões terminam perto de hoje.
    const emCurso = n > 0 && sorte() < (demonstracao ? 0.75 : 0.4);
    const diasAtras = emCurso
      ? Math.min(demonstracao ? 650 : 420, Math.round(n * ritmo * 1.1) + entre(0, 6))
      : Math.min(demonstracao ? 650 : 420, Math.max(n * ritmo + entre(0, 60), entre(5, 420)));
    let inicioMs = hojeMs - diasAtras * DIA;
    while ([0, 6].includes(new Date(inicioMs).getUTCDay())) inicioMs += DIA;
    const cadastro = diaIso(inicioMs);
    const valorPac = um([120, 130, 150, 150, 150, 160, 180, 200, 220, 250]);
    const hora = `${String(um([8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20])).padStart(2, '0')}h`;

    let d = inicioMs + entre(0, 7) * DIA;
    while ([0, 6].includes(new Date(d).getUTCDay())) d += DIA;
    // Demonstração: cada paciente tem o seu dia da semana (sem isso, quase todos caem na segunda).
    if (demonstracao) {
      const dia = um([1, 2, 3, 4, 5]);
      while (new Date(d).getUTCDay() !== dia) d += DIA;
    }
    let ultima: number | null = null;
    const datas: string[] = [];
    for (let k = 0; k < n && d <= hojeMs; k++) {
      const iso = diaIso(d);
      const recente = hojeMs - d < 35 * DIA;
      const faltou = sorte() < 0.08;
      const t = tema();
      const frases = [
        ...new Set(Array.from({ length: entre(6, 14) }, () => comTema(um(FRASES_EVOLUCAO), t))),
      ];
      const meio = Math.ceil(frases.length / 2);
      const valorTexto = sorte() < 0.02;
      sessoes.push({
        id: idSessao++,
        paciente_id: codigo,
        data: br(iso),
        hora,
        objetivo: sorte() < 0.996 ? comTema(um(OBJETIVOS), t) : '',
        descricao: faltou
          ? 'Paciente não compareceu e não avisou.'
          : `${frases.slice(0, meio).join(' ')}\n\n${frases.slice(meio).join(' ')}`,
        observacoes: sorte() < 0.05 ? um(OBSERVACOES) : null,
        // Faltas são cobradas (como no banco real); as recentes podem estar em aberto.
        paga: recente ? (sorte() < 0.35 ? 0 : 1) : sorte() < 0.02 ? 0 : 1,
        valor: valorTexto ? `${valorPac},00` : valorPac,
        presenca: faltou ? 0 : 1,
      });
      datas.push(iso);
      ultima = d;
      d += (ritmo + (sorte() < 0.12 ? 7 : 0)) * DIA;
    }

    const parou = ultima === null ? hojeMs - inicioMs > 60 * DIA : hojeMs - ultima > 45 * DIA;
    const alta = parou && n >= 15 && altas < 3;
    if (alta) altas++;
    const status = !parou ? 'Ativo' : alta ? 'Recebeu Alta' : 'Inativo';
    const idadeAnos = Math.floor((inicioMs - msDe(nascIso)) / (365.25 * DIA));
    const ce = sorte();
    pacientes.push({
      id: codigo,
      nome,
      data_nascimento: br(nascIso),
      idade: sorte() < 0.25 ? idadeAnos : null,
      sexo,
      escolaridade: pesado(ESCOLARIDADE),
      profissao: sorte() < 0.38 ? um(PROFISSOES) : null,
      nacionalidade: sorte() < 0.97 ? 'Brasil' : um(['Portugal', 'Argentina', 'Venezuela']),
      naturalidade: sorte() < 0.3 ? um(CIDADES) : null,
      cpf,
      email,
      celular,
      contato_emergencia: ce < 0.17 ? '() -' : ce < 0.25 ? '' : null,
      valor: valorPac,
      data_cadastro: br(cadastro),
      data_primeira_sessao: null,
      data_ultima_sessao: null,
      formacao: sorte() < 0.35 ? um(FORMACOES) : null,
      nome_contato_emergencia: null,
      status,
    });

    // No banco real, mais da metade de quem faz sessões tem anamnese, e metade destes, histórico.
    const primeira = datas[0];
    if (primeira && n >= 2 && (demonstracao || sorte() < 0.6)) {
      const t = tema();
      const linha: Linha = { id: uuid(), paciente_id: codigo };
      for (const [campo, { taxa, frases }] of Object.entries(ANAMNESE)) {
        if (sorte() >= taxa) {
          linha[campo] = sorte() < 0.5 ? '' : null;
          continue;
        }
        const qtd =
          campo.startsWith('avaliacao_') || campo.includes('familiares') ? entre(1, 3) : 1;
        linha[campo] = [...new Set(Array.from({ length: qtd }, () => comTema(um(frases), t)))].join(
          ' ',
        );
      }
      linha.data_criacao = br(primeira);
      anamnese.push(linha);

      if (demonstracao || sorte() < 0.5) {
        const medica = sorte() < 0.6;
        const substancias = sorte() < 0.06;
        const psico = sorte() < 0.2;
        const rede = sorte() < 0.1;
        historico.push({
          id: historico.length + 1,
          id_paciente: codigo,
          toma_medicacao: medica ? 1 : 0,
          deficiente: 0,
          doencas_cronicas: sorte() < 0.05 ? 1 : 0,
          acompanhamento_medico:
            sorte() < 0.28
              ? um([
                  'Psiquiatra a cada dois meses.',
                  'Clínico geral, exames de rotina.',
                  'Endocrinologista.',
                ])
              : '',
          medicamentos: medica
            ? [...new Set([um(MEDICAMENTOS), ...(sorte() < 0.3 ? [um(MEDICAMENTOS)] : [])])].join(
                ' ',
              )
            : '',
          uso_substancias: substancias
            ? um(['Álcool nos fins de semana.', 'Tabagismo, cerca de 10 cigarros por dia.'])
            : '',
          uso_substancias_bool: substancias ? 1 : 0,
          condicoes_clinicas:
            sorte() < 0.39
              ? um([
                  'Hipotireoidismo controlado.',
                  'Enxaqueca frequente.',
                  'Gastrite.',
                  'Sem condições clínicas relevantes.',
                ])
              : '',
          sintomas:
            sorte() < 0.16
              ? um([
                  'Insônia inicial e taquicardia em situações de estresse.',
                  'Cansaço e dores de cabeça.',
                ])
              : '',
          consultou_psicologo: psico ? 1 : 0,
          possui_rede_apoio: rede ? 1 : 0,
          acompanhamento_psicologico: psico
            ? um([
                'Fez terapia por um ano na adolescência.',
                'Terapia anterior interrompida por mudança de cidade.',
              ])
            : '',
          rede_apoio_descricao: rede ? um(['Mãe e irmã.', 'Cônjuge e amigos do trabalho.']) : '',
          comportamentos_risco: '',
        });
      }
    }
  }

  return {
    pacientes,
    sessoes,
    historico_medico: historico,
    anamnese,
    eventos: [],
    recibos: [],
    profissional_cadastrado: [],
  };
}
