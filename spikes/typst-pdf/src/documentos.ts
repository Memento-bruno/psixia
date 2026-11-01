// Textos do recibo e da declaração exatamente como a versão antiga 1.0.6.0 monta
// (financeiro_sessao.py:417 e :443), para a prova comparar conteúdo com o app antigo.
// Os problemas conhecidos (masculino fixo, 50 min fixos) ficam para a Fase 2.

export interface Profissional {
  nome: string;
  crp: string;
}
export interface SessaoDoc {
  paciente: string;
  cpf: string;
  data: string; // DD/MM/AAAA, como o legado mostra
  hora: string;
  valor: string; // "150,00"
}

export interface DadosDocumento {
  titulo: string;
  texto: string;
  profissional: Profissional;
  emissao: string;
}

export function declaracao(p: Profissional, s: SessaoDoc, emissao: string): DadosDocumento {
  return {
    titulo: 'Declaração de Comparecimento',
    texto: `Eu, ${p.nome}, inscrito no CRP ${p.crp}, declaro, para os devidos fins, que ${s.paciente}, inscrito no CPF ${s.cpf}, esteve presente em atendimento psicológico na data ${s.data}, no horário das ${s.hora}, com duração de aproximadamente 50 minutos.`,
    profissional: p,
    emissao,
  };
}

export function recibo(p: Profissional, s: SessaoDoc, emissao: string): DadosDocumento {
  return {
    titulo: 'Recibo de Pagamento',
    texto: `Eu ${p.nome} inscrito sob o CRP ${p.crp} recebi de ${s.paciente}, inscrito(a) no CPF sob o nº ${s.cpf}, o valor de R$ ${s.valor}, referente a honorários de sessão de psicoterapia realizada em ${s.data}`,
    profissional: p,
    emissao,
  };
}

/** Dados inventados, com acentos e cedilha de propósito. */
export const PROFISSIONAL_EXEMPLO: Profissional = {
  nome: 'Joana Conceição Araújo',
  crp: '06/123456',
};
export const SESSAO_EXEMPLO: SessaoDoc = {
  paciente: 'Luís Antônio Gonçalves',
  cpf: '123.456.789-09',
  data: '14/10/2026',
  hora: '14h',
  valor: '150,00',
};
