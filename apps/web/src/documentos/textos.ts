// Texto do recibo e da declaração. Corrige o que o app antigo fazia (mapa do legado §7.3):
// - nada de "inscrito" no masculino fixo: a frase não depende do gênero de ninguém;
// - a duração é a da sessão, não 50 minutos fixos;
// - o recibo traz o valor por extenso e pode juntar várias sessões;
// - sem CPF cadastrado, a frase não fica com um buraco.
import { dataBr, formatarCpf, formatarReais, reaisPorExtenso } from '@psieasy/core';

export type Profissional = {
  nome: string;
  crp: string;
  cpf: string | null;
  cidade: string | null;
  uf: string | null;
  cnpj?: string | null;
  telefone?: string | null;
  email?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  cep?: string | null;
};

export type SessaoDocumento = {
  data: string;
  hora_inicio: string | null;
  duracao_min: number | null;
  valor_centavos: number | null;
};

export type PacienteDocumento = { nome: string; cpf: string | null };

export type TipoDocumento = 'recibo' | 'declaracao';

/** Tudo que o molde do PDF precisa, já pronto. Também é a "foto" guardada em documentos_emitidos. */
export type DadosDocumento = {
  tipo: TipoDocumento;
  titulo: string;
  texto: string;
  profissional: {
    nome: string;
    crp: string;
    cpf: string | null;
    cnpj?: string | null;
    /** Endereço, telefone e e-mail numa linha, no pé da folha. */
    contato?: string | null;
  };
  /** "São Paulo, 21 de outubro de 2026". */
  localData: string;
  /** Cor da clínica no papel (borda e título). Sem ela (documentos antigos), a do Psixia. */
  cor?: string;
};

const MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** `2026-10-21` → `21 de outubro de 2026`. */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number);
  if (!a || !m || !d || !MESES[m - 1]) return iso;
  return `${d === 1 ? '1º' : d} de ${MESES[m - 1]} de ${a}`;
}

/** `["01/10", "08/10", "15/10"]` → `01/10, 08/10 e 15/10`. */
function lista(itens: string[]): string {
  if (itens.length <= 1) return itens.join('');
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

const quem = (p: PacienteDocumento) =>
  p.cpf ? `${p.nome}, CPF nº ${formatarCpf(p.cpf)},` : `${p.nome}`;

const eu = (p: Profissional) => `Eu, ${p.nome}, psicólogo(a), CRP ${p.crp},`;

function localData(p: Profissional, emissao: string): string {
  const lugar = p.cidade ? `${p.cidade}${p.uf ? `/${p.uf}` : ''}, ` : '';
  return `${lugar}${dataPorExtenso(emissao)}`;
}

const formatarCnpj = (c: string) =>
  c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const formatarCep = (c: string) => c.replace(/^(\d{5})(\d{3})$/, '$1-$2');

function base(p: Profissional) {
  const endereco = [
    [p.logradouro, p.numero].filter(Boolean).join(', '),
    [p.cidade, p.uf].filter(Boolean).join('/'),
    p.cep ? `CEP ${formatarCep(p.cep)}` : null,
  ].filter(Boolean);
  const contato = [endereco.join(' · '), p.telefone, p.email].filter(Boolean).join(' · ');
  return {
    nome: p.nome,
    crp: p.crp,
    cpf: p.cpf ? formatarCpf(p.cpf) : null,
    cnpj: p.cnpj ? formatarCnpj(p.cnpj) : null,
    contato: contato || null,
  };
}

export function recibo(
  profissional: Profissional,
  paciente: PacienteDocumento,
  sessoes: readonly SessaoDocumento[],
  emissao: string,
): DadosDocumento {
  if (sessoes.length === 0) throw new Error('Escolha ao menos uma sessão.');
  const total = sessoes.reduce((t, s) => t + (s.valor_centavos ?? 0), 0);
  const datas = lista(
    [...sessoes].sort((a, b) => a.data.localeCompare(b.data)).map((s) => dataBr(s.data)),
  );
  const referente =
    sessoes.length === 1
      ? `referente à sessão de psicoterapia realizada em ${datas}`
      : `referente às ${sessoes.length} sessões de psicoterapia realizadas em ${datas}`;
  return {
    tipo: 'recibo',
    titulo: 'Recibo',
    texto: `${eu(profissional)} declaro que recebi de ${quem(paciente)} a quantia de ${formatarReais(total)} (${reaisPorExtenso(total)}), ${referente}.`,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}

export function declaracao(
  profissional: Profissional,
  paciente: PacienteDocumento,
  sessoes: SessaoDocumento | readonly SessaoDocumento[],
  emissao: string,
): DadosDocumento {
  const todas = [...(Array.isArray(sessoes) ? sessoes : [sessoes])].sort((a, b) =>
    a.data.localeCompare(b.data),
  ) as SessaoDocumento[];
  const [sessao] = todas;
  if (!sessao) throw new Error('Escolha ao menos uma sessão.');
  let quando: string;
  if (todas.length === 1) {
    const hora = sessao.hora_inicio ? `, às ${sessao.hora_inicio.replace(':', 'h')}` : '';
    const duracao = sessao.duracao_min ? `, com duração de ${sessao.duracao_min} minutos` : '';
    quando = `no dia ${dataBr(sessao.data)}${hora}${duracao}`;
  } else {
    quando = `nos dias ${lista(todas.map((s) => dataBr(s.data)))}, em ${todas.length} sessões`;
  }
  return {
    tipo: 'declaracao',
    titulo: 'Declaração de comparecimento',
    texto: `${eu(profissional)} declaro, para os devidos fins, que ${quem(paciente)} esteve em atendimento psicológico ${quando}.`,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}

/** Relatório de um formulário (anamnese, histórico…). Também é a "foto" em documentos_emitidos. */
export type DadosRelatorio = {
  tipo: 'relatorio';
  titulo: string;
  paciente: { nome: string; codigo: string; nascimento: string | null };
  /** "Preenchido em 12/10/2026 · versão 2 do formulário". */
  sobre: string;
  secoes: { titulo: string; itens: { pergunta: string; resposta: string }[] }[];
  profissional: DadosDocumento['profissional'];
  localData: string;
  cor?: string;
};

export function relatorio(
  profissional: Profissional,
  c: {
    modelo: string;
    paciente: DadosRelatorio['paciente'];
    preenchidoEm: string | null;
    versao: number;
    secoes: DadosRelatorio['secoes'];
  },
  emissao: string,
): DadosRelatorio {
  const sobre = [
    c.preenchidoEm ? `Preenchido em ${dataBr(c.preenchidoEm)}` : null,
    `versão ${c.versao} do formulário`,
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    tipo: 'relatorio',
    titulo: c.modelo.replace(/\s*\(padrão PsiEasy\)$/, ''),
    paciente: {
      ...c.paciente,
      nascimento: c.paciente.nascimento ? dataBr(c.paciente.nascimento) : null,
    },
    sobre: sobre.charAt(0).toUpperCase() + sobre.slice(1),
    secoes: c.secoes,
    profissional: base(profissional),
    localData: localData(profissional, emissao),
  };
}
