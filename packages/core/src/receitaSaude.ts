// O arquivo de importação em lote do Receita Saúde (Carnê-Leão Web), isolado aqui de propósito: se
// a Receita mudar o layout, só este módulo (e o teste dele) muda.
//
// Fonte: Manual de Orientação Tributária - Receita Saúde v2.1 (gov.br/receitafederal), perguntas
// 24 e 25. O que o manual diz: CSV com campos separados por ponto e vírgula, até 1.000 linhas por
// arquivo, todos os pagamentos do mesmo ano, e 16 colunas por linha, nesta ordem:
//   1 data do pagamento (DD/MM/AAAA)      9 CPF do beneficiário (11 números)
//   2 código do rendimento (R01.001.001)  10 indicador de CPF não informado (vazio)
//   3 código da ocupação (255 psicólogo)  11 CNPJ (vazio)
//   4 valor do pagamento (até 99999999999,99, sem separador de milhar)
//   5 valor da dedução (vazio)            12 indicador de IRRF (vazio)
//   6 descrição (até 255 caracteres)      13 valor do IRRF (vazio)
//   7 recebido de (PF)                    14 indicador de recibo (S)
//   8 CPF do pagador (11 números)         15 CPF do profissional (o do acesso ao Carnê-Leão)
//                                         16 registro profissional (até 15; pode ficar vazio)
// O que o manual NÃO diz (decisões nossas, a conferir na primeira importação): se há linha de
// cabeçalho (geramos sem), a codificação (geramos só com letras sem acento, que dão certo em
// qualquer uma) e a quebra de linha (CRLF, a do Windows).
import { cpfValido, digitos } from './validacao';

export const RECEITA_SAUDE = {
  separador: ';',
  quebra: '\r\n',
  linhasPorArquivo: 1000,
  codigoRendimento: 'R01.001.001',
  /** Código da ocupação do psicólogo na tabela do manual. */
  ocupacaoPsicologo: '255',
  recebidoDe: 'PF',
  indicadorRecibo: 'S',
  maxDescricao: 255,
  maxRegistro: 15,
  /** Prazo para cancelar um recibo emitido por engano (pergunta 16). */
  diasCancelamento: 10,
} as const;

export type ReciboReceitaSaude = {
  /** `AAAA-MM-DD`: o dia em que o dinheiro entrou. */
  dataPagamento: string;
  valorCentavos: number;
  descricao: string;
  /** Quem pagou (o responsável, quando não é o paciente). */
  cpfPagador: string | null;
  /** Quem recebeu o atendimento (o paciente). */
  cpfBeneficiario: string | null;
};

export type ProfissionalReceitaSaude = { cpf: string | null; crp: string | null };

/** Sem acento, sem `;` e sem quebra de linha, no tamanho máximo. */
export function textoReceitaSaude(texto: string, max: number = RECEITA_SAUDE.maxDescricao): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[;\r\n\t"]/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/** `15000` → `150,00` (vírgula decimal, sem separador de milhar). */
export function valorReceitaSaude(centavos: number): string {
  return `${Math.floor(centavos / 100)},${String(centavos % 100).padStart(2, '0')}`;
}

const dataBrCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Uma linha do arquivo (sem a quebra). Confira antes com `problemasRecibo`. */
export function linhaReceitaSaude(r: ReciboReceitaSaude, p: ProfissionalReceitaSaude): string {
  const cpf = (c: string | null) => digitos(c ?? '');
  return [
    dataBrCurta(r.dataPagamento),
    RECEITA_SAUDE.codigoRendimento,
    RECEITA_SAUDE.ocupacaoPsicologo,
    valorReceitaSaude(r.valorCentavos),
    '',
    textoReceitaSaude(r.descricao),
    RECEITA_SAUDE.recebidoDe,
    cpf(r.cpfPagador ?? r.cpfBeneficiario),
    cpf(r.cpfBeneficiario),
    '',
    '',
    '',
    '',
    RECEITA_SAUDE.indicadorRecibo,
    cpf(p.cpf),
    textoReceitaSaude(p.crp ?? '', RECEITA_SAUDE.maxRegistro).replace(/\s/g, ''),
  ].join(RECEITA_SAUDE.separador);
}

/** O que impede um recibo de entrar no arquivo (vazio = pode ir). */
export function problemasRecibo(r: ReciboReceitaSaude): string[] {
  const p: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.dataPagamento)) p.push('Sem data do pagamento.');
  if (!(r.valorCentavos > 0)) p.push('Valor zerado: o recibo precisa de valor.');
  if (r.valorCentavos > 9_999_999_999_999) p.push('Valor grande demais.');
  if (!r.cpfBeneficiario) p.push('Paciente sem CPF no cadastro.');
  else if (!cpfValido(r.cpfBeneficiario)) p.push('CPF do paciente inválido.');
  if (r.cpfPagador && !cpfValido(r.cpfPagador)) p.push('CPF de quem paga inválido.');
  return p;
}

/** O que impede qualquer arquivo de sair: os dados da profissional. */
export function problemasProfissional(p: ProfissionalReceitaSaude): string[] {
  const r: string[] = [];
  if (!p.cpf) r.push('Falta o seu CPF em Configurações › Dados profissionais.');
  else if (!cpfValido(p.cpf)) r.push('O seu CPF em Dados profissionais está inválido.');
  if (!p.crp?.trim()) r.push('Falta o seu CRP em Configurações › Dados profissionais.');
  else if (textoReceitaSaude(p.crp, 99).replace(/\s/g, '').length > RECEITA_SAUDE.maxRegistro)
    r.push('O CRP passa de 15 caracteres: confira em Dados profissionais.');
  return r;
}

/**
 * Os arquivos prontos (o conteúdo de cada um), até 1.000 linhas por arquivo, em ordem de data.
 * Recibos com problema ficam de fora: confira antes com `problemasRecibo`.
 */
export function arquivosReceitaSaude(
  recibos: readonly ReciboReceitaSaude[],
  p: ProfissionalReceitaSaude,
): string[] {
  const linhas = [...recibos]
    .filter((r) => problemasRecibo(r).length === 0)
    .sort((a, b) => a.dataPagamento.localeCompare(b.dataPagamento))
    .map((r) => linhaReceitaSaude(r, p));
  const arquivos: string[] = [];
  for (let i = 0; i < linhas.length; i += RECEITA_SAUDE.linhasPorArquivo)
    arquivos.push(
      linhas.slice(i, i + RECEITA_SAUDE.linhasPorArquivo).join(RECEITA_SAUDE.quebra) +
        RECEITA_SAUDE.quebra,
    );
  return arquivos;
}

/**
 * Até quando dá para emitir o recibo de um pagamento: o último dia de fevereiro do ano seguinte
 * (ADE Cofis nº 11, citado no manual). `2026-05-10` → `2027-02-28`.
 */
export function prazoRetroativo(dataPagamento: string): string {
  const ano = Number(dataPagamento.slice(0, 4)) + 1;
  const bissexto = (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;
  return `${ano}-02-${bissexto ? '29' : '28'}`;
}

/** Até quando um recibo lançado em `lancadoEm` (`AAAA-MM-DD`) ainda pode ser cancelado. */
export function prazoCancelamento(lancadoEm: string): string {
  const d = new Date(
    Date.UTC(+lancadoEm.slice(0, 4), +lancadoEm.slice(5, 7) - 1, +lancadoEm.slice(8, 10)),
  );
  d.setUTCDate(d.getUTCDate() + RECEITA_SAUDE.diasCancelamento);
  return d.toISOString().slice(0, 10);
}
