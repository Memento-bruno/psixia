// Dados INVENTADOS para ver as telas antes de ligar o banco cifrado. Nenhum dado real.
import { hojeLocal, type Presenca } from '@psixia/core';

export type StatusPaciente = 'ativo' | 'inativo' | 'alta';

export type SessaoExemplo = {
  data: string;
  hora_inicio: string | null;
  presenca: Presenca | null;
  paga: boolean | null;
  valor_centavos: number | null;
};

export type PacienteExemplo = {
  id: string;
  codigo: string;
  nome: string;
  cpf: string | null;
  status: StatusPaciente;
  /** `AAAA-MM-DD`, só quando confirmado (nunca o 01/01/2000 padrão do app antigo). */
  nascimento: string | null;
  tomaMedicacao: boolean;
  /** Contato inventado, para as campanhas (WhatsApp e e-mail). */
  celular?: string;
  email?: string;
  sessoes: SessaoExemplo[];
};

const hoje = hojeLocal();
const [ano, mes, dia] = hoje.split('-').map(Number) as [number, number, number];

/** Data `n` dias antes de hoje (negativo = depois). */
function dias(n: number): string {
  return hojeLocal(new Date(ano, mes - 1, dia - n));
}

/** Mesmo dia e mês de hoje, num ano antigo: aniversário hoje. */
const aniversarioHoje = (anoNasc: number) => `${anoNasc}${hoje.slice(4)}`;

const paga = (n: number, valor = 15000): SessaoExemplo => ({
  data: dias(n),
  hora_inicio: '14:00',
  presenca: 'presente',
  paga: true,
  valor_centavos: valor,
});
const devendo = (n: number, valor = 15000): SessaoExemplo => ({
  ...paga(n, valor),
  paga: false,
});
const agendada = (hora: string, valor = 15000): SessaoExemplo => ({
  data: hoje,
  hora_inicio: hora,
  presenca: null,
  paga: null,
  valor_centavos: valor,
});

export const PACIENTES_EXEMPLO: PacienteExemplo[] = [
  {
    id: '1',
    codigo: 'P000112',
    nome: 'Ana Beatriz Lopes',
    cpf: '52998224725',
    status: 'ativo',
    nascimento: aniversarioHoje(1991),
    tomaMedicacao: false,
    sessoes: [paga(14), paga(7), agendada('14:00')],
  },
  {
    id: '2',
    codigo: 'P000087',
    nome: 'Carlos Eduardo Nunes',
    cpf: null,
    status: 'ativo',
    nascimento: '1984-03-12',
    tomaMedicacao: false,
    sessoes: [paga(21), devendo(14), { ...devendo(7), presenca: 'falta' }],
  },
  {
    id: '3',
    codigo: 'P000140',
    nome: 'Fernanda Rocha',
    cpf: null,
    status: 'ativo',
    nascimento: '1995-07-30',
    tomaMedicacao: true,
    sessoes: [paga(7, 18000), agendada('16:00', 18000)],
  },
  {
    id: '4',
    codigo: 'P000033',
    nome: 'Gustavo Prado',
    cpf: null,
    status: 'inativo',
    nascimento: null,
    tomaMedicacao: false,
    celular: '+5511900000033',
    email: 'gustavo@exemplo.invalid',
    sessoes: [paga(140)],
  },
  {
    id: '5',
    codigo: 'P000151',
    nome: 'Helena Martins',
    cpf: null,
    status: 'ativo',
    nascimento: '1978-11-02',
    tomaMedicacao: true,
    sessoes: [paga(11), devendo(4)],
  },
  {
    id: '6',
    codigo: 'P000098',
    nome: 'Igor Tavares',
    cpf: null,
    status: 'alta',
    nascimento: '2001-05-19',
    tomaMedicacao: false,
    sessoes: [paga(52)],
  },
  {
    id: '7',
    codigo: 'P000120',
    nome: 'Juliana Castro',
    cpf: null,
    status: 'ativo',
    nascimento: null,
    tomaMedicacao: false,
    sessoes: [paga(7), agendada('18:30')],
  },
  {
    id: '8',
    codigo: 'P000064',
    nome: 'Lucas Siqueira',
    cpf: null,
    status: 'ativo',
    nascimento: '1999-09-09',
    tomaMedicacao: false,
    sessoes: [paga(12), { ...paga(5), presenca: 'falta_justificada', paga: false }],
  },
  {
    id: '9',
    codigo: 'P000077',
    nome: 'Mariana Duarte',
    cpf: null,
    status: 'ativo',
    nascimento: '1988-01-25',
    tomaMedicacao: false,
    celular: '+5511900000077',
    sessoes: [paga(5, 20000)],
  },
  {
    id: '10',
    codigo: 'P000007',
    nome: 'José Ângelo Prado',
    cpf: null,
    status: 'inativo',
    nascimento: '1965-12-01',
    tomaMedicacao: true,
    sessoes: [paga(300)],
  },
  {
    // Vinha a cada 14 dias, sumiu e faltou (avisando) as duas últimas: aparece em "Risco de evadir".
    id: '11',
    codigo: 'P000081',
    nome: 'Rafael Moura',
    cpf: null,
    status: 'ativo',
    nascimento: '1992-07-09',
    tomaMedicacao: false,
    celular: '+5511900000081',
    sessoes: [
      paga(84),
      paga(70),
      paga(56),
      paga(42),
      { ...paga(28), presenca: 'falta_justificada', paga: false },
      { ...paga(14), presenca: 'falta_justificada', paga: false },
    ],
  },
];

export { hoje };
